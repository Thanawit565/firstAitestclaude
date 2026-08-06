import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

const SCHEMA = `
-- ทุกข้อความที่คุยกับระบบ
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,              -- ISO8601
  direction TEXT NOT NULL,       -- 'user' | 'agent' | 'system'
  agent TEXT,                    -- jarvis|vita|ledger|muse|forge|sentinel
  content TEXT NOT NULL,
  envelope_json TEXT,            -- envelope ดิบของ agent
  trace_id TEXT NOT NULL         -- ผูก 1 คำสั่งของผู้ใช้กับทุก step ที่ตามมา
);

-- เหตุการณ์ดิบต่อ agent (ชั้น 1)
CREATE TABLE IF NOT EXISTS raw_events (
  id INTEGER PRIMARY KEY, ts TEXT, agent TEXT, kind TEXT, payload_json TEXT
);

-- ความจำใช้งาน (ชั้น 2) — 1 แถว = 1 ข้อเท็จจริง
CREATE TABLE IF NOT EXISTS working_memory (
  id INTEGER PRIMARY KEY, agent TEXT NOT NULL, key TEXT, value TEXT,
  confidence TEXT,               -- 'stated' | 'derived'
  updated_at TEXT, expires_at TEXT
);

-- สรุปย่อสำหรับ JARVIS (ชั้น 3)
CREATE TABLE IF NOT EXISTS digests (
  agent TEXT PRIMARY KEY, summary TEXT, updated_at TEXT
);

-- โดเมนเฉพาะ: Vita
CREATE TABLE IF NOT EXISTS workouts (
  id INTEGER PRIMARY KEY, date TEXT, type TEXT, exercises_json TEXT,
  duration_min INTEGER, rpe INTEGER, note TEXT
);
CREATE TABLE IF NOT EXISTS nutrition (
  id INTEGER PRIMARY KEY, date TEXT, protein_g REAL, kcal REAL, note TEXT
);

-- โดเมนเฉพาะ: Ledger
CREATE TABLE IF NOT EXISTS holdings (
  symbol TEXT PRIMARY KEY, asset_class TEXT, qty REAL, avg_cost REAL, currency TEXT
);
CREATE TABLE IF NOT EXISTS quotes_cache (
  symbol TEXT, price REAL, source TEXT, fetched_at TEXT,
  PRIMARY KEY (symbol, fetched_at)
);

-- ต้นทุนทุกครั้งที่เรียก LLM
CREATE TABLE IF NOT EXISTS usage_log (
  id INTEGER PRIMARY KEY, ts TEXT, trace_id TEXT, agent TEXT, model TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
  cost_usd REAL, triggered_by TEXT  -- 'user' | 'scheduler'
);

-- โดเมนเฉพาะ: Muse
CREATE TABLE IF NOT EXISTS concepts (
  id INTEGER PRIMARY KEY, ts TEXT, title TEXT, content TEXT
);

-- Phase 6: เวลาที่ scheduler job แต่ละตัวรันครั้งล่าสุด กันยิงซ้ำในหน้าต่างเวลาเดียวกัน
CREATE TABLE IF NOT EXISTS scheduler_runs (
  job TEXT PRIMARY KEY, last_run_at TEXT NOT NULL
);
`;

export function openDb(path: string): Database.Database {
  mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}

export const TABLE_NAMES = [
  "messages",
  "raw_events",
  "working_memory",
  "digests",
  "workouts",
  "nutrition",
  "holdings",
  "quotes_cache",
  "usage_log",
  "concepts",
  "scheduler_runs",
] as const;
