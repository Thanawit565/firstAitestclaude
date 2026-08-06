import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type Database from "better-sqlite3";
import type { ToolDef } from "./base.js";
import { vitaTools } from "../tools/vita.js";
import { ledgerTools } from "../tools/ledger.js";
import { museTools } from "../tools/muse.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

// รายชื่อ agent ที่มี agent runner จริง (ไม่ใช่ทั้ง 6 ตัวใน AGENTS ของ shared — Forge/Sentinel/Jarvis มีเส้นทางของตัวเอง)
export type SupportedAgent = "vita" | "ledger" | "muse";

interface AgentEntry {
  promptPath: string;
  tools: (db: Database.Database) => ToolDef[];
}

const REGISTRY: Record<SupportedAgent, AgentEntry> = {
  vita: { promptPath: join(__dirname, "prompts/vita.md"), tools: vitaTools },
  ledger: { promptPath: join(__dirname, "prompts/ledger.md"), tools: ledgerTools },
  muse: { promptPath: join(__dirname, "prompts/muse.md"), tools: museTools },
};

export const SUPPORTED_AGENTS = Object.keys(REGISTRY) as SupportedAgent[];

export function isSupportedAgent(agent: string): agent is SupportedAgent {
  return Object.prototype.hasOwnProperty.call(REGISTRY, agent);
}

export function loadAgentPrompt(agent: SupportedAgent): string {
  return readFileSync(REGISTRY[agent].promptPath, "utf-8");
}

export function loadAgentTools(agent: SupportedAgent, db: Database.Database): ToolDef[] {
  return REGISTRY[agent].tools(db);
}
