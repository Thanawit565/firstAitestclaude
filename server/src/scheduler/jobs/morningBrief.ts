/** Morning Brief ตาม docs/03 §7 (07:00 ทุกวัน) — Vita เสนอแผนวัน + Ledger สรุปตลาด → Synthesizer รวมเป็นข้อความเดียว */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import type { Envelope } from "@agent-world/shared";
import { runAgent } from "../../agents/base.js";
import { loadAgentPrompt, loadAgentTools } from "../../agents/registry.js";
import { synthesize } from "../../jarvis/synthesizer.js";
import { applyMemoryWrites, formatMemoryForPrompt, getWorkingMemory, updateDigest } from "../../memory/workingMemory.js";
import { checkBudgetBeforeRequest, type BudgetConfig } from "../../budget.js";
import { logSchedulerUsage } from "../usageLog.js";

const BRIEF_PROMPTS = {
  vita: "สรุปแผนวันนี้ให้หน่อย (Morning Brief อัตโนมัติ — อ้างอิงประวัติจริงตามปกติ)",
  ledger: "สรุปภาวะตลาดคืนที่ผ่านมาที่กระทบพอร์ตให้หน่อย (Morning Brief อัตโนมัติ)",
} as const;

export type MorningBriefResult =
  | { ran: true; envelope: Envelope; traceId: string }
  | { ran: false; reason: string };

export async function runMorningBrief(
  client: Anthropic,
  db: Database.Database,
  model: string,
  budgetConfig: BudgetConfig,
): Promise<MorningBriefResult> {
  const traceId = randomUUID();
  const parts: Partial<Record<"vita" | "ledger", string>> = {};

  for (const agent of ["vita", "ledger"] as const) {
    const check = checkBudgetBeforeRequest(db, "scheduler", budgetConfig);
    if (!check.allowed) return { ran: false, reason: check.reason ?? "งบ scheduler หมด" };

    const basePrompt = loadAgentPrompt(agent);
    const memory = getWorkingMemory(db, agent);
    const systemPrompt = `${basePrompt}\n\n## ความจำล่าสุด\n${formatMemoryForPrompt(memory)}`;

    const { envelope, usage } = await runAgent({
      client,
      agent,
      model,
      systemPrompt,
      tools: loadAgentTools(agent, db),
      userMessage: BRIEF_PROMPTS[agent],
      traceId,
    });
    logSchedulerUsage(db, traceId, agent, model, usage);
    applyMemoryWrites(db, agent, envelope.memory_writes);
    updateDigest(db, agent, envelope.digest_update);
    parts[agent] = envelope.message;
  }

  const combined = await synthesize({
    client,
    model,
    question: "สรุป Morning Brief วันนี้จากผลของ Vita และ Ledger ด้านบน",
    digests: parts,
    traceId,
  });
  logSchedulerUsage(db, traceId, "jarvis", model, {
    input_tokens: combined.usage.input,
    output_tokens: combined.usage.output,
    cache_read_tokens: 0,
  });

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (ts, direction, agent, content, envelope_json, trace_id) VALUES (?, 'agent', 'jarvis', ?, ?, ?)`,
  ).run(now, combined.message, JSON.stringify(combined), traceId);

  return { ran: true, envelope: combined, traceId };
}
