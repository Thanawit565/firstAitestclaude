import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { runDbBackup } from "./scheduler/jobs/dbBackup.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — ไม่จำเป็นสำหรับคำสั่งนี้ (ไม่แตะ LLM เลย)
}

function main(): void {
  const dbPath = process.env.DB_PATH ?? "./data/agentworld.db";
  const backupDir = process.env.BACKUP_DIR ?? "./data/backups";
  const backupPath = runDbBackup(dbPath, backupDir);
  console.log(`backup แล้ว: ${backupPath}`);
}

main();
