import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

function main(): void {
  const [, , backupFile, targetPath] = process.argv;
  const target = targetPath ?? process.env.DB_PATH ?? "./data/agentworld.db";

  if (!backupFile) {
    console.error("ใช้งาน: npm run db-restore -- <backup-file> [target-path]");
    process.exit(1);
  }
  if (!existsSync(backupFile)) {
    console.error(`ไม่พบไฟล์ backup: ${backupFile}`);
    process.exit(1);
  }

  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(backupFile, target);
  console.log(`restore แล้ว: ${backupFile} → ${target}`);
}

main();
