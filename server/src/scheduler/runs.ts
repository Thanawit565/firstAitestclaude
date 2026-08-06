import type Database from "better-sqlite3";

export function getLastRunAt(db: Database.Database, job: string): Date | undefined {
  const row = db.prepare(`SELECT last_run_at FROM scheduler_runs WHERE job = ?`).get(job) as
    | { last_run_at: string }
    | undefined;
  return row ? new Date(row.last_run_at) : undefined;
}

export function markRun(db: Database.Database, job: string, at: Date = new Date()): void {
  db.prepare(
    `INSERT INTO scheduler_runs (job, last_run_at) VALUES (?, ?)
     ON CONFLICT(job) DO UPDATE SET last_run_at = excluded.last_run_at`,
  ).run(job, at.toISOString());
}
