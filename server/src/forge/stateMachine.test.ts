import { describe, expect, it } from "vitest";
import { Envelope, type Envelope as EnvelopeType } from "@agent-world/shared";
import { runForgeSentinelLoop } from "./stateMachine.js";

function envelope(agent: "forge" | "sentinel", status: EnvelopeType["status"], message: string): EnvelopeType {
  return Envelope.parse({
    schema_version: "1.0",
    trace_id: "t1",
    agent,
    status,
    message,
    usage: { input: 10, output: 10, model: "claude-sonnet-5" },
  });
}

describe("runForgeSentinelLoop", () => {
  it("จบที่ done ทันทีที่ Sentinel ตอบ ok (PASS)", async () => {
    const outcome = await runForgeSentinelLoop({
      forgeModel: "sonnet",
      forgeEscalatedModel: "opus",
      runForge: async (round) => envelope("forge", "ok", `แผนรอบ ${round}`),
      runSentinel: async () => envelope("sentinel", "ok", "PASS ผ่านครบ"),
    });
    expect(outcome.status).toBe("done");
    expect(outcome.rounds).toBe(1);
  });

  it("หยุดที่ unresolved พอดีรอบ 5 เมื่อ Sentinel ตีกลับด้วยเหตุผลต่างกันทุกรอบ", async () => {
    let n = 0;
    const outcome = await runForgeSentinelLoop({
      forgeModel: "sonnet",
      forgeEscalatedModel: "opus",
      runForge: async (round) => envelope("forge", "ok", `แผนรอบ ${round}`),
      runSentinel: async () => {
        n++;
        return envelope("sentinel", "failed", `FAIL เหตุผลรอบที่ ${n} ต่างกันทุกครั้ง`);
      },
    });
    expect(outcome.status).toBe("unresolved");
    expect(outcome.rounds).toBe(5);
    expect(outcome.history).toHaveLength(5);
  });

  it("หยุดเร็วด้วย needs_clarification ถ้า Sentinel ตีกลับเหตุผลเดิม 2 รอบติด", async () => {
    const outcome = await runForgeSentinelLoop({
      forgeModel: "sonnet",
      forgeEscalatedModel: "opus",
      runForge: async (round) => envelope("forge", "ok", `แผนรอบ ${round}`),
      runSentinel: async () => envelope("sentinel", "failed", "FAIL: hardcoded secret ที่บรรทัด 12 เสมอ"),
    });
    expect(outcome.status).toBe("needs_clarification");
    expect(outcome.rounds).toBe(2);
  });

  it("จบทันทีถ้า Sentinel เองส่งสถานะ unresolved (เช่นตัดสินใจยอมแพ้เอง)", async () => {
    const outcome = await runForgeSentinelLoop({
      forgeModel: "sonnet",
      forgeEscalatedModel: "opus",
      runForge: async (round) => envelope("forge", "ok", `แผนรอบ ${round}`),
      runSentinel: async () => envelope("sentinel", "unresolved", "UNRESOLVED ยอมแพ้ตั้งแต่รอบ 2"),
    });
    expect(outcome.status).toBe("unresolved");
    expect(outcome.rounds).toBe(1);
  });

  it("ยกระดับโมเดล Forge เป็น opus ตั้งแต่รอบ 3 ตาม docs/03 §4", async () => {
    const modelsUsed: string[] = [];
    await runForgeSentinelLoop({
      forgeModel: "sonnet",
      forgeEscalatedModel: "opus",
      runForge: async (round, model) => {
        modelsUsed.push(model);
        return envelope("forge", "ok", `แผนรอบ ${round}`);
      },
      runSentinel: async (round) => envelope("sentinel", "failed", `FAIL: ยังไม่ผ่านรอบที่ ${round} เหตุผลต่างกันทุกครั้ง`),
    });
    expect(modelsUsed).toEqual(["sonnet", "sonnet", "opus", "opus", "opus"]);
  });
});
