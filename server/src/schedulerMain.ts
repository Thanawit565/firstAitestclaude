import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import { openDb } from "./db.js";
import { isDue, type JobSpec } from "./scheduler/schedule.js";
import { getLastRunAt, markRun } from "./scheduler/runs.js";
import { runMorningBrief } from "./scheduler/jobs/morningBrief.js";
import { runMemoryCompaction } from "./scheduler/jobs/memoryCompaction.js";
import { runMarketWatch } from "./scheduler/jobs/marketWatch.js";
import { runWeeklyReview } from "./scheduler/jobs/weeklyReview.js";
import { runDbBackup } from "./scheduler/jobs/dbBackup.js";
import type { BudgetConfig } from "./budget.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — จะถูกจับด้วยเช็ค ANTHROPIC_API_KEY ด้านล่างแทน
}

// tick ทุก 30 วิ — ต้องถี่กว่า 1 นาทีเพื่อไม่พลาดหน้าต่างเวลาของ isDue (docs/scheduler/schedule.ts)
const TICK_MS = 30_000;

const JOBS: Record<string, JobSpec> = {
  morning_brief: { kind: "daily", hour: 7, minute: 0 },
  memory_compaction: { kind: "daily", hour: 2, minute: 0 },
  weekly_review: { kind: "weekly", weekday: 0, hour: 20, minute: 0 },
  db_backup: { kind: "daily", hour: 3, minute: 0 },
  market_watch: { kind: "interval", everyMinutes: 30 },
};

interface TickContext {
  db: Database.Database;
  client: Anthropic;
  model: string;
  haikuModel: string;
  budgetConfig: BudgetConfig;
  dbPath: string;
  backupDir: string;
}

async function runJob(job: string, ctx: TickContext, lastRunAt: Date | undefined): Promise<void> {
  switch (job) {
    case "morning_brief": {
      const result = await runMorningBrief(ctx.client, ctx.db, ctx.model, ctx.budgetConfig);
      console.log(`[scheduler] morning_brief: ${result.ran ? "ok" : result.reason}`);
      return;
    }
    case "memory_compaction": {
      const results = await runMemoryCompaction(ctx.client, ctx.db, ctx.haikuModel, ctx.budgetConfig, randomUUID());
      console.log(`[scheduler] memory_compaction: ${JSON.stringify(results)}`);
      return;
    }
    case "weekly_review": {
      const result = await runWeeklyReview(ctx.client, ctx.db, ctx.model, ctx.budgetConfig);
      console.log(`[scheduler] weekly_review: ${result.ran ? "ok" : result.reason}`);
      return;
    }
    case "market_watch": {
      const result = await runMarketWatch(ctx.client, ctx.db, ctx.model, ctx.budgetConfig, lastRunAt);
      console.log(`[scheduler] market_watch: triggered=${result.triggered} newsCount=${result.newsCount}`);
      return;
    }
    case "db_backup": {
      const backupPath = runDbBackup(ctx.dbPath, ctx.backupDir);
      console.log(`[scheduler] db_backup: ${backupPath}`);
      return;
    }
  }
}

async function tick(ctx: TickContext): Promise<void> {
  const now = new Date();
  for (const [job, spec] of Object.entries(JOBS)) {
    const lastRunAt = getLastRunAt(ctx.db, job);
    if (!isDue(spec, now, lastRunAt)) continue;

    console.log(`[scheduler] เริ่ม ${job}...`);
    try {
      await runJob(job, ctx, lastRunAt);
    } catch (err) {
      console.error(`[scheduler] ${job} ล้มเหลว:`, err instanceof Error ? err.message : err);
    }
    markRun(ctx.db, job, now);
  }
}

async function main(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("ไม่พบ ANTHROPIC_API_KEY — scheduler ต้องมี key ไว้ก่อนสตาร์ท (db_backup อย่างเดียวไม่ใช้ LLM แต่ตัวอื่นต้องใช้)");
    process.exit(1);
  }

  const dbPath = process.env.DB_PATH ?? "./data/agentworld.db";
  const ctx: TickContext = {
    db: openDb(dbPath),
    client: new Anthropic({ apiKey }),
    model: process.env.MODEL_DEFAULT ?? "claude-sonnet-5",
    haikuModel: process.env.MODEL_ROUTER ?? "claude-haiku-4-5-20251001",
    budgetConfig: {
      dailyBudgetUsd: Number(process.env.DAILY_BUDGET_USD ?? 1.0),
      schedulerBudgetUsd: Number(process.env.SCHEDULER_BUDGET_USD ?? 0.3),
      maxTokensPerRequest: Number(process.env.MAX_TOKENS_PER_REQUEST ?? 40_000),
    },
    dbPath,
    backupDir: process.env.BACKUP_DIR ?? "./data/backups",
  };

  console.log(`[scheduler] เริ่มทำงาน tick ทุก ${TICK_MS / 1000} วิ (Ctrl+C เพื่อหยุด)`);
  await tick(ctx);
  setInterval(() => {
    tick(ctx).catch((err) => console.error("[scheduler] tick error:", err));
  }, TICK_MS);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
