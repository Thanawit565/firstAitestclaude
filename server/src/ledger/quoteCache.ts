import type Database from "better-sqlite3";
import type { QuoteResult } from "./quoteProvider.js";

// cache 60 วิ ตาม docs/01 §8 — กันยิง API ซ้ำเวลาถามหลายรอบใกล้ๆ กัน
const CACHE_TTL_MS = 60_000;

interface QuoteRow {
  price: number;
  source: string;
  fetched_at: string;
}

export function getCachedQuote(db: Database.Database, symbol: string): QuoteResult | undefined {
  const row = db
    .prepare(`SELECT price, source, fetched_at FROM quotes_cache WHERE symbol = ? ORDER BY fetched_at DESC LIMIT 1`)
    .get(symbol) as QuoteRow | undefined;
  if (!row) return undefined;
  if (Date.now() - new Date(row.fetched_at).getTime() > CACHE_TTL_MS) return undefined;
  // หมายเหตุ: quotes_cache เก็บแค่ price/source/fetched_at ตามสคีมาเดิม — cache hit จะไม่มี change_pct_24h
  return { price: row.price, currency: "USD", source: row.source, fetched_at: row.fetched_at, change_pct_24h: undefined };
}

export function saveQuoteToCache(db: Database.Database, symbol: string, quote: QuoteResult): void {
  db.prepare(`INSERT OR REPLACE INTO quotes_cache (symbol, price, source, fetched_at) VALUES (?, ?, ?, ?)`).run(
    symbol,
    quote.price,
    quote.source,
    quote.fetched_at,
  );
}
