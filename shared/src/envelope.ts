import { z } from "zod";

export const Fact = z.object({
  label: z.string(), // "AMD"
  value: z.union([z.string(), z.number()]),
  unit: z.string().optional(), // "USD"
  source: z.string(), // "twelvedata" | "user_input" | "db:workouts"
  fetched_at: z.string(), // ISO8601
  confidence: z.enum(["measured", "reported", "estimated"]),
});
export type Fact = z.infer<typeof Fact>;

export const AGENTS = ["jarvis", "ledger", "vita", "muse", "forge", "sentinel"] as const;
export type AgentName = (typeof AGENTS)[number];

export const Envelope = z.object({
  schema_version: z.literal("1.0"),
  trace_id: z.string(),
  agent: z.enum(AGENTS),
  status: z.enum(["ok", "partial", "failed", "needs_input", "unresolved"]),
  message: z.string(), // ข้อความที่ผู้ใช้จะได้อ่าน (บุคลิกของ agent อยู่ตรงนี้)
  facts: z.array(Fact).default([]), // ทุกตัวเลขที่อ้างใน message ต้องมีที่นี่
  tools_used: z
    .array(
      z.object({
        name: z.string(),
        args_hash: z.string(),
        ok: z.boolean(),
        ms: z.number(),
      }),
    )
    .default([]),
  flags: z
    .array(
      z.enum([
        "stale_data",
        "unverified_number",
        "hallucinated_tool",
        "out_of_scope",
        "safety_escalation",
        "budget_warning",
        "needs_human",
      ]),
    )
    .default([]),
  memory_writes: z
    .array(
      z.object({
        table: z.string(),
        op: z.enum(["insert", "update"]),
        payload: z.record(z.string(), z.any()),
      }),
    )
    .default([]),
  digest_update: z.string().max(400).optional(), // สรุปย่อที่ JARVIS จะเห็น
  next_action: z
    .object({
      kind: z.enum(["none", "ask_user", "handoff", "retry"]),
      target: z.string().optional(),
      question: z.string().optional(),
    })
    .default({ kind: "none" }),
  usage: z.object({ input: z.number(), output: z.number(), model: z.string() }),
});
export type Envelope = z.infer<typeof Envelope>;
