/**
 * V1-V6 ตาม docs/02 §1.2 — ตรวจ envelope ทั้งหมดด้วยโค้ดล้วน
 * ห้าม import SDK ของ LLM ในไฟล์นี้เด็ดขาด (กฎที่ 4 ใน CLAUDE.md)
 */
import { Envelope, type Envelope as EnvelopeType } from "@agent-world/shared";

export interface ValidationContext {
  /** อายุข้อมูลสูงสุดต่อ agent ก่อนติดธง stale_data (ms) — ไม่ระบุ = ไม่เช็ค */
  maxAgeMsByAgent?: Partial<Record<EnvelopeType["agent"], number>>;
  /** ความยาว message สูงสุด (ตัวอักษร) ก่อนถูกตัด — ค่าเริ่มต้น 4000 */
  maxMessageChars?: number;
}

export type ValidationResult =
  | { ok: true; envelope: EnvelopeType; blockReasons: [] }
  | { ok: false; envelope: EnvelopeType | undefined; blockReasons: string[] };

const FORBIDDEN_WORDS: Partial<Record<EnvelopeType["agent"], RegExp[]>> = {
  ledger: [/แนะนำให้ซื้อ/, /ควรขาย/, /การันตี/, /ชัวร์/, /ต้องขึ้นแน่/],
  vita: [/วินิจฉัย/, /เป็นโรค/, /รักษาด้วย/],
};

const NUMBER_PATTERN = /\d+(?:[.,]\d+)?/g;
const DEFAULT_MAX_MESSAGE_CHARS = 4000;

export function validateEnvelope(raw: unknown, ctx: ValidationContext = {}): ValidationResult {
  // V1 — schema ถูกต้องตาม Zod หรือไม่
  const parsed = Envelope.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      envelope: undefined,
      blockReasons: [`V1: envelope ไม่ตรงสคีมา — ${parsed.error.issues.map((i: { message: string }) => i.message).join("; ")}`],
    };
  }

  const envelope = parsed.data;
  const flags = new Set<EnvelopeType["flags"][number]>(envelope.flags);
  const blockReasons: string[] = [];

  // V4 — คำต้องห้ามตาม agent
  const forbidden = FORBIDDEN_WORDS[envelope.agent] ?? [];
  for (const pattern of forbidden) {
    if (pattern.test(envelope.message)) {
      blockReasons.push(`V4: message มีคำต้องห้าม (${pattern.source}) ของ agent "${envelope.agent}"`);
    }
  }

  // V6 — fact ที่อ้าง source ภายนอก (ไม่ใช่ user_input/db:*) ต้องมี tool call ที่สำเร็จอยู่จริงใน trace นี้
  const hasSuccessfulToolCall = envelope.tools_used.some((t: EnvelopeType["tools_used"][number]) => t.ok);
  const facts = envelope.facts.filter((fact: EnvelopeType["facts"][number]) => {
    const isDirectSource = fact.source === "user_input" || fact.source.startsWith("db:");
    if (!isDirectSource && !hasSuccessfulToolCall) {
      flags.add("hallucinated_tool");
      blockReasons.push(`V6: fact "${fact.label}" อ้าง source "${fact.source}" แต่ไม่มี tool call สำเร็จใน trace`);
      return false;
    }
    return true;
  });

  // V2 — ตัวเลขทุกตัวใน message ต้องมี fact ที่ค่า value ตรงกันรองรับ ไม่งั้นติดธง unverified_number
  // หมายเหตุ: v1 นี้แค่ติดธง ยังไม่ตัดข้อความออกจริง (การตัด substring แบบไทยเสี่ยงพังประโยค — เลื่อนไป Phase 5)
  const factValues: Set<string> = new Set(facts.map((f: EnvelopeType["facts"][number]): string => String(f.value)));
  const numbersInMessage: string[] = envelope.message.match(NUMBER_PATTERN) ?? [];
  const factValueList: string[] = [...factValues];
  const hasUnverifiedNumber = numbersInMessage.some(
    (n: string) => !factValues.has(n) && !factValueList.some((v: string) => v.includes(n)),
  );
  if (hasUnverifiedNumber && numbersInMessage.length > 0) {
    flags.add("unverified_number");
  }

  // V3 — fetched_at เก่ากว่า max_age ของโดเมน
  const maxAgeMs = ctx.maxAgeMsByAgent?.[envelope.agent];
  if (maxAgeMs !== undefined) {
    const now = Date.now();
    const hasStaleFact = facts.some(
      (f: EnvelopeType["facts"][number]) => now - new Date(f.fetched_at).getTime() > maxAgeMs,
    );
    if (hasStaleFact) flags.add("stale_data");
  }

  // V5 — ความยาวเกินเพดาน
  const maxChars = ctx.maxMessageChars ?? DEFAULT_MAX_MESSAGE_CHARS;
  const message = envelope.message.length > maxChars ? `${envelope.message.slice(0, maxChars)}…` : envelope.message;

  const result: EnvelopeType = { ...envelope, message, facts, flags: [...flags] };

  if (blockReasons.length > 0) {
    return { ok: false, envelope: result, blockReasons };
  }
  return { ok: true, envelope: result, blockReasons: [] };
}
