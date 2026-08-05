import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — ใช้ DB_PATH ค่าเริ่มต้นแทน
}

interface DailyRow {
  day: string;
  triggered_by: string;
  requests: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
}

function main(): void {
  const db = openDb(process.env.DB_PATH ?? "./data/agentworld.db");
  const rows = db
    .prepare(
      `SELECT
         substr(ts, 1, 10) as day,
         triggered_by,
         COUNT(*) as requests,
         SUM(input_tokens) as input_tokens,
         SUM(output_tokens) as output_tokens,
         SUM(cost_usd) as cost_usd
       FROM usage_log
       WHERE ts >= datetime('now', '-7 days')
       GROUP BY day, triggered_by
       ORDER BY day DESC, triggered_by`,
    )
    .all() as DailyRow[];
  db.close();

  if (rows.length === 0) {
    console.log("ยังไม่มีการใช้งานใน 7 วันที่ผ่านมา");
    return;
  }

  console.log("วันที่       | ต้นทาง     | คำสั่ง | input   | output  | ต้นทุน (USD)");
  console.log("-------------|------------|--------|---------|---------|-------------");
  let total = 0;
  for (const row of rows) {
    total += row.cost_usd;
    console.log(
      `${row.day} | ${row.triggered_by.padEnd(10)} | ${String(row.requests).padStart(6)} | ${String(row.input_tokens).padStart(7)} | ${String(row.output_tokens).padStart(7)} | $${row.cost_usd.toFixed(4)}`,
    );
  }
  console.log("-------------|------------|--------|---------|---------|-------------");
  console.log(`รวม 7 วัน: $${total.toFixed(4)}`);
}

main();
