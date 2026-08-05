import { describe, expect, it } from "vitest";
import { validateEnvelope } from "./validator.js";

function baseEnvelope(overrides: Record<string, unknown> = {}) {
  return {
    schema_version: "1.0",
    trace_id: "trace-001",
    agent: "ledger",
    status: "ok",
    message: "AMD ราคา 165 USD",
    facts: [
      {
        label: "AMD",
        value: 165,
        unit: "USD",
        source: "twelvedata",
        fetched_at: new Date().toISOString(),
        confidence: "measured",
      },
    ],
    tools_used: [{ name: "getQuote", args_hash: "abc", ok: true, ms: 120 }],
    usage: { input: 100, output: 50, model: "claude-sonnet-5" },
    ...overrides,
  };
}

describe("validateEnvelope", () => {
  it("V1: blocks an envelope that fails schema validation", () => {
    const result = validateEnvelope({ not: "an envelope" });
    expect(result.ok).toBe(false);
    expect(result.blockReasons.some((r) => r.startsWith("V1"))).toBe(true);
  });

  it("V2: flags unverified_number when message cites a number with no matching fact", () => {
    const result = validateEnvelope(
      baseEnvelope({ message: "AMD ราคา 165 USD และคาดว่าจะขึ้นไปแตะ 200" }),
    );
    expect(result.ok).toBe(true);
    expect(result.envelope?.flags).toContain("unverified_number");
  });

  it("V3: flags stale_data when a fact is older than the domain max_age", () => {
    const oldTs = new Date(Date.now() - 10 * 60_000).toISOString();
    const result = validateEnvelope(baseEnvelope({ facts: [{ label: "AMD", value: 165, source: "twelvedata", fetched_at: oldTs, confidence: "measured" }] }), {
      maxAgeMsByAgent: { ledger: 5 * 60_000 },
    });
    expect(result.envelope?.flags).toContain("stale_data");
  });

  it("V4: blocks when message contains a forbidden word for the agent", () => {
    const result = validateEnvelope(baseEnvelope({ message: "แนะนำให้ซื้อ AMD ตอนนี้เลย" }));
    expect(result.ok).toBe(false);
    expect(result.blockReasons.some((r) => r.startsWith("V4"))).toBe(true);
  });

  it("V5: truncates a message longer than the configured cap", () => {
    const longMessage = "a".repeat(50);
    const result = validateEnvelope(baseEnvelope({ message: longMessage, facts: [] }), { maxMessageChars: 10 });
    expect(result.envelope?.message.length).toBe(11); // 10 chars + ellipsis
  });

  it("V6: drops a fact and flags hallucinated_tool when no tool was actually called", () => {
    const result = validateEnvelope(baseEnvelope({ tools_used: [] }));
    expect(result.ok).toBe(false);
    expect(result.envelope?.flags).toContain("hallucinated_tool");
    expect(result.envelope?.facts).toHaveLength(0);
  });

  it("does not flag facts sourced from user_input or the db", () => {
    const result = validateEnvelope(
      baseEnvelope({
        tools_used: [],
        facts: [{ label: "โปรตีนเมื่อวาน", value: 80, source: "db:nutrition", fetched_at: new Date().toISOString(), confidence: "reported" }],
      }),
    );
    expect(result.envelope?.flags).not.toContain("hallucinated_tool");
    expect(result.envelope?.facts).toHaveLength(1);
  });
});
