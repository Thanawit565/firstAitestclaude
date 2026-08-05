import { openDb, TABLE_NAMES } from "./db.js";

const dbPath = process.env.DB_PATH ?? "./data/agentworld.db";
const db = openDb(dbPath);

const existing = db
  .prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type='table'")
  .all()
  .map((row) => row.name);

const missing = TABLE_NAMES.filter((name) => !existing.includes(name));
if (missing.length > 0) {
  throw new Error(`Migration incomplete, missing tables: ${missing.join(", ")}`);
}

console.log(`DB ready at ${dbPath} — tables: ${TABLE_NAMES.join(", ")}`);
db.close();
