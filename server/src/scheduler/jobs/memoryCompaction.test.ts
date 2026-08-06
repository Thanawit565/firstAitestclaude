import { describe, expect, it } from "vitest";
import { needsCompaction } from "./memoryCompaction.js";

describe("needsCompaction", () => {
  it("ไม่ยุบถ้าจำนวนแถวน้อยแม้ตัวอักษรจะเยอะ (กันยุบข้อมูลที่จำเป็นทิ้งเปล่าๆ)", () => {
    expect(needsCompaction(5, 999_999)).toBe(false);
  });

  it("ไม่ยุบถ้าความยาวยังไม่เกินเพดานแม้แถวจะเยอะ", () => {
    expect(needsCompaction(500, 100)).toBe(false);
  });

  it("ยุบเมื่อทั้งจำนวนแถวและความยาวเกินเพดานพร้อมกัน", () => {
    expect(needsCompaction(500, 999_999)).toBe(true);
  });
});
