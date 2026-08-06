import { createActor, type Actor, type AgentId, type AnimState } from "../world/actor.js";
import { ZONES } from "../world/tilemap.js";

const LABELS: Record<AgentId, string> = {
  jarvis: "JARVIS",
  ledger: "LEDGER",
  vita: "VITA",
  muse: "MUSE",
  forge: "FORGE",
  sentinel: "SENTINEL",
};

// สีประจำตัวตาม docs/04 §3
const COLORS: Record<AgentId, string> = {
  jarvis: "#1e3a8a",
  ledger: "#14532d",
  vita: "#ea580c",
  muse: "#7e22ce",
  forge: "#9a3412",
  sentinel: "#71717a",
};

export class AgentStore {
  readonly actors: Actor[];
  selected: AgentId | undefined;

  constructor() {
    this.actors = (Object.keys(LABELS) as AgentId[]).map((agent) =>
      createActor(agent, LABELS[agent], COLORS[agent], ZONES[agent]),
    );
  }

  get(agent: AgentId): Actor | undefined {
    return this.actors.find((a) => a.agent === agent);
  }

  select(agent: AgentId): void {
    if (this.selected) {
      const prev = this.get(this.selected);
      if (prev && prev.animState === "selected") prev.animState = "idle";
    }
    this.selected = agent;
    const actor = this.get(agent);
    if (actor) actor.animState = "selected";
  }

  clearSelection(): void {
    if (!this.selected) return;
    const actor = this.get(this.selected);
    if (actor && actor.animState === "selected") actor.animState = "idle";
    this.selected = undefined;
  }

  setState(agent: AgentId, state: AnimState): void {
    const actor = this.get(agent);
    if (actor) actor.animState = state;
  }

  /** กลับไป idle เมื่อ SSE ส่ง done/error — ยกเว้นตัวที่ถูกเลือกอยู่ให้กลับไปสถานะ selected แทน */
  resetToRest(agent: AgentId): void {
    const actor = this.get(agent);
    if (!actor) return;
    actor.animState = this.selected === agent ? "selected" : "idle";
  }
}
