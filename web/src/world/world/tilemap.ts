import { MAP_HEIGHT_TILES, MAP_WIDTH_TILES, TILE_SIZE } from "../constants.js";
import type { AgentId, ZoneRect } from "./actor.js";

// ผังโลก v1 ตาม docs/04 §2 — แบ่ง 6 โซน + ลานกลาง (จำลองด้วยสี่เหลี่ยมสี ยังไม่มี Tiled asset จริง)
export const ZONES: Record<AgentId, ZoneRect> = {
  forge: { x0: 1, y0: 1, x1: 18, y1: 8 },
  sentinel: { x0: 1, y0: 1, x1: 18, y1: 8 },
  vita: { x0: 21, y0: 1, x1: 38, y1: 8 },
  jarvis: { x0: 15, y0: 9, x1: 24, y1: 14 },
  ledger: { x0: 1, y0: 15, x1: 18, y1: 22 },
  muse: { x0: 21, y0: 15, x1: 38, y1: 22 },
};

const ZONE_FILL: Record<AgentId, string> = {
  forge: "#3a2d22",
  sentinel: "#3a2d22",
  vita: "#22322a",
  jarvis: "#20242f",
  ledger: "#22301f",
  muse: "#2c2036",
};

const FLOOR_COLOR = "#141418";
const GRID_LINE = "#1c1c22";

/** วาด tilemap ลง offscreen canvas ครั้งเดียว ตามคำแนะนำ docs/04 §8 — ห้ามวาดทีละ tile ทุกเฟรม */
export function buildTilemapCanvas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = MAP_WIDTH_TILES * TILE_SIZE;
  canvas.height = MAP_HEIGHT_TILES * TILE_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("ไม่สามารถสร้าง 2d context สำหรับ tilemap ได้");

  ctx.fillStyle = FLOOR_COLOR;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const seen = new Set<string>();
  for (const [agent, zone] of Object.entries(ZONES) as [AgentId, ZoneRect][]) {
    const key = `${zone.x0},${zone.y0},${zone.x1},${zone.y1}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ctx.fillStyle = ZONE_FILL[agent];
    ctx.fillRect(
      zone.x0 * TILE_SIZE,
      zone.y0 * TILE_SIZE,
      (zone.x1 - zone.x0 + 1) * TILE_SIZE,
      (zone.y1 - zone.y0 + 1) * TILE_SIZE,
    );
  }

  ctx.strokeStyle = GRID_LINE;
  ctx.lineWidth = 1;
  for (let x = 0; x <= MAP_WIDTH_TILES; x++) {
    ctx.beginPath();
    ctx.moveTo(x * TILE_SIZE + 0.5, 0);
    ctx.lineTo(x * TILE_SIZE + 0.5, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= MAP_HEIGHT_TILES; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * TILE_SIZE + 0.5);
    ctx.lineTo(canvas.width, y * TILE_SIZE + 0.5);
    ctx.stroke();
  }

  return canvas;
}
