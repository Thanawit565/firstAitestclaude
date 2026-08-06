import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Fastify, { type FastifyReply } from "fastify";
import Anthropic from "@anthropic-ai/sdk";
import { openDb } from "./db.js";
import { runAgent } from "./agents/base.js";
import { vitaTools } from "./tools/vita.js";
import { applyMemoryWrites, formatMemoryForPrompt, getWorkingMemory, updateDigest } from "./memory/workingMemory.js";
import { checkBudgetBeforeRequest, estimateCostUsd } from "./budget.js";
import { validateEnvelope } from "./jarvis/validator.js";
import { routeByKeyword } from "./jarvis/router.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — โหมด dev ที่ยังไม่ตั้งค่า key ก็ให้ยกเซิร์ฟเวอร์ขึ้นได้ แล้วค่อยแจ้ง error ต่อ request
}

const __dirname = dirname(fileURLToPath(import.meta.url));

// Phase 3: มีแค่ Vita ที่ทำ agent runner + tools ไว้แล้ว (Phase 1) ตัวอื่นรอ Phase 4-6
const SUPPORTED_AGENTS = new Set(["vita"]);

const db = openDb(process.env.DB_PATH ?? "./data/agentworld.db");
const model = process.env.MODEL_DEFAULT ?? "claude-sonnet-5";
const budgetConfig = {
  dailyBudgetUsd: Number(process.env.DAILY_BUDGET_USD ?? 1.0),
  schedulerBudgetUsd: Number(process.env.SCHEDULER_BUDGET_USD ?? 0.3),
  maxTokensPerRequest: Number(process.env.MAX_TOKENS_PER_REQUEST ?? 40_000),
};
const vitaPrompt = readFileSync(join(__dirname, "agents/prompts/vita.md"), "utf-8");

const fastify = Fastify({ logger: true });

// CORS มือ ๆ — เลี่ยงเพิ่ม dependency @fastify/cors สำหรับ dev server ตัวเดียวที่ localhost
fastify.addHook("onRequest", async (request, reply) => {
  reply.header("Access-Control-Allow-Origin", "*");
  reply.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  reply.header("Access-Control-Allow-Headers", "Content-Type");
  if (request.method === "OPTIONS") {
    reply.code(204).send();
  }
});

fastify.get("/health", async () => ({ ok: true }));

interface MessageBody {
  text?: string;
  agent_hint?: string;
}

function sendEvent(reply: FastifyReply, event: string, data: unknown): void {
  reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveTarget(agentHint: string | undefined, text: string): { agent: string; reason: string } {
  if (agentHint) return { agent: agentHint, reason: "agent_hint จากการคลิกตัวละคร" };
  const routed = routeByKeyword(text);
  if (routed) return { agent: routed.agents[0] ?? "jarvis", reason: routed.reason };
  return { agent: "jarvis", reason: "ไม่มีคีย์เวิร์ดที่ตรง — ส่งให้ jarvis" };
}

fastify.post<{ Body: MessageBody }>("/api/message", async (request, reply) => {
  const userText = request.body.text?.trim();
  if (!userText) {
    reply.code(400);
    return { error: "text is required" };
  }

  reply.raw.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  });
  reply.hijack();

  const traceId = randomUUID();
  const target = resolveTarget(request.body.agent_hint, userText);
  sendEvent(reply, "route", { agents: [target.agent], reason: target.reason });

  try {
    if (!SUPPORTED_AGENTS.has(target.agent)) {
      sendEvent(reply, "error", {
        message: `${target.agent} ยังไม่พร้อมใช้งาน (อยู่ระหว่างพัฒนาตาม docs/05 roadmap)`,
        recoverable: true,
      });
      return;
    }

    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      sendEvent(reply, "error", { message: "เซิร์ฟเวอร์ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY", recoverable: false });
      return;
    }

    const budgetCheck = checkBudgetBeforeRequest(db, "user", budgetConfig);
    if (!budgetCheck.allowed) {
      sendEvent(reply, "error", { message: budgetCheck.reason, recoverable: false });
      return;
    }

    sendEvent(reply, "status", { agent: "vita", state: "thinking" });

    const client = new Anthropic({ apiKey });
    const memory = getWorkingMemory(db, "vita");
    const systemPrompt = `${vitaPrompt}\n\n## ความจำล่าสุด\n${formatMemoryForPrompt(memory)}`;

    const { envelope: rawEnvelope, usage } = await runAgent({
      client,
      agent: "vita",
      model,
      systemPrompt,
      tools: vitaTools(db),
      userMessage: userText,
      traceId,
    });

    for (const t of rawEnvelope.tools_used) {
      sendEvent(reply, "tool", { agent: "vita", name: t.name });
    }

    // Validator: โค้ดล้วน — โหมด pass-through คือคำตอบของ agent ถึงผู้ใช้ตรงๆ ไม่มีใครเขียนใหม่
    const validation = validateEnvelope(rawEnvelope);
    const envelope = validation.envelope ?? rawEnvelope;
    if (!validation.ok) {
      sendEvent(reply, "error", {
        message: `คำตอบไม่ผ่านการตรวจ: ${validation.blockReasons.join(" | ")}`,
        recoverable: true,
      });
    }

    for (const flag of envelope.flags) {
      sendEvent(reply, "flag", { kind: flag });
    }

    // runAgent ยังเรียก Anthropic แบบ non-streaming (base.ts) จึงจำลอง delta ด้วยการตัด message เป็นก้อน
    // แทน token จริงจากโมเดล — ถ้าจะสตรีมจริงต้องเปลี่ยน runAgent ไปใช้ streaming API ทีหลัง
    const CHUNK_SIZE = 12;
    for (let i = 0; i < envelope.message.length; i += CHUNK_SIZE) {
      sendEvent(reply, "delta", { agent: "vita", text: envelope.message.slice(i, i + CHUNK_SIZE) });
      await sleep(20);
    }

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

    sendEvent(reply, "usage", {
      cost_usd: costUsd,
      day_total: budgetCheck.spentTodayUsd + costUsd,
      day_limit: budgetConfig.dailyBudgetUsd,
    });

    sendEvent(reply, "done", { envelope });
  } catch (err) {
    sendEvent(reply, "error", { message: err instanceof Error ? err.message : String(err), recoverable: true });
  } finally {
    reply.raw.end();
  }
});

const port = Number(process.env.PORT ?? 8787);
fastify.listen({ port, host: "127.0.0.1" }).catch((err) => {
  fastify.log.error(err);
  process.exit(1);
});
