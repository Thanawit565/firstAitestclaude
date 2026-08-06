/**
 * State machine ของลูป Forge ↔ Sentinel ตาม docs/03 §4 (PLAN→BUILD→REVIEW→DONE/UNRESOLVED)
 * ตั้งใจไม่ import SDK ของ LLM ที่นี่ — รับ runForge/runSentinel เป็น callback แทน
 * เพื่อให้เทสได้ล้วนๆ ด้วยของปลอม ไม่ต้องยิง API จริง (เหมือน validator.ts)
 */
import type { Envelope as EnvelopeType } from "@agent-world/shared";

export interface RoundResult {
  round: number;
  model: string;
  forge: EnvelopeType;
  sentinel: EnvelopeType;
}

export type LoopOutcome =
  | { status: "done"; rounds: number; history: RoundResult[] }
  | { status: "unresolved"; rounds: number; history: RoundResult[]; reason: string }
  | { status: "needs_clarification"; rounds: number; history: RoundResult[]; reason: string };

export interface RunLoopOptions {
  /** เพดานรอบตาม docs/03 §4 — ค่าเริ่มต้น 5 */
  maxRounds?: number;
  /** รอบที่เริ่มยกระดับโมเดล Forge — ค่าเริ่มต้น 3 (docs/03 §4) */
  escalateAtRound?: number;
  forgeModel: string;
  forgeEscalatedModel: string;
  runForge: (round: number, model: string, sentinelFeedback: string | undefined) => Promise<EnvelopeType>;
  runSentinel: (round: number, forgeEnvelope: EnvelopeType) => Promise<EnvelopeType>;
}

const DEFAULT_MAX_ROUNDS = 5;
const DEFAULT_ESCALATE_AT_ROUND = 3;

export async function runForgeSentinelLoop(opts: RunLoopOptions): Promise<LoopOutcome> {
  const maxRounds = opts.maxRounds ?? DEFAULT_MAX_ROUNDS;
  const escalateAtRound = opts.escalateAtRound ?? DEFAULT_ESCALATE_AT_ROUND;
  const history: RoundResult[] = [];

  let feedback: string | undefined;
  let previousBlockerSignature: string | undefined;
  let repeatedBlockerStreak = 0;

  for (let round = 1; round <= maxRounds; round++) {
    const model = round >= escalateAtRound ? opts.forgeEscalatedModel : opts.forgeModel;
    const forgeEnvelope = await opts.runForge(round, model, feedback);
    const sentinelEnvelope = await opts.runSentinel(round, forgeEnvelope);
    history.push({ round, model, forge: forgeEnvelope, sentinel: sentinelEnvelope });

    if (sentinelEnvelope.status === "ok") {
      return { status: "done", rounds: round, history };
    }

    if (sentinelEnvelope.status === "unresolved") {
      return { status: "unresolved", rounds: round, history, reason: sentinelEnvelope.message };
    }

    // FAIL (หรือสถานะอื่นที่ไม่ใช่ ok/unresolved) — เช็คเหตุผลซ้ำเดิม 2 รอบติดตาม docs/03 §4
    // ฮิวริสติก v1: เทียบข้อความ Sentinel แบบ normalize ตรงๆ ยังไม่ใช่การเทียบความหมาย
    const signature = normalizeBlockerSignature(sentinelEnvelope.message);
    repeatedBlockerStreak = signature === previousBlockerSignature ? repeatedBlockerStreak + 1 : 1;
    previousBlockerSignature = signature;

    if (repeatedBlockerStreak >= 2) {
      return {
        status: "needs_clarification",
        rounds: round,
        history,
        reason: `Sentinel ตีกลับด้วยเหตุผลเดิม 2 รอบติด — คำสั่งอาจกำกวม: ${sentinelEnvelope.message}`,
      };
    }

    if (round === maxRounds) {
      return {
        status: "unresolved",
        rounds: round,
        history,
        reason: `ครบ ${maxRounds} รอบแล้วยังไม่ผ่าน — หยุดตามเพดาน ไม่ต่อรองหรือขอเพิ่มรอบอัตโนมัติ`,
      };
    }

    feedback = sentinelEnvelope.message;
  }

  return { status: "unresolved", rounds: maxRounds, history, reason: "ครบเพดานรอบ" };
}

function normalizeBlockerSignature(message: string): string {
  return message.trim().toLowerCase().replace(/\s+/g, " ");
}
