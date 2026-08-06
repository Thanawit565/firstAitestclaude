import { describe, expect, it } from "vitest";
import { filterFreshNews } from "./marketWatch.js";

describe("filterFreshNews", () => {
  it("ไม่เคยเช็คมาก่อน (cutoff undefined) → ถือว่าทุกข่าวใหม่หมด", () => {
    const items = [{ published_at: "2026-01-01T00:00:00.000Z" }];
    expect(filterFreshNews(items, undefined)).toHaveLength(1);
  });

  it("กรองเฉพาะข่าวที่ published_at ใหม่กว่า cutoff — นี่คือเกตโค้ดล้วนก่อนเรียก Ledger", () => {
    const cutoff = new Date("2026-01-05T00:00:00.000Z");
    const items = [
      { published_at: "2026-01-04T00:00:00.000Z" }, // เก่ากว่า cutoff
      { published_at: "2026-01-06T00:00:00.000Z" }, // ใหม่กว่า cutoff
    ];
    const result = filterFreshNews(items, cutoff);
    expect(result).toHaveLength(1);
    expect(result[0]?.published_at).toBe("2026-01-06T00:00:00.000Z");
  });

  it("ไม่มีข่าวใหม่เลย → array ว่าง (ไม่เรียก LLM)", () => {
    const cutoff = new Date("2026-01-05T00:00:00.000Z");
    const items = [{ published_at: "2026-01-01T00:00:00.000Z" }];
    expect(filterFreshNews(items, cutoff)).toHaveLength(0);
  });
});
