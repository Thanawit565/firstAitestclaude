import { createSdkMcpServer, query, tool, type SdkMcpToolDefinition } from "@anthropic-ai/claude-agent-sdk";
import { z } from "zod";
import { Envelope, type AgentName, type Envelope as EnvelopeType } from "@agent-world/shared";

export interface ToolDef {
  name: string;
  description: string;
  /** Agent SDK บังคับให้ tool schema ของ TypeScript เป็น Zod field map เท่านั้น (ไม่รับ JSON Schema ดิบ) */
  inputSchema: Record<string, z.ZodTypeAny>;
  handler: (input: Record<string, unknown>) => Promise<unknown>;
}

export interface AgentUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  /** ประมาณการจาก Agent SDK เอง (total_cost_usd) — เป็นค่าประมาณฝั่ง client ไม่ใช่ตัวเลขบิลจริง */
  cost_usd: number;
}

export interface AgentRunResult {
  envelope: EnvelopeType;
  usage: AgentUsage;
}

export interface RunAgentOptions {
  agent: AgentName;
  model: string;
  systemPrompt: string;
  tools: ToolDef[];
  userMessage: string;
  traceId: string;
}

const MCP_SERVER_KEY = "tools";
const MAX_TURNS = 8;

// ตัดฟิลด์ที่โค้ดเป็นคนเติมเอง ไม่ให้โมเดลต้องกรอก (และกันโมเดลมั่วค่าที่ควรมาจากระบบเท่านั้น)
const AGENT_OUTPUT_SCHEMA = Envelope.omit({
  schema_version: true,
  trace_id: true,
  agent: true,
  usage: true,
  tools_used: true,
});
const OUTPUT_JSON_SCHEMA = z.toJSONSchema(AGENT_OUTPUT_SCHEMA, { target: "draft-7" });

export async function runAgent(opts: RunAgentOptions): Promise<AgentRunResult> {
  const toolsUsed: EnvelopeType["tools_used"] = [];

  const mcpTools: SdkMcpToolDefinition<Record<string, z.ZodTypeAny>>[] = opts.tools.map((t) =>
    tool(t.name, t.description, t.inputSchema, async (args) => {
      const start = Date.now();
      let ok = true;
      let result: unknown;
      try {
        result = await t.handler(args as Record<string, unknown>);
      } catch (err) {
        ok = false;
        result = { error: err instanceof Error ? err.message : String(err) };
      }
      toolsUsed.push({ name: t.name, args_hash: hashArgs(args), ok, ms: Date.now() - start });
      return {
        content: [{ type: "text" as const, text: JSON.stringify(result) }],
        structuredContent: result as Record<string, unknown>,
        isError: !ok,
      };
    }),
  );

  const server = createSdkMcpServer({
    name: `${opts.agent}-tools`,
    version: "1.0.0",
    tools: mcpTools,
  });

  let usage: AgentUsage = { input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cost_usd: 0 };
  let structuredOutput: unknown;
  let resultSubtype: string | undefined;

  for await (const message of query({
    prompt: opts.userMessage,
    options: {
      model: opts.model,
      systemPrompt: opts.systemPrompt,
      tools: [], // ปิด built-in tools ทั้งหมด (Read/Bash/WebSearch/ฯลฯ) — ใช้ได้แค่ domain tool ที่กำหนดเองเท่านั้น
      mcpServers: { [MCP_SERVER_KEY]: server },
      allowedTools: mcpTools.map((t) => `mcp__${MCP_SERVER_KEY}__${t.name}`),
      outputFormat: { type: "json_schema", schema: OUTPUT_JSON_SCHEMA },
      maxTurns: MAX_TURNS,
    },
  })) {
    if (message.type === "result") {
      resultSubtype = message.subtype;
      usage = {
        input_tokens: message.usage?.input_tokens ?? 0,
        output_tokens: message.usage?.output_tokens ?? 0,
        cache_read_tokens: message.usage?.cache_read_input_tokens ?? 0,
        cost_usd: message.total_cost_usd ?? 0,
      };
      if (message.subtype === "success" && "structured_output" in message) {
        structuredOutput = message.structured_output;
      }
    }
  }

  if (!structuredOutput) {
    throw new Error(
      `Agent "${opts.agent}" ไม่ได้ผลลัพธ์แบบ structured output ที่ตรงสคีมา (result subtype: ${resultSubtype ?? "ไม่มี result message เลย"})`,
    );
  }

  const envelope = Envelope.parse({
    schema_version: "1.0",
    trace_id: opts.traceId,
    agent: opts.agent,
    tools_used: toolsUsed,
    usage: { input: usage.input_tokens, output: usage.output_tokens, model: opts.model },
    ...(structuredOutput as Record<string, unknown>),
  });

  return { envelope, usage };
}

function hashArgs(input: unknown): string {
  const json = JSON.stringify(input ?? {});
  let hash = 0;
  for (let i = 0; i < json.length; i++) {
    hash = (hash * 31 + json.charCodeAt(i)) | 0;
  }
  return hash.toString(16);
}
