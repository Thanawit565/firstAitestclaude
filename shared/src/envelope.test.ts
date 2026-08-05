import { describe, expect, it } from "vitest";
import { Envelope } from "./envelope.js";

function baseEnvelope() {
  return {
    schema_version: "1.0" as const,
    trace_id: "trace-001",
    agent: "ledger" as const,
    status: "ok" as const,
    message: "AMD ราคา 165.00 USD",
    facts: [
      {
        label: "AMD",
        value: 165.0,
        unit: "USD",
        source: "twelvedata",
        fetched_at: new Date().toISOString(),
        confidence: "measured" as const,
      },
    ],
    usage: { input: 100, output: 50, model: "claude-sonnet-5" },
  };
}

describe("Envelope schema", () => {
  it("accepts a valid envelope and fills defaults", () => {
    const parsed = Envelope.parse(baseEnvelope());
    expect(parsed.tools_used).toEqual([]);
    expect(parsed.flags).toEqual([]);
    expect(parsed.next_action).toEqual({ kind: "none" });
  });

  it("rejects a fact missing its source", () => {
    const bad = baseEnvelope();
    // @ts-expect-error intentionally missing required field for the test
    delete bad.facts[0].source;
    expect(() => Envelope.parse(bad)).toThrow();
  });

  it("rejects an invalid status enum value", () => {
    const bad = { ...baseEnvelope(), status: "success" };
    expect(() => Envelope.parse(bad)).toThrow();
  });

  it("rejects an unknown agent name", () => {
    const bad = { ...baseEnvelope(), agent: "coach" };
    expect(() => Envelope.parse(bad)).toThrow();
  });

  it("rejects a digest_update longer than 400 characters", () => {
    const bad = { ...baseEnvelope(), digest_update: "a".repeat(401) };
    expect(() => Envelope.parse(bad)).toThrow();
  });
});
