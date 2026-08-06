import { CHAR_HEIGHT, CHAR_WIDTH } from "../constants.js";
import type { Actor } from "../world/actor.js";
import type { Renderer } from "./Renderer.js";

// v1: วาดตัวละครจากรูปทรง 6 ส่วนตาม docs/04 §3 — ไม่ต้องมี asset จนกว่าจะสลับเป็น SpriteRenderer
const SKIN = "#e8b48c";
const HAIR = "#2a2a2a";
const BLOCKED_FLASH = "#e64545";
const STUCK_MARK = "#e64545";

export const shapeRenderer: Renderer = {
  drawActor(ctx, actor, nowMs) {
    const originX = Math.round(actor.x);
    const originY = Math.round(actor.y);

    ctx.save();
    ctx.translate(originX, originY);

    const flashing = actor.animState === "blocked" && Math.floor(nowMs / 250) % 2 === 0;
    const degraded = actor.animState === "degraded" || actor.animState === "budget_out";
    const seated = actor.animState === "stuck";

    ctx.globalAlpha = degraded ? 0.5 : 1;

    const bodyColor = flashing ? BLOCKED_FLASH : actor.colorHex;
    const legY = seated ? 15 : 18;

    // ขา (2 ขา 3x6)
    ctx.fillStyle = HAIR;
    ctx.fillRect(3, legY, 3, seated ? 3 : 6);
    ctx.fillRect(10, legY, 3, seated ? 3 : 6);

    // ลำตัว (10x9) — สีประจำตัว
    ctx.fillStyle = bodyColor;
    ctx.fillRect(3, 9, 10, 9);

    // แขน (2 แขน 3x7) — ขยับเล็กน้อยตามเฟรมเดิน
    const armSwing = actor.animFrame % 2 === 0 ? 0 : 1;
    ctx.fillStyle = SKIN;
    ctx.fillRect(0, 10 + armSwing, 3, 7);
    ctx.fillRect(13, 10 - armSwing, 3, 7);

    // หัว (10x8)
    ctx.fillStyle = SKIN;
    ctx.fillRect(3, 4, 10, 8);

    // ผม (10x4)
    ctx.fillStyle = HAIR;
    ctx.fillRect(3, 0, 10, 4);

    ctx.restore();

    drawStatusOverlay(ctx, actor, originX, originY, nowMs);
  },
};

function drawStatusOverlay(
  ctx: CanvasRenderingContext2D,
  actor: Actor,
  originX: number,
  originY: number,
  nowMs: number,
): void {
  const cx = originX + CHAR_WIDTH / 2;
  const topY = originY - 4;

  switch (actor.animState) {
    case "selected": {
      ctx.fillStyle = "#f5d547";
      ctx.beginPath();
      const bob = Math.sin(nowMs / 200) * 2;
      ctx.moveTo(cx, topY - 4 + bob);
      ctx.lineTo(cx - 3, topY - 8 + bob);
      ctx.lineTo(cx + 3, topY - 8 + bob);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "thinking": {
      const dots = Math.floor(nowMs / 400) % 3;
      ctx.fillStyle = "#e8e8e8";
      ctx.font = "8px monospace";
      ctx.textAlign = "center";
      ctx.fillText(".".repeat(dots + 1), cx, topY);
      break;
    }
    case "working_tool": {
      ctx.font = "10px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("🔧", cx, topY);
      break;
    }
    case "stuck": {
      ctx.fillStyle = STUCK_MARK;
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "center";
      ctx.fillText("!", cx, topY);
      break;
    }
    case "degraded": {
      ctx.fillStyle = "#9aa0a6";
      ctx.font = "8px monospace";
      ctx.textAlign = "center";
      ctx.fillText("zzz", cx, topY);
      break;
    }
    default:
      break;
  }

  ctx.textAlign = "left";
}
