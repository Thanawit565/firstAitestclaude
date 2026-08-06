import { sendMessage, type ChatEvent } from "../net/chatClient.js";
import type { AgentId } from "../world/world/actor.js";
import { AgentStore } from "../world/state/agentStore.js";

const FLAG_COLOR: Record<string, "yellow" | "red" | "blue"> = {
  stale_data: "yellow",
  unverified_number: "yellow",
  budget_warning: "blue",
  safety_escalation: "red",
  hallucinated_tool: "red",
  needs_human: "red",
  out_of_scope: "yellow",
};

// Dialog box เป็น DOM (ไม่ใช่ canvas) ตามคำตัดสินใน docs/04 §7 — ฟอนต์ไทยอ่านง่าย
export class DialogBox {
  private root: HTMLElement;
  private box: HTMLElement;
  private header: HTMLElement;
  private messageEl: HTMLElement;
  private input: HTMLInputElement;
  private sendBtn: HTMLButtonElement;
  private hud: HTMLElement;

  private agent: AgentId | undefined;
  private pendingText = "";
  private revealedChars = 0;
  private revealTimer: number | undefined;
  private sending = false;

  constructor(
    private store: AgentStore,
    mount: HTMLElement,
  ) {
    mount.classList.add("dialog-root-inner");
    mount.innerHTML = `
      <div class="dialog-box">
        <div class="dialog-header"><span class="dialog-name"></span><span class="dialog-flags"></span></div>
        <div class="dialog-message"></div>
      </div>
      <div class="dialog-input-row">
        <input type="text" placeholder="พิมพ์ข้อความ..." />
        <button type="button">ส่ง</button>
      </div>
      <div class="status-hud">
        <span class="hud-budget">💰 $0.00 / $1.00</span>
        <span class="hud-status">● ระบบปกติ</span>
      </div>
    `;
    this.root = mount;
    this.box = mount.querySelector(".dialog-box") as HTMLElement;
    this.header = mount.querySelector(".dialog-name") as HTMLElement;
    this.messageEl = mount.querySelector(".dialog-message") as HTMLElement;
    this.input = mount.querySelector("input") as HTMLInputElement;
    this.sendBtn = mount.querySelector("button") as HTMLButtonElement;
    this.hud = mount.querySelector(".status-hud") as HTMLElement;

    this.messageEl.addEventListener("click", () => this.skipTypewriter());
    this.sendBtn.addEventListener("click", () => this.submit());
    this.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") this.submit();
    });
  }

  open(agent: AgentId): void {
    this.agent = agent;
    this.store.select(agent);
    this.header.textContent = this.store.get(agent)?.label ?? agent;
    document.getElementById("dialog-root")?.classList.add("open");
    this.input.focus();
  }

  close(): void {
    document.getElementById("dialog-root")?.classList.remove("open");
    this.store.clearSelection();
    this.agent = undefined;
  }

  focusInput(): void {
    document.getElementById("dialog-root")?.classList.add("open");
    this.input.focus();
  }

  private setFlags(flags: string[]): void {
    const container = this.root.querySelector(".dialog-flags") as HTMLElement;
    container.innerHTML = "";
    for (const flag of flags) {
      const badge = document.createElement("span");
      badge.className = `dialog-flag ${FLAG_COLOR[flag] ?? "yellow"}`;
      badge.textContent = flag;
      container.appendChild(badge);
    }
  }

  private submit(): void {
    const text = this.input.value.trim();
    if (!text || this.sending) return;
    this.input.value = "";
    this.sending = true;
    this.pendingText = "";
    this.revealedChars = 0;
    this.messageEl.textContent = "";
    this.setFlags([]);

    const agentHint = this.agent;
    sendMessage(text, agentHint, (event) => this.handleEvent(event)).catch((err) => {
      this.sending = false;
      this.messageEl.textContent = `เชื่อมต่อเซิร์ฟเวอร์ไม่ได้: ${err instanceof Error ? err.message : String(err)}`;
    });
  }

  private handleEvent(event: ChatEvent): void {
    switch (event.type) {
      case "route": {
        const { agents } = event.data as { agents: AgentId[] };
        const target = agents[0];
        if (target) this.open(target);
        break;
      }
      case "status": {
        const { agent, state } = event.data as { agent: AgentId; state: "thinking" };
        this.store.setState(agent, state);
        break;
      }
      case "tool": {
        const { agent } = event.data as { agent: AgentId; name: string };
        this.store.setState(agent, "working_tool");
        break;
      }
      case "delta": {
        const { text } = event.data as { text: string };
        this.pendingText += text;
        this.revealNextChunk();
        break;
      }
      case "flag": {
        const { kind } = event.data as { kind: string };
        this.setFlags([...(this.currentFlags() ?? []), kind]);
        if (kind === "safety_escalation" && this.agent) this.store.setState(this.agent, "blocked");
        break;
      }
      case "usage": {
        const { cost_usd, day_limit } = event.data as { cost_usd: number; day_total: number; day_limit: number };
        const budgetEl = this.hud.querySelector(".hud-budget") as HTMLElement;
        budgetEl.textContent = `💰 $${cost_usd.toFixed(4)} / $${day_limit.toFixed(2)}`;
        break;
      }
      case "done": {
        this.sending = false;
        if (this.agent) this.store.resetToRest(this.agent);
        break;
      }
      case "error": {
        const { message } = event.data as { message: string; recoverable: boolean };
        this.sending = false;
        this.pendingText = message;
        this.revealedChars = 0;
        this.messageEl.textContent = "";
        this.revealNextChunk();
        if (this.agent) this.store.setState(this.agent, "stuck");
        break;
      }
    }
  }

  private currentFlags(): string[] {
    const container = this.root.querySelector(".dialog-flags") as HTMLElement;
    return Array.from(container.children).map((el) => el.textContent ?? "");
  }

  // ข้อความมาเป็นก้อนจาก delta event อยู่แล้ว (server จำลอง typewriter) — เล่นทีละตัวอักษรต่ออีกชั้นให้ลื่นในจอ
  private revealNextChunk(): void {
    if (this.revealTimer !== undefined) return;
    this.revealTimer = window.setInterval(() => {
      if (this.revealedChars >= this.pendingText.length) {
        window.clearInterval(this.revealTimer);
        this.revealTimer = undefined;
        return;
      }
      this.revealedChars++;
      this.messageEl.textContent = this.pendingText.slice(0, this.revealedChars);
    }, 16);
  }

  private skipTypewriter(): void {
    this.revealedChars = this.pendingText.length;
    this.messageEl.textContent = this.pendingText;
  }
}
