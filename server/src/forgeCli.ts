import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { openDb } from "./db.js";
import { runAgent } from "./agents/base.js";
import { forgeTools } from "./tools/forge.js";
import { sentinelTools } from "./tools/sentinel.js";
import { checkBudgetBeforeRequest, estimateCostUsd } from "./budget.js";
import { runForgeSentinelLoop } from "./forge/stateMachine.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — จะถูกจับด้วยเช็ค ANTHROPIC_API_KEY ด้านล่างแทน
}

const __dirname = dirname(fileURLToPath(import.meta.url));

async function main(): Promise<void> {
  const task = process.argv.slice(2).join(" ");
  if (!task) {
    console.error('ใช้งาน: npm run forge -- "งานที่ต้องการให้ Forge ทำ"');
    process.exit(1);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("ไม่พบ ANTHROPIC_API_KEY — สร้างไฟล์ .env จาก .env.example แล้วใส่ key ก่อน");
    process.exit(1);
  }

  const db = openDb(process.env.DB_PATH ?? "./data/agentworld.db");
  const client = new Anthropic({ apiKey });
  const sonnetModel = process.env.MODEL_DEFAULT ?? "claude-sonnet-5";
  const opusModel = process.env.MODEL_HEAVY ?? "claude-opus-5";
  const traceId = randomUUID();

  const budgetConfig = {
    dailyBudgetUsd: Number(process.env.DAILY_BUDGET_USD ?? 1.0),
    schedulerBudgetUsd: Number(process.env.SCHEDULER_BUDGET_USD ?? 0.3),
    maxTokensPerRequest: Number(process.env.MAX_TOKENS_PER_REQUEST ?? 40_000),
  };
  const initialCheck = checkBudgetBeforeRequest(db, "user", budgetConfig);
  if (!initialCheck.allowed) {
    console.error(initialCheck.reason);
    db.close();
    process.exit(1);
  }

  const forgePrompt = readFileSync(join(__dirname, "agents/prompts/forge.md"), "utf-8");
  const sentinelPrompt = readFileSync(join(__dirname, "agents/prompts/sentinel.md"), "utf-8");

  function logUsage(agent: "forge" | "sentinel", model: string, usage: { input_tokens: number; output_tokens: number; cache_read_tokens: number }): void {
    const now = new Date().toISOString();
    const costUsd = estimateCostUsd(model, usage.input_tokens, usage.output_tokens);
    db.prepare(
      `INSERT INTO usage_log (ts, trace_id, agent, model, input_tokens, output_tokens, cache_read_tokens, cost_usd, triggered_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'user')`,
    ).run(now, traceId, agent, model, usage.input_tokens, usage.output_tokens, usage.cache_read_tokens, costUsd);
  }

  const outcome = await runForgeSentinelLoop({
    forgeModel: sonnetModel,
    forgeEscalatedModel: opusModel,
    runForge: async (round, model, feedback) => {
      const check = checkBudgetBeforeRequest(db, "user", budgetConfig);
      if (!check.allowed) throw new Error(check.reason);

      const userMessage = feedback
        ? `งาน: ${task}\n\nรอบที่ ${round} — ผลตรวจจาก Sentinel รอบก่อนหน้า:\n${feedback}\n\nแก้ตามที่ Sentinel ระบุ`
        : `งาน: ${task}\n\nรอบที่ ${round} (รอบแรก — เริ่มจากเขียนแผนก่อน)`;

      const { envelope, usage } = await runAgent({
        client,
        agent: "forge",
        model,
        systemPrompt: forgePrompt,
        tools: forgeTools(),
        userMessage,
        traceId,
      });
      logUsage("forge", model, usage);
      return envelope;
    },
    runSentinel: async (round, forgeEnvelope) => {
      const check = checkBudgetBeforeRequest(db, "user", budgetConfig);
      if (!check.allowed) throw new Error(check.reason);

      const userMessage = `งานที่ต้องตรวจ: ${task}\n\nรอบที่ ${round} — สิ่งที่ Forge รายงานว่าทำ:\n${forgeEnvelope.message}\n\nใช้ readFile/listFiles/runTests ตรวจจริง ห้ามเชื่อคำอ้างของ Forge เฉยๆ`;

      const { envelope, usage } = await runAgent({
        client,
        agent: "sentinel",
        model: sonnetModel,
        systemPrompt: sentinelPrompt,
        tools: sentinelTools(),
        userMessage,
        traceId,
      });
      logUsage("sentinel", sonnetModel, usage);
      return envelope;
    },
  });

  console.log(`\n[Forge/Sentinel] สถานะสุดท้าย: ${outcome.status} (${outcome.rounds} รอบ, trace_id=${traceId})`);
  for (const r of outcome.history) {
    console.log(`\n-- รอบ ${r.round} (model: ${r.model}) --`);
    console.log(`Forge: ${r.forge.message}`);
    console.log(`Sentinel [${r.sentinel.status}]: ${r.sentinel.message}`);
  }
  if (outcome.status !== "done") {
    console.log(`\nเหตุผล: ${outcome.reason}`);
  }

  db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
