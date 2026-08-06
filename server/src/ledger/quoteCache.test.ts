import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDb } from "../db.js";
import { getCachedQuote, saveQuoteToCache } from "./quoteCache.js";
import type { QuoteResult } from "./quoteProvider.js";

let dir: string;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function makeDb() {
  dir = mkdtempSync(join(tmpdir(), "agentworld-quotecache-"));
  return openDb(join(dir, "test.db"));
}

describe("quoteCache", () => {
  it("คืนค่าที่ cache ไว้ถ้ายังไม่เกิน 60 วิ — ป้องกันการยิง API ซ้ำ (docs/01 §8)", () => {
    const db = makeDb();
    const quote: QuoteResult = { price: 165, currency: "USD", source: "twelvedata", fetched_at: new Date().toISOString(), change_pct_24h: 0.5 };
    saveQuoteToCache(db, "AMD", quote);

    const cached = getCachedQuote(db, "AMD");
    expect(cached?.price).toBe(165);
    expect(cached?.source).toBe("twelvedata");
    db.close();
  });

  it("ไม่คืนค่าที่เก่ากว่า 60 วิ — ต้องยิงใหม่", () => {
    const db = makeDb();
    const staleTime = new Date(Date.now() - 61_000).toISOString();
    db.prepare(`INSERT INTO quotes_cache (symbol, price, source, fetched_at) VALUES (?, ?, ?, ?)`).run(
      "AMD",
      165,
      "twelvedata",
      staleTime,
    );

    expect(getCachedQuote(db, "AMD")).toBeUndefined();
    db.close();
  });

  it("ไม่มีอะไรใน cache เลย → undefined", () => {
    const db = makeDb();
    expect(getCachedQuote(db, "NVDA")).toBeUndefined();
    db.close();
  });
});
