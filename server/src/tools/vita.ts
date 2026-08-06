import type Database from "better-sqlite3";
import { z } from "zod";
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
      inputSchema: {
        date: z.string().describe("YYYY-MM-DD"),
        type: z.string().describe("เช่น เวท, คาร์ดิโอ, พัก"),
        exercises: z.array(z.string()),
        duration_min: z.number().optional(),
        rpe: z.number().describe("1-10").optional(),
        note: z.string().optional(),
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
      inputSchema: {
        date: z.string().describe("YYYY-MM-DD"),
        protein_g: z.number().optional(),
        kcal: z.number().optional(),
        note: z.string().optional(),
      },
      handler: async (raw) => {
        const input = raw as unknown as NutritionInput;
        const info = db
          .prepare(`INSERT INTO nutrition (date, protein_g, kcal, note) VALUES (?, ?, ?, ?)`)
          .run(input.date, input.protein_g ?? null, input.kcal ?? null, input.note ?? null);
        return { id: info.lastInsertRowid };
      },
    },
    {
      name: "getHistory",
      description: "ดึงประวัติการเทรนและโภชนาการย้อนหลัง N วัน จากฐานข้อมูลจริง",
      inputSchema: {
        days: z.number().describe("จำนวนวันย้อนหลัง"),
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
