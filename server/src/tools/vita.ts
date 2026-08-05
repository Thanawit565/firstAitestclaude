import type Database from "better-sqlite3";
import type { ToolDef } from "../agents/base.js";

interface WorkoutInput {
  date: string;
  type: string;
  exercises: string[];
  duration_min?: number;
  rpe?: number;
  note?: string;
}

interface NutritionInput {
  date: string;
  protein_g?: number;
  kcal?: number;
  note?: string;
}

interface HistoryInput {
  days: number;
}

export function vitaTools(db: Database.Database): ToolDef[] {
  return [
    {
      name: "logWorkout",
      description: "บันทึกการเทรนของวันที่ระบุลงฐานข้อมูล",
      input_schema: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          type: { type: "string", description: "เช่น เวท, คาร์ดิโอ, พัก" },
          exercises: { type: "array", items: { type: "string" } },
          duration_min: { type: "number" },
          rpe: { type: "number", description: "1-10" },
          note: { type: "string" },
        },
        required: ["date", "type", "exercises"],
      },
      handler: async (raw) => {
        const input = raw as unknown as WorkoutInput;
        const info = db
          .prepare(
            `INSERT INTO workouts (date, type, exercises_json, duration_min, rpe, note)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(
            input.date,
            input.type,
            JSON.stringify(input.exercises ?? []),
            input.duration_min ?? null,
            input.rpe ?? null,
            input.note ?? null,
          );
        return { id: info.lastInsertRowid };
      },
    },
    {
      name: "logNutrition",
      description: "บันทึกโภชนาการของวันที่ระบุลงฐานข้อมูล",
      input_schema: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          protein_g: { type: "number" },
          kcal: { type: "number" },
          note: { type: "string" },
        },
        required: ["date"],
      },
      handler: async (raw) => {
        const input = raw as unknown as NutritionInput;
        const info = db
          .prepare(
            `INSERT INTO nutrition (date, protein_g, kcal, note) VALUES (?, ?, ?, ?)`,
          )
          .run(input.date, input.protein_g ?? null, input.kcal ?? null, input.note ?? null);
        return { id: info.lastInsertRowid };
      },
    },
    {
      name: "getHistory",
      description: "ดึงประวัติการเทรนและโภชนาการย้อนหลัง N วัน จากฐานข้อมูลจริง",
      input_schema: {
        type: "object",
        properties: {
          days: { type: "number", description: "จำนวนวันย้อนหลัง" },
        },
        required: ["days"],
      },
      handler: async (raw) => {
        const input = raw as unknown as HistoryInput;
        const since = new Date(Date.now() - input.days * 86_400_000).toISOString().slice(0, 10);
        const workouts = db
          .prepare(`SELECT * FROM workouts WHERE date >= ? ORDER BY date DESC LIMIT 20`)
          .all(since);
        const nutrition = db
          .prepare(`SELECT * FROM nutrition WHERE date >= ? ORDER BY date DESC LIMIT 20`)
          .all(since);
        return { workouts, nutrition };
      },
    },
  ];
}
