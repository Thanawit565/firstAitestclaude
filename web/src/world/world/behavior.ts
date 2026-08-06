import { TILE_SIZE } from "../constants.js";
import type { Actor, Facing } from "./actor.js";

// อัลกอริทึมการเดินแบบมีชีวิตตาม docs/04 §5
const TILES_PER_SECOND = 1 / 0.6;
const MIN_DECISION_MS = 2000;
const MAX_DECISION_MS = 5000;
const STAND_STILL_CHANCE = 0.2;

export function updateBehavior(actor: Actor, dtMs: number, nowMs: number): void {
  if (actor.animState !== "idle") return;

  if (actor.targetX === undefined && nowMs >= actor.nextDecisionAtMs) {
    decideNextMove(actor, nowMs);
  }

  if (actor.targetX !== undefined && actor.targetY !== undefined) {
    stepToward(actor, actor.targetX, actor.targetY, dtMs);
  }
}

function decideNextMove(actor: Actor, nowMs: number): void {
  const delay = MIN_DECISION_MS + Math.random() * (MAX_DECISION_MS - MIN_DECISION_MS);
  actor.nextDecisionAtMs = nowMs + delay;

  if (Math.random() < STAND_STILL_CHANCE) {
    const facings: Facing[] = ["up", "down", "left", "right"];
    actor.facing = facings[Math.floor(Math.random() * facings.length)] ?? "down";
    return;
  }

  const { zone } = actor;
  const tileX = zone.x0 + Math.floor(Math.random() * (zone.x1 - zone.x0 + 1));
  const tileY = zone.y0 + Math.floor(Math.random() * (zone.y1 - zone.y0 + 1));
  actor.targetX = tileX * TILE_SIZE;
  actor.targetY = tileY * TILE_SIZE;
}

function stepToward(actor: Actor, targetX: number, targetY: number, dtMs: number): void {
  const speedPxPerMs = (TILES_PER_SECOND * TILE_SIZE) / 1000;
  const dx = targetX - actor.x;
  const dy = targetY - actor.y;
  const dist = Math.hypot(dx, dy);
  const step = speedPxPerMs * dtMs;

  if (dist <= step || dist === 0) {
    actor.x = targetX;
    actor.y = targetY;
    actor.targetX = undefined;
    actor.targetY = undefined;
    return;
  }

  // grid-locked: เดินแกนเดียวต่อครั้ง ไม่เดินทแยง
  if (Math.abs(dx) > Math.abs(dy)) {
    actor.x += Math.sign(dx) * step;
    actor.facing = dx > 0 ? "right" : "left";
  } else {
    actor.y += Math.sign(dy) * step;
    actor.facing = dy > 0 ? "down" : "up";
  }
}
