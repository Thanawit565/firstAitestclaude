import { describe, expect, it } from "vitest";
import { routeByKeyword } from "./router.js";

describe("routeByKeyword", () => {
  const cases: { input: string; expected: string }[] = [
    { input: "วันนี้หุ้น AMD ราคาเท่าไหร่", expected: "ledger" },
    { input: "ทองคำวันนี้ขึ้นไหม", expected: "ledger" },
    { input: "พอร์ตฉันเป็นยังไงบ้าง", expected: "ledger" },
    { input: "วันนี้เทรนอะไรดี", expected: "vita" },
    { input: "กินโปรตีนพอไหมวันนี้", expected: "vita" },
    { input: "ไหล่เจ็บมาก ทำไงดี", expected: "vita" },
    { input: "ช่วยออกแบบโลโก้ให้หน่อย", expected: "muse" },
    { input: "อยากได้ไอเดีย UI ใหม่", expected: "muse" },
    { input: "ช่วยเขียนโค้ด function นี้หน่อย", expected: "forge" },
    { input: "แก้บั๊กตรงนี้ให้หน่อย", expected: "forge" },
    { input: "ช่วยตรวจโค้ดที่เพิ่ง merge ให้หน่อย", expected: "sentinel" },
    { input: "รันเทสให้หน่อย", expected: "sentinel" },
    { input: "สรุปสัปดาห์นี้ให้หน่อย", expected: "synthesizer" },
    { input: "ภาพรวมชีวิตตอนนี้เป็นไงบ้าง", expected: "synthesizer" },
  ];

  for (const { input, expected } of cases) {
    it(`routes "${input}" to ${expected}`, () => {
      const result = routeByKeyword(input);
      expect(result?.agents).toContain(expected);
      expect(result?.confidence).toBe(1);
    });
  }

  it("returns undefined when nothing matches, so the caller falls back to Haiku", () => {
    expect(routeByKeyword("สวัสดีตอนเช้า")).toBeUndefined();
  });
});
