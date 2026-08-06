/** Memory Compaction ตาม docs/03 §7 (02:00 ทุกวัน) — ยุบ working_memory ที่เกินเพดานด้วย Haiku + อัปเดต digest */
import { query } from "@anthropic-ai/claude-agent-sdk";
import type Database from "better-sqlite3";
import { AGENTS, type AgentName } from "@agent-world/shared";
import { formatMemoryForPrompt, getWorkingMemory, updateDigest } from "../../memory/workingMemory.js";
import { checkBudgetBeforeRequest, type BudgetConfig } from "../../budget.js";
import { logSchedulerUsage } from "../usageLog.js";

// docs/01 §5.1: ชั้น 2 จำกัด ≤ 1,500 token — โปรเจกต์นี้ไม่มี tokenizer จริง จึงประมาณด้วยตัวอักษร (~4 ตัวอักษร/token, กันเผื่อไว้)
const CHAR_CAP = 1500 * 4;
const KEEP_LATEST_AFTER_COMPACT = 10;

export interface CompactionResult {
  agent: AgentName;
  compacted: boolean;
  reason?: string;
}

/** ตรรกะล้วนที่ตัดสินว่าต้องยุบความจำหรือยัง — แยกออกมาให้เทสได้โดยไม่ต้องเรียก Anthropic จริง */
export function needsCompaction(factCount: number, formattedLength: number): boolean {
  return factCount > KEEP_LATEST_AFTER_COMPACT && formattedLength > CHAR_CAP;
}

export async function runMemoryCompaction(
  db: Database.Database,
  haikuModel: string,
  budgetConfig: BudgetConfig,
  traceId: string,
): Promise<CompactionResult[]> {
  const results: CompactionResult[] = [];

  for (const agent of AGENTS) {
    const facts = getWorkingMemory(db, agent, 500);
    const formatted = formatMemoryForPrompt(facts);
    if (!needsCompaction(facts.length, formatted.length)) {
      results.push({ agent, compacted: false });
      continue;
    }

    const check = checkBudgetBeforeRequest(db, "scheduler", budgetConfig);
    if (!check.allowed) {
      results.push({ agent, compacted: false, reason: check.reason });
      continue;
    }

    let summaryText: string | undefined;
    let compactionUsage = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cost_usd: 0 };
    for await (const message of query({
      prompt: formatted,
      options: {
        model: haikuModel,
        systemPrompt:
          "คุณคือระบบสรุปความจำ สรุปรายการข้อเท็จจริงต่อไปนี้ให้เหลือไม่เกิน 400 ตัวอักษร เก็บเฉพาะสิ่งที่ agent ตัวนี้ต้องรู้ระยะยาว ตอบเป็นข้อความล้วน ห้ามมี markdown",
        tools: [],
        maxTurns: 2,
      },
    })) {
      if (message.type === "result") {
        compactionUsage = {
          input_tokens: message.usage?.input_tokens ?? 0,
          output_tokens: message.usage?.output_tokens ?? 0,
          cache_read_tokens: message.usage?.cache_read_input_tokens ?? 0,
          cost_usd: message.total_cost_usd ?? 0,
        };
        if (message.subtype === "success") summaryText = message.result;
      }
    }
    logSchedulerUsage(db, traceId, agent, haikuModel, compactionUsage);

    const summary = (summaryText ?? "(สรุปไม่สำเร็จ)").slice(0, 400);
    updateDigest(db, agent, summary);

    // ยุบชั้น 2: เก็บแถวล่าสุดไว้ ของเก่ายังอยู่ใน raw_events (ชั้น 1) เดิม ไม่ได้ลบทิ้งจากระบบทั้งหมด
    db.prepare(
      `DELETE FROM working_memory WHERE agent = ? AND id NOT IN (
         SELECT id FROM working_memory WHERE agent = ? ORDER BY updated_at DESC LIMIT ?
       )`,
    ).run(agent, agent, KEEP_LATEST_AFTER_COMPACT);

    results.push({ agent, compacted: true });
  }

  return results;
}
