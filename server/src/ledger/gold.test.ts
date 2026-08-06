import { describe, expect, it } from "vitest";
import { goldThb } from "./gold.js";

describe("goldThb", () => {
  it("คำนวณตามสูตร spot × 0.4753 × USD/THB ตาม docs/01 §8", () => {
    const result = goldThb(2000, 35);
    expect(result.baht_price).toBeCloseTo(2000 * 0.4753 * 35, 2);
  });

  it("ปัดเศษสองตำแหน่งและอธิบายสูตรใน formula_note", () => {
    const result = goldThb(2650.333, 34.9);
    expect(result.baht_price).toBe(Math.round(2650.333 * 0.4753 * 34.9 * 100) / 100);
    expect(result.formula_note).toContain("0.4753");
  });
});
