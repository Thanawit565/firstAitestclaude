import { describe, expect, it } from "vitest";
import { sentinelTools } from "./sentinel.js";

describe("sentinelTools", () => {
  it("ไม่มี tool เขียนไฟล์ให้เรียกเลย — บังคับ 'เขียนไฟล์ไม่ได้' ที่ระดับ tool ตาม docs/02 §6", () => {
    const tools = sentinelTools();
    const names = tools.map((t) => t.name);
    expect(names).not.toContain("writeFile");
    expect(names.some((n) => n.toLowerCase().includes("write"))).toBe(false);
  });

  it("มี tool อ่าน/รันเทสให้ใช้จริง", () => {
    const names = sentinelTools().map((t) => t.name);
    expect(names).toContain("readFile");
    expect(names).toContain("runTests");
  });
});
