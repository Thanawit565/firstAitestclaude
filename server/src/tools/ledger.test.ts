import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb } from "../db.js";
import { ledgerTools } from "./ledger.js";

let dir: string;
let originalTwelveData: string | undefined;
let originalFinnhub: string | undefined;

beforeEach(() => {
  originalTwelveData = process.env.TWELVEDATA_KEY;
  originalFinnhub = process.env.FINNHUB_KEY;
  delete process.env.TWELVEDATA_KEY;
  delete process.env.FINNHUB_KEY;
});

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  if (originalTwelveData !== undefined) process.env.TWELVEDATA_KEY = originalTwelveData;
  if (originalFinnhub !== undefined) process.env.FINNHUB_KEY = originalFinnhub;
});

function makeDb() {
  dir = mkdtempSync(join(tmpdir(), "agentworld-ledgertools-"));
  return openDb(join(dir, "test.db"));
}

describe("ledgerTools getQuote", () => {
  it("ไม่มี provider ตั้งค่าไว้ → คืน error object ที่ไม่มี field 'price' เลย (ห้ามมีเลขหลอก)", async () => {
    const db = makeDb();
    const getQuote = ledgerTools(db).find((t) => t.name === "getQuote")!;
    const result = (await getQuote.handler({ symbol: "AMD" })) as Record<string, unknown>;

    expect(result).toHaveProperty("error");
    expect(result).not.toHaveProperty("price");
    db.close();
  });

  it("มี cache ภายใน 60 วิ → คืนราคาจาก cache แม้ไม่มี provider ตั้งค่าไว้เลย", async () => {
    const db = makeDb();
    db.prepare(`INSERT INTO quotes_cache (symbol, price, source, fetched_at) VALUES (?, ?, ?, ?)`).run(
      "AMD",
      171.5,
      "twelvedata",
      new Date().toISOString(),
    );

    const getQuote = ledgerTools(db).find((t) => t.name === "getQuote")!;
    const result = (await getQuote.handler({ symbol: "AMD" })) as Record<string, unknown>;

    expect(result.price).toBe(171.5);
    expect(result).not.toHaveProperty("error");
    db.close();
  });
});

describe("ledgerTools goldThb", () => {
  it("คำนวณผ่านฟังก์ชันในโค้ด ไม่ใช่ tool ปลอม", async () => {
    const db = makeDb();
    const goldTool = ledgerTools(db).find((t) => t.name === "goldThb")!;
    const result = (await goldTool.handler({ spot: 2000, usdthb: 35 })) as { baht_price: number };
    expect(result.baht_price).toBeCloseTo(2000 * 0.4753 * 35, 2);
    db.close();
  });
});

describe("ledgerTools getHoldings", () => {
  it("ดึงรายการจากตาราง holdings จริง", async () => {
    const db = makeDb();
    db.prepare(`INSERT INTO holdings (symbol, asset_class, qty, avg_cost, currency) VALUES (?, ?, ?, ?, ?)`).run(
      "AMD",
      "equity",
      10,
      150,
      "USD",
    );
    const getHoldings = ledgerTools(db).find((t) => t.name === "getHoldings")!;
    const result = (await getHoldings.handler({})) as { holdings: Array<{ symbol: string }> };
    expect(result.holdings).toHaveLength(1);
    expect(result.holdings[0]?.symbol).toBe("AMD");
    db.close();
  });
});
