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

// ความยาวข้อความต่อหน้าก่อนแบ่งหน้าแบบเกม RPG ตาม docs/04 §6 ข้อ 3
const PAGE_CHAR_LIMIT = 220;
const REDUCED_MOTION = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Dialog box เป็น DOM (ไม่ใช่ canvas) ตามคำตัดสินใน docs/04 §7 — ฟอนต์ไทยอ่านง่าย
export class DialogBox {
  private root: HTMLElement;
  private header: HTMLElement;
  private messageEl: HTMLElement;
  private pageIndicator: HTMLElement;
  private input: HTMLInputElement;
  private sendBtn: HTMLButtonElement;
  private plainTextBtn: HTMLButtonElement;
  private hud: HTMLElement;

  private agent: AgentId | undefined;
  private pendingText = "";
  private pageStartIndex = 0;
  private revealedChars = 0;
  private revealTimer: number | undefined;
  private sending = false;
  private plainTextMode = REDUCED_MOTION;

  constructor(
    private store: AgentStore,
    mount: HTMLElement,
  ) {
    mount.classList.add("dialog-root-inner");
    mount.innerHTML = `
      <div class="dialog-box">
        <div class="dialog-header">
          <span class="dialog-name"></span>
          <span class="dialog-flags"></span>
          <button type="button" class="plain-text-toggle" title="สลับโหมดข้อความล้วน">Aa</button>
        </div>
        <div class="dialog-message"></div>
        <div class="dialog-page-indicator">▼</div>
      </div>
      <div class="dialog-input-row">
        <input type="text" placeholder="พิมพ์ข้อความ..." />
        <button type="button" class="send-btn">ส่ง</button>
      </div>
      <div class="status-hud">
        <span class="hud-budget">💰 $0.00 / $1.00</span>
        <span class="hud-status">● ระบบปกติ</span>
      </div>
    `;
    this.root = mount;
    this.header = mount.querySelector(".dialog-name") as HTMLElement;
    this.messageEl = mount.querySelector(".dialog-message") as HTMLElement;
    this.pageIndicator = mount.querySelector(".dialog-page-indicator") as HTMLElement;
    this.input = mount.querySelector("input") as HTMLInputElement;
    this.sendBtn = mount.querySelector(".send-btn") as HTMLButtonElement;
    this.plainTextBtn = mount.querySelector(".plain-text-toggle") as HTMLButtonElement;
    this.hud = mount.querySelector(".status-hud") as HTMLElement;

    this.messageEl.addEventListener("click", () => this.advancePage());
    this.sendBtn.addEventListener("click", () => this.submit());
    this.input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") this.submit();
    });
    this.plainTextBtn.addEventListener("click", () => {
      this.plainTextMode = !this.plainTextMode;
      this.plainTextBtn.classList.toggle("active", this.plainTextMode);
      this.renderVisibleText();
    });
    this.plainTextBtn.classList.toggle("active", this.plainTextMode);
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

  /** คลิกในกล่องข้อความ หรือกด Space — docs/04 §6 ข้อ 4: ต้องข้ามแอนิเมชันได้เสมอ */
  advancePage(): void {
    const pageEnd = Math.min(this.pageStartIndex + PAGE_CHAR_LIMIT, this.pendingText.length);
    if (this.revealedChars < pageEnd) {
      // ยังพิมพ์ไม่จบหน้านี้ — คลิกครั้งแรกคือ "ข้ามแอนิเมชัน" ให้เต็มหน้า
      this.revealedChars = pageEnd;
      this.renderVisibleText();
      return;
    }
    if (pageEnd < this.pendingText.length) {
      // จบหน้านี้แล้วและมีต่อ — ไปหน้าถัดไป
      this.pageStartIndex = pageEnd;
      this.renderVisibleText();
      this.revealNextChunk();
    }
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
    this.resetMessageState();
    this.setFlags([]);

    const agentHint = this.agent;
    sendMessage(text, agentHint, (event) => this.handleEvent(event)).catch((err) => {
      this.sending = false;
      this.pendingText = `เชื่อมต่อเซิร์ฟเวอร์ไม่ได้: ${err instanceof Error ? err.message : String(err)}`;
      this.renderVisibleText();
    });
  }

  private resetMessageState(): void {
    if (this.revealTimer !== undefined) window.clearInterval(this.revealTimer);
    this.revealTimer = undefined;
    this.pendingText = "";
    this.pageStartIndex = 0;
    this.revealedChars = 0;
    this.messageEl.textContent = "";
    this.pageIndicator.classList.remove("visible");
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
        if (this.plainTextMode) this.renderVisibleText();
        else this.revealNextChunk();
        break;
      }
      case "flag": {
        const { kind } = event.data as { kind: string };
        this.setFlags([...this.currentFlags(), kind]);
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
        if (this.plainTextMode) this.renderVisibleText();
        if (this.agent) this.store.resetToRest(this.agent);
        break;
      }
      case "error": {
        const { message } = event.data as { message: string; recoverable: boolean };
        this.sending = false;
        this.resetMessageState();
        this.pendingText = message;
        if (this.plainTextMode) this.renderVisibleText();
        else this.revealNextChunk();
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
  // และหยุดที่ขอบหน้า (PAGE_CHAR_LIMIT) รอผู้ใช้กดไปต่อ แทนที่จะพรวดเดียวจนจบ
  private revealNextChunk(): void {
    if (this.revealTimer !== undefined) return;
    this.revealTimer = window.setInterval(() => {
      const pageEnd = Math.min(this.pageStartIndex + PAGE_CHAR_LIMIT, this.pendingText.length);
      if (this.revealedChars >= pageEnd) {
        window.clearInterval(this.revealTimer);
        this.revealTimer = undefined;
        this.updatePageIndicator();
        return;
      }
      this.revealedChars++;
      this.renderVisibleText();
    }, 16);
  }

  private renderVisibleText(): void {
    if (this.plainTextMode) {
      this.messageEl.textContent = this.pendingText;
      this.pageIndicator.classList.remove("visible");
      return;
    }
    this.messageEl.textContent = this.pendingText.slice(this.pageStartIndex, this.revealedChars);
    this.updatePageIndicator();
  }

  private updatePageIndicator(): void {
    const pageEnd = Math.min(this.pageStartIndex + PAGE_CHAR_LIMIT, this.pendingText.length);
    const pageDone = this.revealedChars >= pageEnd;
    const hasMore = pageEnd < this.pendingText.length;
    this.pageIndicator.classList.toggle("visible", pageDone && hasMore);
  }
}
