import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Database from "better-sqlite3";
import { openDb } from "./db.js";
import { checkBudgetBeforeRequest, checkPerRequestTokenCap, estimateCostUsd } from "./budget.js";

let dir: string;
let db: Database.Database;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "agentworld-budget-"));
  db = openDb(join(dir, "test.db"));
});

afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

function insertUsage(triggeredBy: "user" | "scheduler", costUsd: number) {
  db.prepare(
    `INSERT INTO usage_log (ts, trace_id, agent, model, input_tokens, output_tokens, cache_read_tokens, cost_usd, triggered_by)
     VALUES (?, 't', 'vita', 'claude-sonnet-5', 1000, 500, 0, ?, ?)`,
  ).run(new Date().toISOString(), costUsd, triggeredBy);
}

describe("estimateCostUsd", () => {
  it("computes cost from the Sonnet 5 pricing table", () => {
    const cost = estimateCostUsd("claude-sonnet-5", 1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(2 + 10, 5);
  });

  it("falls back to Sonnet pricing for an unknown model", () => {
    const cost = estimateCostUsd("unknown-model", 1_000_000, 0);
    expect(cost).toBeCloseTo(2, 5);
  });
});

describe("checkBudgetBeforeRequest", () => {
  const config = { dailyBudgetUsd: 1.0, schedulerBudgetUsd: 0.3, maxTokensPerRequest: 40_000 };

  it("allows the request when nothing has been spent today", () => {
    const result = checkBudgetBeforeRequest(db, "user", config);
    expect(result.allowed).toBe(true);
    expect(result.warn).toBe(false);
  });

  it("blocks before calling the API once the daily cap is reached", () => {
    insertUsage("user", 1.0);
    const result = checkBudgetBeforeRequest(db, "user", config);
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/หมดแล้ว/);
  });

  it("warns at 70% of the bucket without blocking", () => {
    insertUsage("user", 0.75);
    const result = checkBudgetBeforeRequest(db, "user", config);
    expect(result.allowed).toBe(true);
    expect(result.warn).toBe(true);
  });

  it("keeps the user and scheduler buckets separate", () => {
    insertUsage("scheduler", 0.3);
    const userResult = checkBudgetBeforeRequest(db, "user", config);
    expect(userResult.allowed).toBe(true);
    const schedulerResult = checkBudgetBeforeRequest(db, "scheduler", config);
    expect(schedulerResult.allowed).toBe(false);
  });
});

describe("checkPerRequestTokenCap", () => {
  it("rejects a request that exceeds the per-request token cap", () => {
    const result = checkPerRequestTokenCap(50_000, 40_000);
    expect(result.allowed).toBe(false);
  });

  it("allows a request within the cap", () => {
    const result = checkPerRequestTokenCap(10_000, 40_000);
    expect(result.allowed).toBe(true);
  });
});
