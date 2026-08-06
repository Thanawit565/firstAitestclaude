import type Database from "better-sqlite3";
import type { ToolDef } from "../agents/base.js";

interface SaveConceptInput {
  title: string;
  content: string;
}
interface GenImageInput {
  prompt: string;
}

/** v2 (docs/02 §4): interface ต้องมีไว้ แต่ยังไม่ต่อเครื่องมือสร้างภาพจริง — คืน error ตรงๆ เสมอ ไม่แสร้งว่าทำได้ */
async function genImageStub(_prompt: string): Promise<{ error: string }> {
  return { error: "ยังไม่ได้ต่อเครื่องมือสร้างภาพจริงในระบบนี้ (Phase 6 เปิด interface ไว้เฉยๆ)" };
}

export function museTools(db: Database.Database): ToolDef[] {
  return [
    {
      name: "saveConcept",
      description: "บันทึกคอนเซปต์ที่สรุปได้แล้วลงฐานข้อมูล",
      input_schema: {
        type: "object",
        properties: { title: { type: "string" }, content: { type: "string" } },
        required: ["title", "content"],
      },
      handler: async (raw) => {
        const input = raw as unknown as SaveConceptInput;
        const info = db
          .prepare(`INSERT INTO concepts (ts, title, content) VALUES (?, ?, ?)`)
          .run(new Date().toISOString(), input.title, input.content);
        return { id: info.lastInsertRowid };
      },
    },
    {
      name: "genImage",
      description: "สร้างไฟล์ภาพจริงจาก prompt — ยังไม่ได้ต่อเครื่องมือจริงในระบบนี้ เรียกแล้วจะได้ error กลับมาเสมอ",
      input_schema: {
        type: "object",
        properties: { prompt: { type: "string" } },
        required: ["prompt"],
      },
      handler: async (raw) => {
        const { prompt } = raw as unknown as GenImageInput;
        return genImageStub(prompt);
      },
    },
  ];
}
