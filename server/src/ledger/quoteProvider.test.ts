import { describe, expect, it } from "vitest";
import { fetchQuoteWithFallback, type QuoteFetcher, type QuoteResult } from "./quoteProvider.js";

function fakeQuote(source: string): QuoteResult {
  return { price: 100, currency: "USD", source, fetched_at: new Date().toISOString(), change_pct_24h: 1.2 };
}

describe("fetchQuoteWithFallback", () => {
  it("ใช้ adapter ตัวแรกที่สำเร็จ", async () => {
    const first: QuoteFetcher = async () => fakeQuote("provider-a");
    const second: QuoteFetcher = async () => fakeQuote("provider-b");
    const result = await fetchQuoteWithFallback("AMD", [first, second]);
    expect(result.source).toBe("provider-a");
  });

  it("ตกไป adapter ถัดไปเมื่อตัวแรกล้ม (fallback chain ตาม docs/01 §8)", async () => {
    const failing: QuoteFetcher = async () => {
      throw new Error("provider-a down");
    };
    const working: QuoteFetcher = async () => fakeQuote("provider-b");
    const result = await fetchQuoteWithFallback("AMD", [failing, working]);
    expect(result.source).toBe("provider-b");
  });

  it("โยน error รวมเมื่อ adapter ล้มหมดทุกตัว — ห้ามคืนตัวเลขปลอม", async () => {
    const failA: QuoteFetcher = async () => {
      throw new Error("a down");
    };
    const failB: QuoteFetcher = async () => {
      throw new Error("b down");
    };
    await expect(fetchQuoteWithFallback("AMD", [failA, failB])).rejects.toThrow(/a down.*b down/s);
  });
});
