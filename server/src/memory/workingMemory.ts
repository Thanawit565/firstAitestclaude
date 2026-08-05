import type Database from "better-sqlite3";
import type { AgentName, Envelope } from "@agent-world/shared";

export interface MemoryFact {
  key: string;
  value: string;
  confidence: string;
  updatedAt: string;
}

/** v1: ดึง 20 แถวล่าสุดตรงๆ ห้ามทำให้ฉลาดกว่านี้จนกว่าจะผ่าน Phase 6 (docs/05 §6) */
export function getWorkingMemory(db: Database.Database, agent: AgentName, limit = 20): MemoryFact[] {
  return db
    .prepare(
      `SELECT key, value, confidence, updated_at as updatedAt
       FROM working_memory WHERE agent = ? ORDER BY updated_at DESC LIMIT ?`,
    )
    .all(agent, limit) as MemoryFact[];
}

export function formatMemoryForPrompt(facts: MemoryFact[]): string {
  if (facts.length === 0) return "(ยังไม่มีความจำที่บันทึกไว้)";
  return facts.map((f) => `- ${f.key}: ${f.value} [${f.confidence}, ${f.updatedAt}]`).join("\n");
}

/** เขียน memory_writes ที่ envelope ส่งกลับมาลง working_memory จริง ใช้ trace_id กัน insert ซ้ำตอน retry */
export function applyMemoryWrites(
  db: Database.Database,
  agent: AgentName,
  memoryWrites: Envelope["memory_writes"],
): void {
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO working_memory (agent, key, value, confidence, updated_at) VALUES (?, ?, ?, ?, ?)`,
  );
  for (const write of memoryWrites) {
    if (write.table !== "working_memory") continue;
    const payload = write.payload as { key?: string; value?: string; confidence?: string };
    if (!payload.key || payload.value === undefined) continue;
    insert.run(agent, payload.key, String(payload.value), payload.confidence ?? "stated", now);
  }
}

export function updateDigest(db: Database.Database, agent: AgentName, summary: string | undefined): void {
  if (!summary) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO digests (agent, summary, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(agent) DO UPDATE SET summary = excluded.summary, updated_at = excluded.updated_at`,
  ).run(agent, summary, now);
}
