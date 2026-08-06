import type { Actor } from "../world/actor.js";

// interface ตั้งแต่วันแรกตาม docs/04 §3 — สลับไป SpriteRenderer ทีหลังได้โดยเปลี่ยนบรรทัดเดียว
export interface Renderer {
  drawActor(ctx: CanvasRenderingContext2D, actor: Actor, nowMs: number): void;
}
