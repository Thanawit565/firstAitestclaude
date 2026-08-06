import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, describe, expect, it } from "vitest";
import { openDb } from "../../db.js";
import { runDbBackup } from "./dbBackup.js";

let dir: string;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("runDbBackup", () => {
  it("คัดลอก DB ไปยัง backupDir และข้อมูลอ่านได้จริงจากไฟล์ backup", () => {
    dir = mkdtempSync(join(tmpdir(), "agentworld-backup-"));
    const dbPath = join(dir, "agentworld.db");
    const backupDir = join(dir, "backups");

    const db = openDb(dbPath);
    db.prepare(`INSERT INTO holdings (symbol, asset_class, qty, avg_cost, currency) VALUES (?, ?, ?, ?, ?)`).run(
      "AMD",
      "equity",
      10,
      150,
      "USD",
    );
    db.close();

    const backupPath = runDbBackup(dbPath, backupDir);
    expect(existsSync(backupPath)).toBe(true);

    const restored = new Database(backupPath, { readonly: true });
    const rows = restored.prepare(`SELECT symbol, qty FROM holdings`).all();
    restored.close();
    expect(rows).toEqual([{ symbol: "AMD", qty: 10 }]);
  });

  it("REGRESSION: backup ต้องมีข้อมูลที่เพิ่งเขียนแม้ยังไม่ปิด connection (WAL checkpoint ก่อน copy)", () => {
    // บั๊กจริงที่เจอตอนทดสอบ restore จริงครั้งแรก: backup ที่ copy ไฟล์ .db เฉยๆ โดยไม่ checkpoint WAL ก่อน
    // จะได้ backup ที่ข้อมูลล่าสุดหายไป เพราะข้อมูลยังค้างอยู่ใน .db-wal ไม่ใช่ .db
    dir = mkdtempSync(join(tmpdir(), "agentworld-backup-wal-"));
    const dbPath = join(dir, "agentworld.db");
    const backupDir = join(dir, "backups");

    const db = openDb(dbPath); // เปิดค้างไว้ ไม่ปิด — จำลองแอปที่ยังรันอยู่ตอน backup ทำงาน
    db.prepare(`INSERT INTO holdings (symbol, asset_class, qty, avg_cost, currency) VALUES (?, ?, ?, ?, ?)`).run(
      "NVDA",
      "equity",
      5,
      200,
      "USD",
    );

    const backupPath = runDbBackup(dbPath, backupDir);
    const restored = new Database(backupPath, { readonly: true });
    const rows = restored.prepare(`SELECT symbol FROM holdings`).all();
    restored.close();
    db.close();

    expect(rows).toEqual([{ symbol: "NVDA" }]);
  });

  it("เก็บ backup ไว้แค่ 7 ชุดล่าสุด ตัวเก่ากว่านั้นถูกลบ", () => {
    dir = mkdtempSync(join(tmpdir(), "agentworld-backup-rotate-"));
    const dbPath = join(dir, "agentworld.db");
    const backupDir = join(dir, "backups");
    const db = openDb(dbPath);
    db.close();

    for (let i = 0; i < 9; i++) {
      runDbBackup(dbPath, backupDir, new Date(2026, 0, 1 + i, 3, 0, i));
    }

    const files = readdirSync(backupDir).filter((f) => f.endsWith(".db"));
    expect(files).toHaveLength(7);
  });
});
