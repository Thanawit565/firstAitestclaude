import type Database from "better-sqlite3";
import type { ToolDef } from "../agents/base.js";
import { goldThb } from "../ledger/gold.js";
import { getCachedQuote, saveQuoteToCache } from "../ledger/quoteCache.js";
import { fetchQuoteWithFallback, finnhubAdapter, twelveDataAdapter, type QuoteFetcher } from "../ledger/quoteProvider.js";

interface QuoteInput {
  symbol: string;
}
interface NewsInput {
  symbols: string[];
}
interface GoldInput {
  spot: number;
  usdthb: number;
}

function buildAdapters(): QuoteFetcher[] {
  const adapters: QuoteFetcher[] = [];
  if (process.env.TWELVEDATA_KEY) adapters.push(twelveDataAdapter(process.env.TWELVEDATA_KEY));
  if (process.env.FINNHUB_KEY) adapters.push(finnhubAdapter(process.env.FINNHUB_KEY));
  return adapters;
}

export function ledgerTools(db: Database.Database): ToolDef[] {
  return [
    {
      name: "getQuote",
      description: "ดึงราคาล่าสุดของสัญลักษณ์ (หุ้น/XAUUSD) จาก provider จริง มี cache 60 วินาที ห้ามใช้ราคาจากความจำของโมเดล",
      input_schema: {
        type: "object",
        properties: { symbol: { type: "string" } },
        required: ["symbol"],
      },
      handler: async (raw) => {
        const { symbol } = raw as unknown as QuoteInput;
        const cached = getCachedQuote(db, symbol);
        if (cached) return cached;

        const adapters = buildAdapters();
        if (adapters.length === 0) {
          return { error: "ไม่ได้ตั้งค่า TWELVEDATA_KEY/FINNHUB_KEY ในเซิร์ฟเวอร์ — ดึงราคาไม่สำเร็จ" };
        }
        try {
          const quote = await fetchQuoteWithFallback(symbol, adapters);
          saveQuoteToCache(db, symbol, quote);
          return quote;
        } catch (err) {
          return { error: err instanceof Error ? err.message : String(err) };
        }
      },
    },
    {
      name: "getNews",
      description: "ดึงข่าวล่าสุดที่เกี่ยวกับสัญลักษณ์ที่ระบุ ถ้าไม่ได้ตั้งค่า provider จะบอกว่าไม่มีข่าว ไม่แต่งขึ้นเอง",
      input_schema: {
        type: "object",
        properties: {
          symbols: { type: "array", items: { type: "string" } },
          since: { type: "string", description: "ISO8601 — ไม่ระบุ = 7 วันล่าสุด" },
        },
        required: ["symbols"],
      },
      handler: async (raw) => {
        const { symbols } = raw as unknown as NewsInput;
        const finnhubKey = process.env.FINNHUB_KEY;
        if (!finnhubKey) return { items: [], note: "ไม่ได้ตั้งค่า FINNHUB_KEY — ไม่มีข่าวให้ดึง" };

        const items: Array<{ title: string; url: string; source: string; published_at: string }> = [];
        const to = new Date().toISOString().slice(0, 10);
        const from = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10);

        for (const symbol of symbols) {
          try {
            const url = `https://finnhub.io/api/v1/company-news?symbol=${encodeURIComponent(symbol)}&from=${from}&to=${to}&token=${finnhubKey}`;
            const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
            if (!res.ok) continue;
            const data = (await res.json()) as Array<{ headline: string; url: string; source: string; datetime: number }>;
            for (const n of data.slice(0, 3)) {
              items.push({ title: n.headline, url: n.url, source: n.source, published_at: new Date(n.datetime * 1000).toISOString() });
            }
          } catch {
            // ข่าวสัญลักษณ์นี้ดึงไม่สำเร็จ — ข้ามไป ไม่ทำให้ทั้งคำตอบล้ม
          }
        }
        return { items };
      },
    },
    {
      name: "goldThb",
      description: "คำนวณราคาทองคำไทยจาก spot price (USD/oz) และอัตรา USD/THB — คำนวณในโค้ดเสมอ ห้ามคิดเอง",
      input_schema: {
        type: "object",
        properties: {
          spot: { type: "number", description: "ราคาทองคำ USD ต่อออนซ์" },
          usdthb: { type: "number", description: "อัตราแลกเปลี่ยน USD/THB" },
        },
        required: ["spot", "usdthb"],
      },
      handler: async (raw) => {
        const { spot, usdthb } = raw as unknown as GoldInput;
        return goldThb(spot, usdthb);
      },
    },
    {
      name: "getHoldings",
      description: "ดึงรายการสินทรัพย์ที่ถืออยู่จริงจากฐานข้อมูล ใช้ตัดสินว่าสัญลักษณ์อยู่ในพอร์ตที่ติดตามหรือไม่",
      input_schema: { type: "object", properties: {} },
      handler: async () => {
        const rows = db.prepare(`SELECT symbol, asset_class, qty, avg_cost, currency FROM holdings`).all();
        return { holdings: rows };
      },
    },
  ];
}
