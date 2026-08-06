/** Market Watch ตาม docs/03 §7 (ทุก 30 นาที) — เช็คข่าวใหม่ด้วยโค้ดล้วนก่อน มีถึงค่อยเรียก Ledger */
import { randomUUID } from "node:crypto";
import type Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import type { Envelope } from "@agent-world/shared";
import { runAgent } from "../../agents/base.js";
import { loadAgentPrompt, loadAgentTools } from "../../agents/registry.js";
import { ledgerTools } from "../../tools/ledger.js";
import { applyMemoryWrites, formatMemoryForPrompt, getWorkingMemory, updateDigest } from "../../memory/workingMemory.js";
import { checkBudgetBeforeRequest, type BudgetConfig } from "../../budget.js";
import { logSchedulerUsage } from "../usageLog.js";

interface NewsItem {
  title: string;
  url: string;
  source: string;
  published_at: string;
}

export interface MarketWatchResult {
  triggered: boolean;
  newsCount: number;
  ledgerEnvelope?: Envelope;
  reason?: string;
}

/** ตรรกะล้วน: ข่าวไหนใหม่กว่าครั้งที่แล้วที่เช็ค — นี่คือ "โค้ดล้วน" ที่ตัดสินว่าจะเรียก LLM หรือไม่ ไม่ใช่ LLM ตัดสินเอง */
export function filterFreshNews<T extends { published_at: string }>(items: T[], cutoff: Date | undefined): T[] {
  const cutoffMs = cutoff?.getTime() ?? 0;
  return items.filter((item) => new Date(item.published_at).getTime() > cutoffMs);
}

export async function runMarketWatch(
  client: Anthropic,
  db: Database.Database,
  model: string,
  budgetConfig: BudgetConfig,
  lastRunAt: Date | undefined,
): Promise<MarketWatchResult> {
  const holdings = db.prepare(`SELECT symbol FROM holdings`).all() as { symbol: string }[];
  if (holdings.length === 0) {
    return { triggered: false, newsCount: 0, reason: "ไม่มี holdings ให้ติดตาม" };
  }

  const getNews = ledgerTools(db).find((t) => t.name === "getNews")!;
  const newsResult = (await getNews.handler({ symbols: holdings.map((h) => h.symbol) })) as { items: NewsItem[] };
  const freshItems = filterFreshNews(newsResult.items, lastRunAt);

  if (freshItems.length === 0) {
    return { triggered: false, newsCount: 0 };
  }

  const check = checkBudgetBeforeRequest(db, "scheduler", budgetConfig);
  if (!check.allowed) {
    return { triggered: false, newsCount: freshItems.length, reason: check.reason };
  }

  const traceId = randomUUID();
  const basePrompt = loadAgentPrompt("ledger");
  const memory = getWorkingMemory(db, "ledger");
  const systemPrompt = `${basePrompt}\n\n## ความจำล่าสุด\n${formatMemoryForPrompt(memory)}`;
  const titles = freshItems.map((i) => `- ${i.title} (${i.source})`).join("\n");
  const userMessage = `มีข่าวใหม่ ${freshItems.length} ชิ้นที่แตะสัญลักษณ์ในพอร์ต (Market Watch อัตโนมัติ):\n${titles}\n\nช่วยสรุปผลกระทบให้หน่อย`;

  const { envelope, usage } = await runAgent({
    client,
    agent: "ledger",
    model,
    systemPrompt,
    tools: loadAgentTools("ledger", db),
    userMessage,
    traceId,
  });
  logSchedulerUsage(db, traceId, "ledger", model, usage);
  applyMemoryWrites(db, "ledger", envelope.memory_writes);
  updateDigest(db, "ledger", envelope.digest_update);

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO messages (ts, direction, agent, content, envelope_json, trace_id) VALUES (?, 'agent', 'ledger', ?, ?, ?)`,
  ).run(now, envelope.message, JSON.stringify(envelope), traceId);

  return { triggered: true, newsCount: freshItems.length, ledgerEnvelope: envelope };
}
