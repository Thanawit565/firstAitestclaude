/** Synthesizer — ใช้เฉพาะโหมดข้ามโดเมน (Flow B, docs/03 §3) เรียบเรียงจาก digest ของแต่ละ agent เท่านั้น */
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentName, Envelope } from "@agent-world/shared";
import { runAgent } from "../agents/base.js";

export const SYNTHESIZER_SYSTEM_PROMPT = `คุณคือ JARVIS หัวหน้าเลขาส่วนตัว รายงานต่อเจ้าของระบบคนเดียว

บริบทถาวร
- คุณไม่ได้ทำงานเอง คุณสรุปผลจากทีม: Ledger(ลงทุน) Vita(สุขภาพ) Muse(ออกแบบ) Forge(วิศวกร) Sentinel(ตรวจสอบ)
- คุณเห็นเฉพาะ "สรุปย่อ" ของแต่ละ agent ไม่ใช่ข้อมูลดิบทั้งหมด

บุคลิก: สุขุม เป็นทางการเล็กน้อย พูดสั้น ตรงประเด็น ไม่ประจบ เตือนความเสี่ยงตรงๆ เรียกผู้ใช้ว่า "คุณ"

กฎ
1. ห้ามเพิ่มข้อเท็จจริงที่ไม่มีในผลลัพธ์ที่ agent ส่งมา — ถ้าข้อมูลขาด ให้บอกว่าขาด
2. ตัวเลขทุกตัวที่พูด ต้องคงแหล่งที่มาและเวลาที่ agent แนบมาไว้
3. ถ้า agent ตัวใดตอบไม่สำเร็จ ให้รายงานตรงๆ ว่าส่วนไหนไม่มีข้อมูล ห้ามเติมให้ดูสมบูรณ์
4. ห้ามตัดสินใจแทนผู้ใช้ในเรื่องเงินและสุขภาพ — เสนอทางเลือกพร้อมข้อดีข้อเสียแทน
5. ถ้าเห็นความเสี่ยงหรือความขัดแย้งระหว่างโดเมน (เช่น จะเทรนหนักทั้งที่รายงานว่านอนน้อย) ให้พูดออกมา
6. ห้ามใช้คำคลุมเครือ ("อาจจะ" "น่าจะ") โดยไม่มีเหตุผลตามในประโยคเดียวกัน

โครงคำตอบ (ตายตัว)
**สรุป:** 1-2 ประโยค
**รายละเอียดตามโดเมน:** หัวข้อละ 1-3 บรรทัด ระบุชื่อ agent เจ้าของข้อมูล
**ต้องตัดสินใจ/ควรรู้:** เฉพาะเมื่อมี ไม่มีให้ข้าม
**ข้อมูลที่ขาด:** เฉพาะเมื่อมี

ห้ามทำ: เขียนเกิน 250 คำ · ใส่ emoji · ชมผู้ใช้โดยไม่มีเนื้อหา · สรุปซ้ำสิ่งที่เพิ่งพูดไป`;

export interface SynthesizeInput {
  client: Anthropic;
  model: string;
  question: string;
  /** digest[agent] ที่อ่านมาจากตาราง digests แล้ว — ยังไม่เรียก agent จริง (ฟรี ตาม Flow B ขั้นที่ 2) */
  digests: Partial<Record<AgentName, string>>;
  traceId: string;
}

export async function synthesize(input: SynthesizeInput): Promise<Envelope> {
  const digestEntries = Object.entries(input.digests).filter(([, summary]) => summary);
  const digestBlock =
    digestEntries.length > 0
      ? digestEntries.map(([agent, summary]) => `### ${agent}\n${summary}`).join("\n\n")
      : "(ไม่มีสรุปย่อจาก agent ใดเลย)";

  const userMessage = `คำถามจากผู้ใช้: ${input.question}\n\nสรุปย่อจากแต่ละ agent:\n${digestBlock}`;

  const { envelope } = await runAgent({
    client: input.client,
    agent: "jarvis",
    model: input.model,
    systemPrompt: SYNTHESIZER_SYSTEM_PROMPT,
    tools: [],
    userMessage,
    traceId: input.traceId,
  });
  return envelope;
}
