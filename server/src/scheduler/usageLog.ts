import type Database from "better-sqlite3";
import { estimateCostUsd } from "../budget.js";

export function logSchedulerUsage(
  db: Database.Database,
  traceId: string,
  agent: string,
  model: string,
  usage: { input_tokens: number; output_tokens: number; cache_read_tokens: number },
): void {
  const now = new Date().toISOString();
  const costUsd = estimateCostUsd(model, usage.input_tokens, usage.output_tokens);
  db.prepare(
    `INSERT INTO usage_log (ts, trace_id, agent, model, input_tokens, output_tokens, cache_read_tokens, cost_usd, triggered_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'scheduler')`,
  ).run(now, traceId, agent, model, usage.input_tokens, usage.output_tokens, usage.cache_read_tokens, costUsd);
}
