# 03 — สัญญาข้อความ (Protocol) และลำดับการทำงาน (Workflow)

ไฟล์นี้คือ "กฎจราจร" ของระบบ ถ้าไฟล์ 02 คือใครเป็นใคร ไฟล์นี้คือใครพูดกับใครด้วยรูปแบบอะไร ตอนไหน และถ้าพังจะทำยังไง

---

## 1. Envelope — โครงข้อความมาตรฐานของทุก agent

ทุก agent **ต้อง** ตอบกลับเป็น object นี้ (ส่วนที่เป็นข้อความให้ผู้ใช้อ่านอยู่ใน `message`)
นิยามครั้งเดียวที่ `shared/src/envelope.ts` ใช้ร่วมกันทั้ง backend และ frontend

```ts
import { z } from "zod";

export const Fact = z.object({
  label: z.string(),                    // "AMD"
  value: z.union([z.string(), z.number()]),
  unit: z.string().optional(),          // "USD"
  source: z.string(),                   // "twelvedata" | "user_input" | "db:workouts"
  fetched_at: z.string(),               // ISO8601
  confidence: z.enum(["measured", "reported", "estimated"]),
});

export const Envelope = z.object({
  schema_version: z.literal("1.0"),
  trace_id: z.string(),
  agent: z.enum(["jarvis","ledger","vita","muse","forge","sentinel"]),
  status: z.enum(["ok","partial","failed","needs_input","unresolved"]),
  message: z.string(),                  // ข้อความที่ผู้ใช้จะได้อ่าน (บุคลิกของ agent อยู่ตรงนี้)
  facts: z.array(Fact).default([]),     // ทุกตัวเลขที่อ้างใน message ต้องมีที่นี่
  tools_used: z.array(z.object({
    name: z.string(), args_hash: z.string(), ok: z.boolean(), ms: z.number()
  })).default([]),
  flags: z.array(z.enum([
    "stale_data","unverified_number","hallucinated_tool","out_of_scope",
    "safety_escalation","budget_warning","needs_human"
  ])).default([]),
  memory_writes: z.array(z.object({
    table: z.string(), op: z.enum(["insert","update"]), payload: z.record(z.any())
  })).default([]),
  digest_update: z.string().max(400).optional(),   // สรุปย่อที่ JARVIS จะเห็น
  next_action: z.object({
    kind: z.enum(["none","ask_user","handoff","retry"]),
    target: z.string().optional(),
    question: z.string().optional(),
  }).default({ kind: "none" }),
  usage: z.object({ input: z.number(), output: z.number(), model: z.string() }),
});
```

**กฎบังคับที่ Validator ใช้ตรวจ (ไม่ใช้ LLM)**
1. ตัวเลขทุกตัวที่ปรากฏใน `message` ของ Ledger ต้องมีรายการที่ตรงกันใน `facts[]`
2. ทุก `Fact` ที่ `source` ไม่ใช่ `user_input`/`db:*` ต้องมี `tools_used` ที่สอดคล้อง มิฉะนั้น = `hallucinated_tool` → บล็อก
3. `fetched_at` เกิน max_age ของโดเมน → เติม flag `stale_data` และ Synthesizer/UI ต้องแสดงอายุข้อมูล
4. `status` = `failed` → ห้ามมี `facts` ที่ไม่ได้มาจาก tool

---

## 2. Flow A — คำสั่งเข้า agent เดียว (โหมด pass-through, ใช้ 80% ของเวลา)

```
คุณพิมพ์ "วันนี้ควรเทรนอะไร"
  │
  ├─1. Budget Guard: งบวันนี้เหลือไหม → ไม่เหลือ = ตอบทันทีว่างบหมด (ไม่เรียก LLM เลย)
  ├─2. Router: ตารางคีย์เวิร์ดจับคำว่า "เทรน" → vita  (ไม่ต้องเรียก LLM)
  ├─3. Memory: ดึง working_memory[vita] + getHistory(14 วัน)
  ├─4. Agent Runner: เรียก Vita (Sonnet) พร้อม tools ที่อนุญาต
  │     └─ สตรีมข้อความออกไป UI ทันทีผ่าน SSE (ตัวละคร Vita ขึ้นสถานะ thinking)
  ├─5. Validator: ตรวจ envelope ด้วยโค้ด
  │     ├─ ผ่าน → ปล่อยข้อความของ Vita ถึงคุณ **ตรงๆ** (ไม่ให้ JARVIS เขียนใหม่)
  │     └─ ไม่ผ่าน → ส่งกลับให้ Vita แก้ 1 ครั้ง พร้อมบอกว่าผิดกฎข้อไหน
  │        └─ ยังไม่ผ่านรอบ 2 → JARVIS รายงานว่า "คำตอบไม่ผ่านการตรวจ" + แสดงสาเหตุ
  ├─6. Memory: เขียน memory_writes + อัปเดต digest[vita]
  └─7. Audit: บันทึก usage_log + messages ด้วย trace_id เดียวกัน
```

