import { CHAR_HEIGHT, CHAR_WIDTH } from "../constants.js";
import { camera } from "./camera.js";
import type { Actor, AgentId } from "../world/actor.js";

const SHORTCUT_ORDER: AgentId[] = ["jarvis", "ledger", "vita", "muse", "forge", "sentinel"];

export interface InputHandlers {
  onSelectActor: (agent: AgentId) => void;
  onEscape: () => void;
  onFocusInput: () => void;
  onAdvancePage: () => void;
}

function hitTest(actors: Actor[], worldX: number, worldY: number): Actor | undefined {
  return actors.find(
    (a) => worldX >= a.x && worldX <= a.x + CHAR_WIDTH && worldY >= a.y && worldY <= a.y + CHAR_HEIGHT,
  );
}

export function attachInput(canvas: HTMLCanvasElement, actors: Actor[], handlers: InputHandlers): void {
  canvas.addEventListener("click", (ev) => {
    const rect = canvas.getBoundingClientRect();
    const screenX = ((ev.clientX - rect.left) / rect.width) * canvas.width;
    const screenY = ((ev.clientY - rect.top) / rect.height) * canvas.height;
    const world = camera.screenToWorld(screenX, screenY);
    const hit = hitTest(actors, world.x, world.y);
    if (hit) handlers.onSelectActor(hit.agent);
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      handlers.onEscape();
      return;
    }

    // กำลังพิมพ์อยู่ในช่องข้อความ — ห้าม hotkey อื่นแย่งคีย์ (บั๊กเดิม: เลข 1-6 ในข้อความไปสลับตัวละคร)
    const isTyping = ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement;
    if (isTyping) return;

    if (ev.key === "/") {
      ev.preventDefault();
      handlers.onFocusInput();
      return;
    }
    if (ev.key === " ") {
      ev.preventDefault();
      handlers.onAdvancePage();
      return;
    }
    const index = Number(ev.key) - 1;
    if (Number.isInteger(index) && index >= 0 && index < SHORTCUT_ORDER.length) {
      const agent = SHORTCUT_ORDER[index];
      if (agent) handlers.onSelectActor(agent);
    }
  });
}
