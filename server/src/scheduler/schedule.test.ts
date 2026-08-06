import { describe, expect, it } from "vitest";
import { isDue, type DailySpec, type IntervalSpec, type WeeklySpec } from "./schedule.js";

describe("isDue — daily", () => {
  const morningBrief: DailySpec = { kind: "daily", hour: 7, minute: 0 };

  it("ถึงเวลาพอดีและยังไม่เคยรัน → due", () => {
    expect(isDue(morningBrief, new Date(2026, 0, 5, 7, 0), undefined)).toBe(true);
  });

  it("ยังไม่ถึงเวลา → ไม่ due", () => {
    expect(isDue(morningBrief, new Date(2026, 0, 5, 6, 59), undefined)).toBe(false);
    expect(isDue(morningBrief, new Date(2026, 0, 5, 7, 1), undefined)).toBe(false);
  });

  it("ถึงเวลาแล้วแต่เพิ่งรันไปเมื่อ 30 วิก่อน (นาทีเดียวกัน) → ไม่ due ซ้ำ", () => {
    const now = new Date(2026, 0, 5, 7, 0, 30);
    const lastRun = new Date(2026, 0, 5, 7, 0, 0);
    expect(isDue(morningBrief, now, lastRun)).toBe(false);
  });

  it("ถึงเวลาเดิมของวันถัดไป (ผ่านมา 24 ชม.) → due อีกครั้ง", () => {
    const now = new Date(2026, 0, 6, 7, 0, 0);
    const lastRun = new Date(2026, 0, 5, 7, 0, 0);
    expect(isDue(morningBrief, now, lastRun)).toBe(true);
  });
});

describe("isDue — weekly", () => {
  const weeklyReview: WeeklySpec = { kind: "weekly", weekday: 0, hour: 20, minute: 0 }; // อาทิตย์ 20:00

  it("ตรงวันอาทิตย์เวลา 20:00 → due", () => {
    const sunday = new Date(2026, 0, 4, 20, 0); // 4 ม.ค. 2026 เป็นวันอาทิตย์
    expect(sunday.getDay()).toBe(0);
    expect(isDue(weeklyReview, sunday, undefined)).toBe(true);
  });

  it("ตรงเวลาแต่ผิดวัน → ไม่ due", () => {
    const monday = new Date(2026, 0, 5, 20, 0);
    expect(isDue(weeklyReview, monday, undefined)).toBe(false);
  });
});

describe("isDue — interval", () => {
  const marketWatch: IntervalSpec = { kind: "interval", everyMinutes: 30 };

  it("ยังไม่เคยรัน → due ทันที", () => {
    expect(isDue(marketWatch, new Date(), undefined)).toBe(true);
  });

  it("รันไปแล้ว 29 นาทีก่อน → ยังไม่ due", () => {
    const now = new Date(2026, 0, 5, 10, 29);
    const lastRun = new Date(2026, 0, 5, 10, 0);
    expect(isDue(marketWatch, now, lastRun)).toBe(false);
  });

  it("รันไปแล้ว 30 นาทีก่อนพอดี → due", () => {
    const now = new Date(2026, 0, 5, 10, 30);
    const lastRun = new Date(2026, 0, 5, 10, 0);
    expect(isDue(marketWatch, now, lastRun)).toBe(true);
  });
});
