/**
 * ตรรกะเช็คว่าถึงเวลารันงานหรือยัง — โค้ดล้วน ไม่แตะ LLM/DB/นาฬิกาจริงเลย จึงเทสได้ตรงไปตรงมา
 * ใช้แทน node-cron: schedule ของโปรเจกต์นี้ตายตัวพอ (รายวัน/รายสัปดาห์/ทุก N นาที) ไม่ต้องมี cron parser เต็มรูปแบบ
 */
export interface DailySpec {
  kind: "daily";
  hour: number;
  minute: number;
}
export interface WeeklySpec {
  kind: "weekly";
  /** 0 = อาทิตย์ ตาม Date.getDay() */
  weekday: number;
  hour: number;
  minute: number;
}
export interface IntervalSpec {
  kind: "interval";
  everyMinutes: number;
}
export type JobSpec = DailySpec | WeeklySpec | IntervalSpec;

// กันยิงซ้ำหลายครั้งถ้า tick ถี่กว่า 1 นาทีในหน้าต่างเวลาเดียวกัน
const DEDUPE_WINDOW_MS = 60_000;

/**
 * ข้อจำกัด v1: ถ้าโปรเซสไม่ทำงานตอนถึงเวลาพอดี (เช่นปิดเครื่องข้ามเวลา 07:00) งาน daily/weekly วันนั้นจะไม่รันย้อนหลัง
 * ต้องมี tick อย่างน้อยทุก ~1 นาทีระหว่างที่โปรเซสมีชีวิตอยู่ถึงจะไม่พลาดหน้าต่างเวลา
 */
export function isDue(spec: JobSpec, now: Date, lastRunAt: Date | undefined): boolean {
  if (spec.kind === "interval") {
    if (!lastRunAt) return true;
    return now.getTime() - lastRunAt.getTime() >= spec.everyMinutes * 60_000;
  }

  const matchesTimeOfDay = now.getHours() === spec.hour && now.getMinutes() === spec.minute;
  const matchesWeekday = spec.kind === "weekly" ? now.getDay() === spec.weekday : true;
  if (!matchesTimeOfDay || !matchesWeekday) return false;

  if (!lastRunAt) return true;
  return now.getTime() - lastRunAt.getTime() >= DEDUPE_WINDOW_MS;
}
