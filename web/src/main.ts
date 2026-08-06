import { camera } from "./world/engine/camera.js";
import { attachInput } from "./world/engine/input.js";
import { startLoop } from "./world/engine/loop.js";
import { shapeRenderer } from "./world/render/ShapeRenderer.js";
import { buildTilemapCanvas } from "./world/world/tilemap.js";
import { updateBehavior } from "./world/world/behavior.js";
import { AgentStore } from "./world/state/agentStore.js";
import { DialogBox } from "./ui/DialogBox.js";

const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const canvas = document.getElementById("world-canvas") as HTMLCanvasElement;
canvas.width = camera.canvasWidth();
canvas.height = camera.canvasHeight();
const ctx = canvas.getContext("2d");
if (!ctx) throw new Error("ไม่สามารถสร้าง 2d context ได้");
ctx.imageSmoothingEnabled = false;

const tilemapCanvas = buildTilemapCanvas();
const store = new AgentStore();

const dialogRoot = document.getElementById("dialog-root") as HTMLElement;
const dialogBox = new DialogBox(store, dialogRoot);

attachInput(canvas, store.actors, {
  onSelectActor: (agent) => dialogBox.open(agent),
  onEscape: () => dialogBox.close(),
  onFocusInput: () => dialogBox.focusInput(),
  onAdvancePage: () => dialogBox.advancePage(),
});

// แถวไอคอน 6 ปุ่มเลือก agent — จำเป็นบนมือถือที่แตะสไปรท์ 16px แม่นยำไม่พอ (docs/04 §8)
const picker = document.getElementById("agent-picker") as HTMLElement;
for (const actor of store.actors) {
  const btn = document.createElement("button");
  btn.textContent = actor.label.slice(0, 2);
  btn.style.background = actor.colorHex;
  btn.title = actor.label;
  btn.addEventListener("click", () => dialogBox.open(actor.agent));
  picker.appendChild(btn);
}

startLoop(
  (dtMs, nowMs) => {
    // prefers-reduced-motion → ปิดการเดินสุ่ม (docs/04 §8) ตัวละครยืนนิ่งจนกว่าจะมีสถานะจริงมาอัปเดต
    if (!REDUCED_MOTION) {
      for (const actor of store.actors) updateBehavior(actor, dtMs, nowMs);
    }
  },
  (nowMs) => {
    ctx.drawImage(tilemapCanvas, 0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(camera.scale, camera.scale);
    for (const actor of store.actors) shapeRenderer.drawActor(ctx, actor, nowMs);
    ctx.restore();
  },
);
