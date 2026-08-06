/** DB Backup ตาม docs/03 §7 (03:00 ทุกวัน) — ไม่ใช้ LLM เลย คัดลอกไฟล์ + เก็บ 7 ชุดล่าสุด */
import { existsSync, copyFileSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { basename, join } from "node:path";
import Database from "better-sqlite3";

const KEEP_COUNT = 7;

export function runDbBackup(dbPath: string, backupDir: string, now: Date = new Date()): string {
  mkdirSync(backupDir, { recursive: true });
  // db.ts เปิด WAL mode เสมอ — ข้อมูลล่าสุดอาจยังอยู่ใน .db-wal ไม่ใช่ .db เฉยๆ
  // ต้อง checkpoint ก่อน ไม่งั้น backup/restore จะได้ข้อมูลเก่ากว่าที่คิด (พบจากการทดสอบ restore จริงตามที่ docs/05 บังคับ)
  if (existsSync(dbPath)) checkpointWal(dbPath);

  const stamp = now.toISOString().replace(/[:.]/g, "-");
  const backupPath = join(backupDir, `${basename(dbPath, ".db")}-${stamp}.db`);
  copyFileSync(dbPath, backupPath);
  rotateBackups(backupDir, KEEP_COUNT);
  return backupPath;
}

function checkpointWal(dbPath: string): void {
  const db = new Database(dbPath);
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.close();
}

function rotateBackups(backupDir: string, keepCount: number): void {
  const files = readdirSync(backupDir)
    .filter((f) => f.endsWith(".db"))
    .map((f) => ({ name: f, mtimeMs: statSync(join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const file of files.slice(keepCount)) {
    unlinkSync(join(backupDir, file.name));
  }
}
