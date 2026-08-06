import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";

try {
  process.loadEnvFile?.(join(dirname(fileURLToPath(import.meta.url)), "../../.env"));
} catch {
  // ไม่มี .env — ไม่จำเป็นสำหรับคำสั่งนี้ (ไม่แตะ LLM เลย)
}

function usage(): never {
  console.error('ใช้งาน: npm run holdings -- add <symbol> <asset_class> <qty> <avg_cost> <currency>');
  console.error("        npm run holdings -- list");
  process.exit(1);
}

function main(): void {
  const [, , cmd, ...rest] = process.argv;
  const db = openDb(process.env.DB_PATH ?? "./data/agentworld.db");

  if (cmd === "add") {
    const [symbol, assetClass, qty, avgCost, currency] = rest;
    if (!symbol || !assetClass || !qty || !avgCost || !currency) usage();
    db.prepare(
      `INSERT INTO holdings (symbol, asset_class, qty, avg_cost, currency) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(symbol) DO UPDATE SET asset_class = excluded.asset_class, qty = excluded.qty, avg_cost = excluded.avg_cost, currency = excluded.currency`,
    ).run(symbol, assetClass, Number(qty), Number(avgCost), currency);
    console.log(`บันทึก ${symbol} แล้ว (${assetClass}, qty=${qty}, avg_cost=${avgCost} ${currency})`);
  } else if (cmd === "list") {
    const rows = db.prepare(`SELECT symbol, asset_class, qty, avg_cost, currency FROM holdings`).all();
    if (rows.length === 0) console.log("(ยังไม่มี holdings — ใช้ npm run holdings -- add ... เพื่อเพิ่ม)");
    else console.table(rows);
  } else {
    usage();
  }

  db.close();
}

main();
