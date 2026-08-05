/** Budget Guard — ตรวจ "ก่อน" เรียก API เสมอ ไม่ใช่หลังจ่ายเงินไปแล้ว (docs/01 §7.3, docs/00 B3) */
import type Database from "better-sqlite3";

export type TriggeredBy = "user" | "scheduler";

interface ModelPricing {
  inputPerM: number;
  outputPerM: number;
}

// ราคา ณ 5 ส.ค. 2026 ตาม docs/01 §7.1 — ต้องเช็คซ้ำก่อน deploy จริงที่ anthropic.com/pricing
const PRICING: Record<string, ModelPricing> = {
  "claude-haiku-4-5-20251001": { inputPerM: 1, outputPerM: 5 },
  "claude-sonnet-5": { inputPerM: 2, outputPerM: 10 },
  "claude-opus-5": { inputPerM: 5, outputPerM: 25 },
};
const FALLBACK_PRICING = PRICING["claude-sonnet-5"]!;

export function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = PRICING[model] ?? FALLBACK_PRICING;
  return (inputTokens / 1_000_000) * pricing.inputPerM + (outputTokens / 1_000_000) * pricing.outputPerM;
}

export interface BudgetConfig {
  dailyBudgetUsd: number;
  schedulerBudgetUsd: number;
  maxTokensPerRequest: number;
  /** สัดส่วนของถังที่ถึงแล้วต้องเตือน ค่าเริ่มต้น 0.7 (docs/01 §7.3 ข้อ 4) */
  warnThreshold?: number;
}

export interface BudgetCheck {
  allowed: boolean;
  spentTodayUsd: number;
  limitUsd: number;
  remainingUsd: number;
  warn: boolean;
  reason?: string;
}

export function checkBudgetBeforeRequest(
  db: Database.Database,
  triggeredBy: TriggeredBy,
  config: BudgetConfig,
): BudgetCheck {
  const { start, end } = todayRangeIso();
  const row = db
    .prepare(
      `SELECT COALESCE(SUM(cost_usd), 0) as total FROM usage_log WHERE triggered_by = ? AND ts BETWEEN ? AND ?`,
    )
    .get(triggeredBy, start, end) as { total: number };

  const spentTodayUsd = row.total;
  const limitUsd = triggeredBy === "user" ? config.dailyBudgetUsd : config.schedulerBudgetUsd;
  const remainingUsd = Math.max(0, limitUsd - spentTodayUsd);
  const warnThreshold = config.warnThreshold ?? 0.7;

  if (spentTodayUsd >= limitUsd) {
    return {
      allowed: false,
      spentTodayUsd,
      limitUsd,
      remainingUsd: 0,
      warn: true,
      reason: `งบวันนี้ (${triggeredBy}) หมดแล้ว: ใช้ไป $${spentTodayUsd.toFixed(4)} จากเพดาน $${limitUsd.toFixed(2)}`,
    };
  }
  return {
    allowed: true,
    spentTodayUsd,
    limitUsd,
    remainingUsd,
    warn: spentTodayUsd / limitUsd >= warnThreshold,
  };
}

export function checkPerRequestTokenCap(
  totalTokens: number,
  maxTokensPerRequest: number,
): { allowed: boolean; reason?: string } {
  if (totalTokens > maxTokensPerRequest) {
    return {
      allowed: false,
      reason: `ใช้ token เกินเพดานต่อคำสั่ง (${totalTokens} > ${maxTokensPerRequest})`,
    };
  }
  return { allowed: true };
}

function todayRangeIso(): { start: string; end: string } {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { start: start.toISOString(), end: end.toISOString() };
}
