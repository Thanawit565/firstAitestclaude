import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDb } from "../db.js";
import { getLastRunAt, markRun } from "./runs.js";

let dir: string;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

function makeDb() {
  dir = mkdtempSync(join(tmpdir(), "agentworld-schedulerruns-"));
  return openDb(join(dir, "test.db"));
}

describe("scheduler runs", () => {
  it("ไม่เคยรันมาก่อน → undefined", () => {
    const db = makeDb();
    expect(getLastRunAt(db, "morning_brief")).toBeUndefined();
    db.close();
  });

  it("markRun แล้วอ่านกลับมาได้ค่าเดิม", () => {
    const db = makeDb();
    const at = new Date(2026, 0, 5, 7, 0, 0);
    markRun(db, "morning_brief", at);
    expect(getLastRunAt(db, "morning_brief")?.getTime()).toBe(at.getTime());
    db.close();
  });

  it("markRun ซ้ำ → อัปเดตทับค่าล่าสุด ไม่สร้างแถวใหม่", () => {
    const db = makeDb();
    markRun(db, "morning_brief", new Date(2026, 0, 5, 7, 0));
    markRun(db, "morning_brief", new Date(2026, 0, 6, 7, 0));
    const rows = db.prepare(`SELECT COUNT(*) as n FROM scheduler_runs WHERE job = 'morning_brief'`).get() as { n: number };
    expect(rows.n).toBe(1);
    expect(getLastRunAt(db, "morning_brief")?.getDate()).toBe(6);
    db.close();
  });
});
