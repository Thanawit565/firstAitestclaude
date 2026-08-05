import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { openDb } from "./db.js";
import { runAgent } from "./agents/base.js";
import { vitaTools } from "./tools/vita.js";
import { applyMemoryWrites, formatMemoryForPrompt, getWorkingMemory, updateDigest } from "./memory/workingMemory.js";
import { checkBudgetBeforeRequest, estimateCostUsd } from "./budget.js";
import { validateEnvelope } from "./jarvis/validator.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — จะถูกจับด้วยเช็ค ANTHROPIC_API_KEY ด้านล่างแทน
}

const __dirname = dirname(fileURLToPath(import.meta.url));

const SUPPORTED_AGENTS = new Set(["vita"]);

async function main(): Promise<void> {
  const [, , agentName, ...rest] = process.argv;
  const userText = rest.join(" ");

  if (!agentName || !SUPPORTED_AGENTS.has(agentName)) {
    console.error('ใช้งาน: npm run chat -- vita "ข้อความ"  (ตอนนี้ Phase 1 รองรับแค่ vita)');
    process.exit(1);
  }
  if (!userText) {
    console.error('ใช้งาน: npm run chat -- vita "ข้อความ"');
    process.exit(1);
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error("ไม่พบ ANTHROPIC_API_KEY — สร้างไฟล์ .env จาก .env.example แล้วใส่ key ก่อน");
    process.exit(1);
  }

  const db = openDb(process.env.DB_PATH ?? "./data/agentworld.db");
  const client = new Anthropic({ apiKey });
  const model = process.env.MODEL_DEFAULT ?? "claude-sonnet-5";
  const traceId = randomUUID();

  const budgetConfig = {
    dailyBudgetUsd: Number(process.env.DAILY_BUDGET_USD ?? 1.0),
    schedulerBudgetUsd: Number(process.env.SCHEDULER_BUDGET_USD ?? 0.3),
    maxTokensPerRequest: Number(process.env.MAX_TOKENS_PER_REQUEST ?? 40_000),
  };
  const budgetCheck = checkBudgetBeforeRequest(db, "user", budgetConfig);
  if (!budgetCheck.allowed) {
    console.error(budgetCheck.reason);
    db.close();
    process.exit(1);
  }
  if (budgetCheck.warn) {
    console.warn(
      `⚠ ใช้งบไปแล้ว $${budgetCheck.spentTodayUsd.toFixed(4)} จากเพดาน $${budgetCheck.limitUsd.toFixed(2)} (≥70%)`,
    );
  }

  const basePrompt = readFileSync(join(__dirname, "agents/prompts/vita.md"), "utf-8");
  const memory = getWorkingMemory(db, "vita");
  const systemPrompt = `${basePrompt}\n\n## ความจำล่าสุด\n${formatMemoryForPrompt(memory)}`;

  const { envelope: rawEnvelope, usage } = await runAgent({
    client,
    agent: "vita",
    model,
    systemPrompt,
    tools: vitaTools(db),
    userMessage: userText,
    traceId,
  });

  // Validator: โค้ดล้วน ไม่เรียก LLM ซ้ำ — โหมด pass-through คือคำตอบของ agent ถึงผู้ใช้ตรงๆ ไม่มีใครเขียนใหม่
  const validation = validateEnvelope(rawEnvelope);
  if (!validation.ok) {
    console.error(`⚠ คำตอบไม่ผ่านการตรวจ: ${validation.blockReasons.join(" | ")}`);
  }
  const envelope = validation.envelope ?? rawEnvelope;

  console.log(`\n[Vita] ${envelope.message}\n`);
  if (envelope.flags.length > 0) console.log(`⚑ flags: ${envelope.flags.join(", ")}`);
  console.log(
    `usage: input=${usage.input_tokens} output=${usage.output_tokens} cache_read=${usage.cache_read_tokens} model=${model}`,
  );

  const now = new Date().toISOString();
  const costUsd = estimateCostUsd(model, usage.input_tokens, usage.output_tokens);
  db.prepare(
    `INSERT INTO messages (ts, direction, agent, content, envelope_json, trace_id) VALUES (?, 'user', NULL, ?, NULL, ?)`,
  ).run(now, userText, traceId);
  db.prepare(
    `INSERT INTO messages (ts, direction, agent, content, envelope_json, trace_id) VALUES (?, 'agent', 'vita', ?, ?, ?)`,
  ).run(now, envelope.message, JSON.stringify(envelope), traceId);
  db.prepare(
    `INSERT INTO usage_log (ts, trace_id, agent, model, input_tokens, output_tokens, cache_read_tokens, cost_usd, triggered_by)
     VALUES (?, ?, 'vita', ?, ?, ?, ?, ?, 'user')`,
  ).run(now, traceId, model, usage.input_tokens, usage.output_tokens, usage.cache_read_tokens, costUsd);

  applyMemoryWrites(db, "vita", envelope.memory_writes);
  updateDigest(db, "vita", envelope.digest_update);

  db.close();
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
