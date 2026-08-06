/** Weekly Review ตาม docs/03 §7 (อาทิตย์ 20:00) — สรุปทุกโดเมนจาก digest ที่มีอยู่แล้ว ไม่เรียก agent ใหม่ (ถูกกว่า) */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import { AGENTS, type AgentName, type Envelope } from "@agent-world/shared";
import { synthesize } from "../../jarvis/synthesizer.js";
import { checkBudgetBeforeRequest, type BudgetConfig } from "../../budget.js";
import { logSchedulerUsage } from "../usageLog.js";

export type WeeklyReviewResult = { ran: true; envelope: Envelope; traceId: string } | { ran: false; reason: string };

export async function runWeeklyReview(
  client: Anthropic,
  db: Database.Database,
  model: string,
  budgetConfig: BudgetConfig,
): Promise<WeeklyReviewResult> {
  const check = checkBudgetBeforeRequest(db, "scheduler", budgetConfig);
  if (!check.allowed) return { ran: false, reason: check.reason ?? "งบ scheduler หมด" };

  const traceId = randomUUID();
  const digests: Partial<Record<AgentName, string>> = {};
  for (const agent of AGENTS) {
    const row = db.prepare(`SELECT summary FROM digests WHERE agent = ?`).get(agent) as { summary: string } | undefined;
    if (row?.summary) digests[agent] = row.summary;
  }

  const envelope = await synthesize({
    client,
    model,
    question: "สรุปภาพรวมสัปดาห์นี้ทุกโดเมน พร้อมชี้แพทเทิร์นที่เห็น (Weekly Review อัตโนมัติ)",
    digests,
    traceId,
  });
  logSchedulerUsage(db, traceId, "jarvis", model, {
    input_tokens: envelope.usage.input,
    output_tokens: envelope.usage.output,
    cache_read_tokens: 0,
  });

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (ts, direction, agent, content, envelope_json, trace_id) VALUES (?, 'agent', 'jarvis', ?, ?, ?)`,
  ).run(now, envelope.message, JSON.stringify(envelope), traceId);

  return { ran: true, envelope, traceId };
}
