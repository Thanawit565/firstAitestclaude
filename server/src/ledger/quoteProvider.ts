// Tool Bus แบบ provider-adapter ตาม docs/01 §8 — interface เดียว getQuote แต่มีหลาย adapter เรียง fallback
export interface QuoteResult {
  price: number;
  currency: string;
  source: string;
  fetched_at: string;
  change_pct_24h: number | undefined;
}

export type QuoteFetcher = (symbol: string) => Promise<QuoteResult>;

const FETCH_TIMEOUT_MS = 8000;

export function twelveDataAdapter(apiKey: string): QuoteFetcher {
  return async (symbol) => {
    const url = `https://api.twelvedata.com/quote?symbol=${encodeURIComponent(symbol)}&apikey=${apiKey}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`twelvedata HTTP ${res.status}`);
    const data = (await res.json()) as {
      close?: string;
      currency?: string;
      percent_change?: string;
      code?: number;
      message?: string;
    };
    if (data.code || !data.close) throw new Error(data.message ?? "twelvedata: ไม่มีข้อมูล");
    return {
      price: Number(data.close),
      currency: data.currency ?? "USD",
      source: "twelvedata",
      fetched_at: new Date().toISOString(),
      change_pct_24h: data.percent_change ? Number(data.percent_change) : undefined,
    };
  };
}

export function finnhubAdapter(apiKey: string): QuoteFetcher {
  return async (symbol) => {
    const url = `https://finnhub.io/api/v1/quote?symbol=${encodeURIComponent(symbol)}&token=${apiKey}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`finnhub HTTP ${res.status}`);
    const data = (await res.json()) as { c?: number; dp?: number };
    if (!data.c) throw new Error("finnhub: ไม่มีข้อมูล");
    return {
      price: data.c,
      currency: "USD",
      source: "finnhub",
      fetched_at: new Date().toISOString(),
      change_pct_24h: data.dp,
    };
  };
}

/** ลองทีละ adapter ตามลำดับ — ตัวแรกที่สำเร็จคือคำตอบ ล้มหมดทุกตัวจึงโยน error รวม (ห้ามมีเลขหลอกออกไป) */
export async function fetchQuoteWithFallback(symbol: string, adapters: QuoteFetcher[]): Promise<QuoteResult> {
  const errors: string[] = [];
  for (const adapter of adapters) {
    try {
      return await adapter(symbol);
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }
  throw new Error(`ดึงราคาไม่สำเร็จจากทุก provider: ${errors.join(" | ") || "ไม่มี provider ให้ลอง"}`);
}
