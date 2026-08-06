import { TILE_SIZE } from "../constants.js";

export type AgentId = "jarvis" | "ledger" | "vita" | "muse" | "forge" | "sentinel";
export type Facing = "up" | "down" | "left" | "right";

// ตาม docs/04 §5 — สถานะแต่ละอันมาจาก event จริงของระบบ ไม่ใช่การสุ่มเพื่อความน่ารัก
export type AnimState =
  | "idle"
  | "selected"
  | "thinking"
  | "working_tool"
  | "reporting"
  | "blocked"
  | "stuck"
  | "degraded"
  | "budget_out";

export interface ZoneRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Actor {
  agent: AgentId;
  label: string;
  colorHex: string;
  zone: ZoneRect;
  /** ตำแหน่งจริงหน่วยพิกเซล (world space, ก่อนคูณ SCALE) — float เพื่อ interp ระหว่าง tile */
  x: number;
  y: number;
  /** tile ปลายทางที่กำลังเดินไป (undefined = ยืนนิ่ง) */
  targetX?: number;
  targetY?: number;
  facing: Facing;
  animState: AnimState;
  animFrame: number;
  animClockMs: number;
  nextDecisionAtMs: number;
}

export function createActor(agent: AgentId, label: string, colorHex: string, zone: ZoneRect): Actor {
  const startX = ((zone.x0 + zone.x1) / 2) | 0;
  const startY = ((zone.y0 + zone.y1) / 2) | 0;
  return {
    agent,
    label,
    colorHex,
    zone,
    x: startX * TILE_SIZE,
    y: startY * TILE_SIZE,
    facing: "down",
    animState: "idle",
    animFrame: 0,
    animClockMs: 0,
    nextDecisionAtMs: 0,
  };
}
