import Anthropic from "@anthropic-ai/sdk";
import { Envelope, type AgentName, type Envelope as EnvelopeType } from "@agent-world/shared";

export interface ToolDef {
  name: string;
  description: string;
  input_schema: Anthropic.Tool.InputSchema;
  handler: (input: Record<string, unknown>) => Promise<unknown>;
}

export interface AgentUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
}

export interface AgentRunResult {
  envelope: EnvelopeType;
  usage: AgentUsage;
}

const EMIT_ENVELOPE_TOOL = "emit_envelope";
const MAX_TOOL_ROUNDS = 6;

const FACT_SCHEMA = {
  type: "object" as const,
  properties: {
    label: { type: "string" },
    value: {},
    unit: { type: "string" },
    source: { type: "string" },
    fetched_at: { type: "string", description: "ISO8601" },
    confidence: { type: "string", enum: ["measured", "reported", "estimated"] },
  },
  required: ["label", "value", "source", "fetched_at", "confidence"],
};

function emitEnvelopeTool(): Anthropic.Tool {
  return {
    name: EMIT_ENVELOPE_TOOL,
    description:
      "ส่งคำตอบสุดท้ายกลับเป็น envelope ตามสคีมาที่กำหนด ต้องเรียก tool นี้เป็นขั้นตอนสุดท้ายเสมอ ห้ามตอบเป็นข้อความธรรมดา",
    input_schema: {
      type: "object",
      properties: {
        status: {
          type: "string",
          enum: ["ok", "partial", "failed", "needs_input", "unresolved"],
        },
        message: { type: "string", description: "ข้อความที่ผู้ใช้จะได้อ่าน" },
        facts: { type: "array", items: FACT_SCHEMA },
        flags: {
          type: "array",
          items: {
            type: "string",
            enum: [
              "stale_data",
              "unverified_number",
              "hallucinated_tool",
              "out_of_scope",
              "safety_escalation",
              "budget_warning",
              "needs_human",
            ],
          },
        },
        memory_writes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              table: { type: "string" },
              op: { type: "string", enum: ["insert", "update"] },
              payload: { type: "object" },
            },
            required: ["table", "op", "payload"],
          },
        },
        digest_update: { type: "string", description: "สรุปย่อ ไม่เกิน 400 ตัวอักษร" },
        next_action: {
          type: "object",
          properties: {
            kind: { type: "string", enum: ["none", "ask_user", "handoff", "retry"] },
            target: { type: "string" },
            question: { type: "string" },
          },
          required: ["kind"],
        },
      },
      required: ["status", "message"],
    },
  };
}

export interface RunAgentOptions {
  client: Anthropic;
  agent: AgentName;
  model: string;
  systemPrompt: string;
  tools: ToolDef[];
  userMessage: string;
  traceId: string;
}

export async function runAgent(opts: RunAgentOptions): Promise<AgentRunResult> {
  const domainToolByName = new Map(opts.tools.map((t) => [t.name, t]));
  const anthropicTools: Anthropic.Tool[] = [
    ...opts.tools.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.input_schema,
    })),
    emitEnvelopeTool(),
  ];

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: opts.userMessage }];
  const usage: AgentUsage = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0 };
  const toolsUsed: EnvelopeType["tools_used"] = [];
  const fullSystemPrompt = `${opts.systemPrompt}\n\n## รูปแบบคำตอบบังคับ (ระบบ)\nคุณต้องเรียก tool ชื่อ ${EMIT_ENVELOPE_TOOL} เป็นขั้นตอนสุดท้ายเสมอเพื่อส่งคำตอบ ห้ามตอบเป็นข้อความธรรมดาเฉยๆ`;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await opts.client.messages.create({
      model: opts.model,
      max_tokens: 1536,
      system: [{ type: "text", text: fullSystemPrompt, cache_control: { type: "ephemeral" } }],
      tools: anthropicTools,
      messages,
    });

    usage.input_tokens += response.usage.input_tokens;
    usage.output_tokens += response.usage.output_tokens;
    usage.cache_read_tokens += response.usage.cache_read_input_tokens ?? 0;

    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === "tool_use",
    );
    const emitBlock = toolUseBlocks.find((b) => b.name === EMIT_ENVELOPE_TOOL);

    if (emitBlock) {
      const input = emitBlock.input as Record<string, unknown>;
      const envelope = Envelope.parse({
        schema_version: "1.0",
        trace_id: opts.traceId,
        agent: opts.agent,
        tools_used: toolsUsed,
        usage: { input: usage.input_tokens, output: usage.output_tokens, model: opts.model },
        ...input,
      });
      return { envelope, usage };
    }

    if (toolUseBlocks.length === 0) {
      throw new Error(
        `Agent "${opts.agent}" ตอบโดยไม่เรียก ${EMIT_ENVELOPE_TOOL} — ไม่ผ่านสัญญา envelope`,
      );
    }

    messages.push({ role: "assistant", content: response.content });

    const toolResults: Anthropic.ToolResultBlockParam[] = [];
    for (const block of toolUseBlocks) {
      const def = domainToolByName.get(block.name);
      const start = Date.now();
      let ok = true;
      let result: unknown;
      try {
        if (!def) throw new Error(`ไม่รู้จัก tool ชื่อ "${block.name}"`);
        result = await def.handler(block.input as Record<string, unknown>);
      } catch (err) {
        ok = false;
        result = { error: err instanceof Error ? err.message : String(err) };
      }
      const ms = Date.now() - start;
      toolsUsed.push({
        name: block.name,
        args_hash: hashArgs(block.input),
        ok,
        ms,
      });
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
        is_error: !ok,
      });
    }
    messages.push({ role: "user", content: toolResults });
  }

  throw new Error(
    `Agent "${opts.agent}" ไม่ส่ง envelope ภายใน ${MAX_TOOL_ROUNDS} รอบของการเรียก tool`,
  );
}

function hashArgs(input: unknown): string {
  const json = JSON.stringify(input ?? {});
  let hash = 0;
  for (let i = 0; i < json.length; i++) {
    hash = (hash * 31 + json.charCodeAt(i)) | 0;
  }
  return hash.toString(16);
}