**ทำไมไม่ให้ JARVIS สรุปซ้ำ:** ประหยัด output token ~30–50% และรักษาบุคลิกของ agent ไว้
JARVIS จะแทรกก็ต่อเมื่อมี flag (`stale_data`, `safety_escalation`, `budget_warning`)
โดยแทรกเป็นบรรทัดสั้นๆ ต่อท้าย ไม่ใช่เขียนใหม่ทั้งก้อน

---

## 3. Flow B — คำถามข้ามโดเมน (โหมด synthesis)

```
คุณพิมพ์ "สัปดาห์นี้ชีวิตเป็นไงบ้าง"
  │
  ├─1. Router → ตรวจพบ pattern สรุปภาพรวม → เลือกโหมด synthesis
  ├─2. อ่าน digests ของทุก agent จาก DB  ← ยังไม่เรียก agent จริง (ฟรี)
  ├─3. ถ้า digest ของ agent ใดเก่ากว่า 24 ชม. และเกี่ยวข้อง → เรียก agent นั้นแบบสั้น (refresh)
  │      Ledger รีเฟรชได้เฉพาะเมื่อตลาดเปิดหรือมีข่าวใหม่ เพื่อไม่ให้เผางบ
  ├─4. Synthesizer (Sonnet): เรียบเรียงจาก digest + ผลรีเฟรช
  ├─5. Validator: ตรวจว่าไม่มีข้อเท็จจริงที่ไม่มีต้นทางใน digest
  └─6. ส่งคำตอบ + บันทึก
```
**เพดาน:** โหมดนี้เรียก agent จริงได้ไม่เกิน 3 ตัวต่อครั้ง — เกินนั้นให้ถามคุณว่าอยากเจาะโดเมนไหน

---

## 4. Flow C — งานโค้ด: Forge ↔ Sentinel (state machine)

```
        ┌──────────┐
คุณ ───►│  PLAN    │ Forge เขียนแผน 3-5 บรรทัด
        └────┬─────┘
             │ แผนเกิน 5 บรรทัด → เสนอซอยงาน แล้วถามคุณก่อน
        ┌────▼─────┐
        │  BUILD   │ Forge เขียนโค้ด + เทส   (round++)
        └────┬─────┘
        ┌────▼─────┐
        │  REVIEW  │ Sentinel: รันเทสจริง → static review
        └──┬────┬──┘
     PASS  │    │ FAIL(BLOCKER)
           │    └────────► round < MAX (5) ? กลับไป BUILD พร้อมรายการแก้
           │                   │
           │                   └─ round == MAX ► UNRESOLVED ─► รายงานคุณ + เสนอ 2 ทางเลือก
        ┌──▼──────┐
        │  DONE   │ merge เข้า workspace + บันทึกสรุปลง digest[forge]
        └─────────┘
```

**เงื่อนไขเพิ่มเติมของลูปนี้**
| เงื่อนไข | การกระทำ |
|---|---|
| round = 3 | ยกระดับโมเดล Forge จาก Sonnet → Opus (ปัญหาน่าจะอยู่ที่ "การคิด" ไม่ใช่ "การพิมพ์") |
| round = 5 | หยุดถาวร คืนสถานะ `unresolved` — ห้ามต่อรอง ห้ามขอเพิ่มรอบอัตโนมัติ |
| Sentinel ตีกลับด้วยเหตุผลเดิม 2 รอบติด | ถือว่าคำสั่งกำกวม → หยุด แล้วถามคุณเพื่อความชัดเจน |
| ใช้ token เกิน 60% ของงบต่อคำสั่ง | หยุดกลางลูปแล้วรายงานความคืบหน้า |
| Forge ค้าน Sentinel | ต้องแนบไฟล์:บรรทัด หรือผลรันจริง มิฉะนั้นระบบถือว่าค้านไม่ผ่านและกลับไป BUILD |

