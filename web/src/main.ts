import { camera } from "./world/engine/camera.js";
import { attachInput } from "./world/engine/input.js";
import { startLoop } from "./world/engine/loop.js";
import { shapeRenderer } from "./world/render/ShapeRenderer.js";
import { buildTilemapCanvas } from "./world/world/tilemap.js";
import { updateBehavior } from "./world/world/behavior.js";
import { AgentStore } from "./world/state/agentStore.js";
import { DialogBox } from "./ui/DialogBox.js";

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
});

startLoop(
  (dtMs, nowMs) => {
    for (const actor of store.actors) updateBehavior(actor, dtMs, nowMs);
  },
  (nowMs) => {
    ctx.drawImage(tilemapCanvas, 0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.scale(camera.scale, camera.scale);
    for (const actor of store.actors) shapeRenderer.drawActor(ctx, actor, nowMs);
    ctx.restore();
  },
);