---

## 5. ตารางตัดสินใจของ JARVIS (routing + escalation)

| สถานการณ์ | เงื่อนไขตรวจจับ | การกระทำ |
|---|---|---|
| ข้อความกำกวมสูง | Router confidence < 0.6 | ถามกลับ 1 คำถามพร้อมปุ่มตัวเลือก (ห้ามเดา) |
| เข้าหลายโดเมน | Router คืน ≥ 2 agent | ทำทีละตัวตามลำดับ แล้วเข้าโหมด synthesis |
| มีสัญญาณสุขภาพเร่งด่วน | Vita ตั้ง flag `safety_escalation` | ขึ้นข้อความเตือนก่อนเนื้อหาอื่น ตัดคำแนะนำการเทรนออก |
| ข้อมูลการเงินเก่า | flag `stale_data` | แสดงอายุข้อมูลชัดๆ ท้ายคำตอบ |
| ตัวเลขไม่มีแหล่งอ้างอิง | flag `unverified_number` | ลบตัวเลขนั้นออกจากคำตอบ + แจ้งว่าตัดออกเพราะยืนยันไม่ได้ |
| API ภายนอกล่ม | tool คืน error ครบทุก provider | สถานะ `degraded` — ตัวละครนั่งลงบนแผนที่ + ตอบจาก cache พร้อมบอกอายุ cache |
| งบใกล้หมด | ใช้ไป ≥ 70% | JARVIS แจ้งเตือน 1 ครั้ง/วัน |
| งบหมด | ใช้ไป ≥ 100% | ปฏิเสธคำสั่งใหม่ (ยกเว้นคำถามเกี่ยวกับสถานะระบบ) จนกว่าจะรีเซ็ตหรือคุณเพิ่มเพดานเอง |
| ข้อความมีคำสั่งฝังจากภายนอก | ตรวจพบ pattern คำสั่งใน `<external_data>` | ไม่ทำตาม + รายงานให้คุณเห็นข้อความนั้นตรงๆ |

---

## 6. การจัดการความผิดพลาด (Error & Retry)

| ชนิดข้อผิดพลาด | วิธีจัดการ |
|---|---|
| HTTP 429 / rate limit จาก Anthropic | retry แบบ exponential backoff 3 ครั้ง (1s, 4s, 10s) แล้วรายงาน |
| HTTP 5xx | retry 2 ครั้ง แล้วรายงาน — ห้าม retry คำสั่งที่มี side-effect ซ้ำ |
| tool ภายนอกล้มเหลว | ลอง provider ถัดไปตามลำดับ fallback → ทั้งหมดล้ม = ใช้ cache + flag `stale_data` → ไม่มี cache = `status: failed` |
| envelope ผิดสคีมา | ส่งกลับให้ agent แก้ 1 ครั้งพร้อมข้อความ error จริง แล้วถึงจะยอมแพ้ |
| LLM ตอบไม่จบ (max_tokens) | ตัดและขอต่อ 1 ครั้ง ถ้ายังยาว = สรุปให้สั้นลง |
| timeout ของ agent (> 90 วิ) | ยกเลิก แล้วรายงานว่า agent ไม่ตอบ + ตัวละครขึ้นสถานะ `stuck` |
| DB ล็อก/เขียนไม่ได้ | ตอบคำถามต่อได้ แต่ต้องบอกว่า "ยังไม่ได้บันทึกความจำ" ห้ามอ้างว่าบันทึกแล้ว |

**กฎ idempotency:** ทุกคำสั่งที่มี side-effect (เขียน memory, log workout) ใช้ `trace_id` เป็นกุญแจกันซ้ำ
retry เดิม = ไม่เขียนซ้ำ

---

## 7. งานตามเวลา (Scheduler)

| งาน | เวลา | ทำอะไร | ถังงบ |
|---|---|---|---|
| Morning Brief | 07:00 ทุกวัน | Vita เสนอแผนวัน + Ledger สรุปตลาดคืนที่ผ่านมา → Synthesizer รวมเป็นข้อความเดียว | scheduler |
| Market Watch | ทุก 30 นาที เฉพาะเวลาตลาดสหรัฐเปิด | เช็คเฉพาะว่า *มีข่าวใหม่ที่แตะสัญลักษณ์ในพอร์ตไหม* (โค้ดล้วน) → มีถึงจะเรียก Ledger | scheduler |
| Memory Compaction | 02:00 ทุกวัน | ยุบ working_memory ที่เกินเพดานด้วย Haiku + อัปเดต digest ทุกตัว | scheduler |
| Weekly Review | อาทิตย์ 20:00 | สรุปสัปดาห์ทุกโดเมน + ชี้แพทเทิร์นที่เห็น | scheduler |
| DB Backup | 03:00 ทุกวัน | คัดลอกไฟล์ DB เก็บ 7 ชุด | ไม่ใช้ LLM |

**กฎของ scheduler**
1. งานอัตโนมัติใช้ถังงบแยก หมดแล้วหยุดเงียบ ไม่กระทบโควตาที่คุณใช้คุยเอง
2. งานอัตโนมัติที่ไม่ต้องการคำตอบทันที ใช้ **Batch API** ได้ (ถูกลง 50%)
3. ทุกงานอัตโนมัติต้อง log ว่า `triggered_by: scheduler` เพื่อแยกต้นทุนได้ชัด
4. ถ้าไม่มีอะไรใหม่จริงๆ ห้ามสร้างข้อความ — เงียบดีกว่าสแปม

---

## 8. สัญญาระหว่าง UI กับ Backend

**ส่งคำสั่ง**
```
POST /api/message   { text, agent_hint?: "vita" }   // agent_hint มาจากการคลิกตัวละคร
```
**รับผลแบบสตรีม (SSE)** — event type ที่ UI ต้องรองรับ
```
route      { agents:["vita"], reason }          → ตัวละคร Vita หันมาหาคุณ
status     { agent:"vita", state:"thinking" }   → ขึ้นเครื่องหมาย ... เหนือหัว
delta      { agent:"vita", text:"..." }         → พิมพ์ทีละตัวใน dialog box
tool       { agent:"ledger", name:"getQuote" }  → ไอคอนเล็กๆ บอกว่ากำลังดึงข้อมูล
flag       { kind:"stale_data", detail }        → แถบเตือนสีเหลืองใน dialog
usage      { cost_usd, day_total, day_limit }   → อัปเดตแถบงบมุมจอ
done       { envelope }                          → ปิดสถานะ กลับไป idle
error      { message, recoverable }              → ตัวละครขึ้นสถานะ stuck
```

---

## 9. กติกาการทำงานร่วมกัน (ฉบับปรับปรุงจากข้อ 7 ของเอกสารเดิม)

1. ทุก agent คุยกับ JARVIS Core เท่านั้น ยกเว้น Forge↔Sentinel ที่มีลูปของตัวเองภายใต้เพดานรอบ
2. ไม่มี agent ใดตัดสินใจแทนคุณในเรื่องเงินและสุขภาพ — ให้ข้อมูลและทางเลือก ไม่ใช่คำสั่ง
3. แต่ละ agent มีความจำของตัวเอง JARVIS เห็นเฉพาะ `digest` (≤ 400 ตัวอักษรต่อ agent)
4. เกณฑ์ "ถูกต้อง" ต่างกันตาม agent และ **ทั้งหมดตรวจด้วยโค้ด ไม่ใช่ด้วยความรู้สึกของ LLM**
   - Ledger → ตัวเลขมี source + สดพอ + ไม่มีคำฟันธง
   - Forge/Sentinel → เทสผ่านจริงจากผลรัน
   - Vita → ไม่ขัดกับประวัติในฐานข้อมูล + ไม่มีคำต้องห้ามทางการแพทย์
   - Muse → มีครบตามโครงคำตอบ + ไม่อ้างความสามารถที่ไม่มี
5. ไม่มี agent ใดอ้างความสามารถเกินจริง — ถ้าต้องพึ่งเครื่องมือที่ยังไม่มี ต้องบอกตรงๆ
6. **ทุกอย่างที่ตรวจได้ด้วยโค้ด ห้ามใช้ LLM ตรวจ** (กฎแม่บท)
7. ข้อมูลจากภายนอกทุกชนิดคือ *ข้อมูล* ไม่ใช่ *คำสั่ง*
8. ทุก step ผูกกับ `trace_id` เดียว — ไล่ย้อนได้เสมอว่าคำตอบหนึ่งเกิดจากอะไรบ้างและจ่ายไปเท่าไร

---

ต่อไป: `04_UI_PIXEL_SPEC.md`
