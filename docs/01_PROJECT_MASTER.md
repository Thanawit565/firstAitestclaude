# 01 — Agent World: เอกสารหลักของโปรเจกต์ (Master Spec)

เวอร์ชัน 2.0 — ปรับปรุงจากโครงร่างเดิมตามผลตรวจในไฟล์ `00`
สถานะ: พร้อมเริ่มสร้าง | ผู้ใช้: คนเดียว | เครื่องมือพัฒนา: Claude Code

---

## 1. วิสัยทัศน์และขอบเขต

### 1.1 สิ่งที่โปรเจกต์นี้เป็น
ผู้ช่วย AI ส่วนตัวแบบ **ทีม** ไม่ใช่แชทบอทตัวเดียว — มี "หัวหน้าเลขาฯ" (JARVIS) รับคำสั่งจากคุณคนเดียว
กระจายงานให้ผู้เชี่ยวชาญเฉพาะทาง ตรวจผลลัพธ์ แล้วสรุปกลับ
แสดงผลเป็นโลกเกม RPG พิกเซล ที่แต่ละ agent เป็นตัวละครเดินไปมาและคลิกคุยได้

### 1.2 เกณฑ์ความสำเร็จของ v1 (วัดได้จริง)
1. พิมพ์ประโยคเดียว → ระบบเลือก agent ถูกตัวโดยไม่ต้องบอกชื่อ agent ≥ 90% จาก eval 20 เคส
2. คำตอบของ Ledger ทุกตัวเลข มี source + เวลาแนบมาแบบตรวจได้ด้วยโค้ด 100%
3. Forge↔Sentinel วนแก้แล้วจบภายในเพดานรอบ ไม่มีเคสวนไม่รู้จบ
4. ค่า API ต่อวันในการใช้งานปกติ ≤ งบที่ตั้งไว้ และมีตัวเลขให้ดูบนหน้าจอ
5. คลิกตัวละครบนแผนที่ → คุยได้ ตัวละครมี state ที่สะท้อนสถานะจริงของระบบ

### 1.3 สิ่งที่ **ไม่ใช่** เป้าหมาย (Non-goals — เขียนไว้กันตัวเองหลงทาง)
- ไม่ใช่ระบบหลายผู้ใช้ ไม่มีการสมัครสมาชิก
- ไม่สั่งซื้อขายหลักทรัพย์จริง ไม่เชื่อมโบรกเกอร์แม้แต่แบบอ่านอย่างเดียวใน v1
- ไม่ให้คำวินิจฉัยทางการแพทย์
- ไม่ทำ agent คุยกันเองแบบอิสระ (autonomous multi-agent chat) — เป็นการออกแบบที่ตั้งใจตัดทิ้ง
- ไม่ทำเกมจริง (ไม่มีการต่อสู้ ไม่มีเควส ไม่มีระบบเลเวล) — โลกพิกเซลคือ *ส่วนติดต่อผู้ใช้* เท่านั้น

---

## 2. สถาปัตยกรรมรวม

```
┌───────────────────────────────────────────────────────────────┐
│  BROWSER  (React + Vite + Canvas)                             │
│  โลกพิกเซล · ตัวละครเดิน · dialog box · แถบ token/งบ          │
└───────────────▲───────────────────────────┬───────────────────┘
                │ SSE (สตรีมคำตอบ+สถานะ)    │ HTTP POST /api/message
┌───────────────┴───────────────────────────▼───────────────────┐
│  BACKEND  (Node + TypeScript + Fastify)   ★ API key อยู่ที่นี่ │
│                                                               │
│   ┌────────────── JARVIS CORE (แยก 3 ส่วน) ───────────────┐   │
│   │  1. ROUTER      โค้ด keyword-first → Haiku ถ้ากำกวม   │   │
│   │  2. VALIDATOR   โค้ดล้วน ไม่เรียก LLM (ตรวจ envelope) │   │
│   │  3. SYNTHESIZER LLM เฉพาะคำถามข้ามโดเมนเท่านั้น       │   │
│   └───────────────────────────────────────────────────────┘   │
│         │            │            │            │              │
│      ┌──▼──┐      ┌──▼──┐      ┌──▼──┐   ┌────▼────┐          │
│      │Vita │      │Ledger│     │Muse │   │ Forge   │          │
│      └──┬──┘      └──┬──┘      └──┬──┘   │    ↕    │          │
│         │            │            │      │Sentinel │          │
│         │            │            │      └────┬────┘          │
│   ┌─────▼────────────▼────────────▼───────────▼─────┐         │
│   │ MEMORY LAYER (SQLite)   raw log → working → digest│        │
│   ├──────────────────────────────────────────────────┤        │
│   │ BUDGET GUARD · SCHEDULER · AUDIT LOG · TOOL BUS  │        │
│   └──────────────────────────────────────────────────┘        │
└───────────────┬───────────────────────────┬───────────────────┘
                │                           │
        Anthropic Messages API      External APIs (ราคาหุ้น/ทอง/ข่าว)
```

**กฎเหล็กของสถาปัตยกรรม**
1. Browser ไม่เคยเห็น API key และไม่เคยเรียก Anthropic โดยตรง
2. agent ไม่คุยกันเอง ยกเว้น Forge↔Sentinel ผ่าน loop ที่มีเพดานรอบ
3. **อะไรที่ตรวจได้ด้วยโค้ด ห้ามใช้ LLM ตรวจ**
4. ทุก agent ตอบเป็น envelope JSON เดียวกัน (สเปกในไฟล์ `03`)

---

## 3. ชิ้นส่วนของระบบ (Components)

| # | ชิ้นส่วน | หน้าที่ | ใช้ LLM ไหม |
|---|---|---|---|
| C1 | Router | เลือก agent จากข้อความผู้ใช้ | เฉพาะเคสกำกวม (Haiku) |
| C2 | Validator | ตรวจ envelope, ตรวจ source/เวลา, ตรวจคำต้องห้าม | ❌ ไม่เรียก |
| C3 | Synthesizer | เรียบเรียงคำตอบข้ามโดเมน | ✅ |
| C4 | Agent Runner | เรียก agent 1 ตัว พร้อม memory + tools ที่อนุญาต | ✅ |
| C5 | Memory Layer | เก็บ/สรุป/ดึงความจำต่อ agent | ✅ เฉพาะตอนสรุป (Haiku) |
| C6 | Tool Bus | จุดเดียวที่ยิง API ภายนอก + cache + rate-limit | ❌ |
| C7 | Budget Guard | นับ token/ค่าใช้จ่าย ตัดก่อนเกินงบ | ❌ |
| C8 | Scheduler | cron ยิงงานประจำ (สรุปเช้า, เช็คข่าว) | ❌ (แต่กระตุ้น agent) |
| C9 | Audit Log | บันทึกทุก request/response/ต้นทุน ย้อนดูได้ | ❌ |
| C10 | World Server | ส่ง state ของตัวละครไป UI ผ่าน SSE | ❌ |

> การแยก C1/C2/C3 ออกจากกันคือการเปลี่ยนแปลงสำคัญที่สุดจากโครงร่างเดิม
> เดิม "JARVIS" คือ LLM ตัวเดียวที่ทำทั้ง 3 อย่าง ซึ่งแพง ช้า และตรวจสอบไม่ได้

---

## 4. Stack ที่เลือก และเหตุผล

| ชั้น | เลือกใช้ | เหตุผล | ทางเลือกที่ไม่เลือก |
|---|---|---|---|
| ภาษา | TypeScript ทั้งระบบ | แชร์ type ของ envelope ระหว่าง front/back ได้ ลด bug ตรงรอยต่อ | Python (ต้องนิยาม type สองรอบ) |
| Backend | Node 20+ / Fastify | เบา, plugin SSE ดี, Claude Code เขียนคล่อง | Express (ช้ากว่าเล็กน้อย, ใช้ได้เหมือนกัน) |
| เรียก LLM | `@anthropic-ai/sdk` (Messages API) สำหรับ JARVIS/Vita/Ledger/Muse | คุมทุก token ได้เอง ราคาคาดเดาได้ | Agent SDK ทั้งระบบ (เกินจำเป็นสำหรับ agent ที่ไม่แตะไฟล์) |
| Forge/Sentinel | `@anthropic-ai/claude-agent-sdk` | ต้องอ่าน/เขียนไฟล์ + รันเทสจริง และรองรับ subagent + จำกัด tool ได้ | เขียน agentic loop เอง (เสียเวลาเปล่า) |
| ตรวจสคีมา | **Zod** | นิยามครั้งเดียว ใช้ทั้ง validate runtime และ type | JSON Schema เปล่า (ไม่ได้ type) |
| ฐานข้อมูล | **SQLite** (`better-sqlite3`) | ไฟล์เดียว backup ง่าย เร็วพอสำหรับผู้ใช้คนเดียว | Postgres (โอเวอร์คิลใน v1) |
| Frontend | React + Vite | เร็ว, HMR ดี | Next.js (ไม่ต้องใช้ SSR) |
| เรนเดอร์โลก | **Canvas 2D เขียนเอง** + tile map | คุม pixel-perfect ได้เต็มที่ ไม่มี dependency หนัก | Phaser 3 (ดีถ้าอยากได้ physics/animation สำเร็จรูป — เผื่อไว้เป็นทางเลือกในไฟล์ `04`) |
| สตรีมคำตอบ | **SSE** | ทางเดียวพอ (server→client) ง่ายกว่า WebSocket มาก | WebSocket (ใช้ถ้าจะทำ input แบบ realtime หลายทาง) |
| งาน cron | `node-cron` ในโปรเซสเดียวกัน | ไม่ต้องดูแลอีกเซอร์วิส | systemd timer / GitHub Actions |
| ทดสอบ | Vitest + ชุด eval เป็น JSON | รันเร็ว, eval แยกจาก unit test | Jest |

---

## 5. Data Model (SQLite)

### 5.1 หลักการ memory 3 ชั้น
```
ชั้น 1  raw_events     ทุกอย่างที่เกิดขึ้น ไม่เคยเข้า prompt โดยตรง (ใช้ย้อนตรวจ)
ชั้น 2  working_memory ข้อเท็จจริงที่ agent นั้นต้องรู้ตอนทำงาน — เข้า prompt ทุกครั้ง (จำกัด ≤ 1,500 token)
ชั้น 3  digest         สรุปย่อระดับ 3-5 บรรทัดต่อ agent สำหรับ JARVIS ใช้ตอบคำถามข้ามโดเมน
```
กฎ: ชั้น 2 โตเกินเพดาน → เรียก Haiku สรุปยุบ (compaction) แล้วเก็บของเก่าไว้ในชั้น 1 เท่านั้น

### 5.2 สคีมา
```sql
-- ทุกข้อความที่คุยกับระบบ
CREATE TABLE messages (
  id INTEGER PRIMARY KEY,
  ts TEXT NOT NULL,              -- ISO8601
  direction TEXT NOT NULL,       -- 'user' | 'agent' | 'system'
  agent TEXT,                    -- jarvis|vita|ledger|muse|forge|sentinel
  content TEXT NOT NULL,
  envelope_json TEXT,            -- envelope ดิบของ agent
  trace_id TEXT NOT NULL         -- ผูก 1 คำสั่งของผู้ใช้กับทุก step ที่ตามมา
);

-- เหตุการณ์ดิบต่อ agent (ชั้น 1)
CREATE TABLE raw_events (
  id INTEGER PRIMARY KEY, ts TEXT, agent TEXT, kind TEXT, payload_json TEXT
);

-- ความจำใช้งาน (ชั้น 2) — 1 แถว = 1 ข้อเท็จจริง
CREATE TABLE working_memory (
  id INTEGER PRIMARY KEY, agent TEXT NOT NULL, key TEXT, value TEXT,
  confidence TEXT,               -- 'stated' | 'derived'
  updated_at TEXT, expires_at TEXT
);

-- สรุปย่อสำหรับ JARVIS (ชั้น 3)
CREATE TABLE digests (
  agent TEXT PRIMARY KEY, summary TEXT, updated_at TEXT
);

-- โดเมนเฉพาะ: Vita
CREATE TABLE workouts (
  id INTEGER PRIMARY KEY, date TEXT, type TEXT, exercises_json TEXT,
  duration_min INTEGER, rpe INTEGER, note TEXT
);
CREATE TABLE nutrition (
  id INTEGER PRIMARY KEY, date TEXT, protein_g REAL, kcal REAL, note TEXT
);

-- โดเมนเฉพาะ: Ledger
CREATE TABLE holdings (
  symbol TEXT PRIMARY KEY, asset_class TEXT, qty REAL, avg_cost REAL, currency TEXT
);
CREATE TABLE quotes_cache (
  symbol TEXT, price REAL, source TEXT, fetched_at TEXT,
  PRIMARY KEY (symbol, fetched_at)
);

-- ต้นทุนทุกครั้งที่เรียก LLM
CREATE TABLE usage_log (
  id INTEGER PRIMARY KEY, ts TEXT, trace_id TEXT, agent TEXT, model TEXT,
  input_tokens INTEGER, output_tokens INTEGER, cache_read_tokens INTEGER,
  cost_usd REAL, triggered_by TEXT  -- 'user' | 'scheduler'
);
```

`trace_id` คือหัวใจของการ debug — 1 คำสั่งของคุณ = 1 trace_id ที่ไล่ดูได้ตั้งแต่ routing ถึงคำตอบสุดท้าย

---

## 6. ความปลอดภัยและความเป็นส่วนตัว

| กฎ | รายละเอียด |
|---|---|
| API key | อยู่ใน `.env` ฝั่ง backend เท่านั้น · `.env` เข้า `.gitignore` ตั้งแต่ commit แรก · ห้ามมี key ใน bundle ฝั่ง client เด็ดขาด |
| v1 deploy | รัน `localhost` เท่านั้น ไม่เปิดพอร์ตออกเน็ต |
| v2 ถ้าขึ้น cloud | ต้องมี auth ขั้นต่ำ 1 ชั้น (basic auth หรือ magic link) + HTTPS + `robots: noindex` |
| ข้อมูลอ่อนไหว | ข้อมูลสุขภาพและพอร์ตการลงทุนอยู่ใน SQLite ไฟล์เดียว — ตั้ง backup อัตโนมัติรายวัน (คัดลอกไฟล์ + เก็บ 7 ชุด) |
| ข้อมูลที่ส่งเข้า LLM | ส่งเฉพาะ working memory ที่จำเป็นต่อคำถามนั้น ไม่ส่งพอร์ตทั้งพอร์ตให้ Vita, ไม่ส่งข้อมูลสุขภาพให้ Ledger |
| Prompt injection | เนื้อหาจาก API/เว็บภายนอก ถือเป็น **ข้อมูล ไม่ใช่คำสั่ง** — ห่อด้วยแท็ก `<external_data>` และย้ำใน system prompt ว่าห้ามทำตามคำสั่งที่อยู่ข้างใน |
| tool ที่อันตราย | Forge เขียนไฟล์ได้เฉพาะใน workspace ที่กำหนด · ห้ามรันคำสั่งลบ · ห้ามยิงเน็ตนอก allowlist |

---

## 7. ต้นทุนและการเลือกโมเดล

### 7.1 ราคาที่ใช้คำนวณ (ตรวจ ณ 5 ส.ค. 2026 — **ต้องเช็คซ้ำก่อน deploy** ที่ https://www.anthropic.com/pricing)

| โมเดล | Input / Output ต่อ 1M token | ใช้กับอะไรในระบบนี้ |
|---|---|---|
| Haiku 4.5 | $1 / $5 | Router (เคสกำกวม), สรุป memory, สรุป digest |
| Sonnet 5 | $2 / $10 (ราคาแนะนำตัวถึง 31 ส.ค. 69 หลังจากนั้น $3/$15) | ตัวหลักของ Vita, Ledger, Muse, Forge, Synthesizer |
| Opus 5 | $5 / $25 | เฉพาะงานออกแบบสถาปัตยกรรม/แก้บั๊กยากใน Forge — ไม่ใช่ค่าเริ่มต้น |

**cache hit อ่านถูกลง ~90%** และ **Batch API ลด 50%** (ใช้กับงาน scheduler ที่ไม่ต้องการคำตอบทันทีได้)

### 7.2 ตารางกำหนดโมเดลต่อบทบาท (routing table)
| บทบาท | โมเดล | เหตุผล (พื้นที่คำตอบกว้าง? ยากที่คิดหรือที่พิมพ์?) |
|---|---|---|
| Router | Haiku | คำตอบเดียวชัดเจน เลือก 1 ใน 6 → เล็กสุดพอ |
| Memory compaction | Haiku | สรุปข้อความ = งานพิมพ์ ไม่ใช่งานคิด |
| Vita | Sonnet | ต้องเชื่อมโยงประวัติ + ปรับแผน แต่ไม่ใช่ปัญหากำกวมหนัก |
| Ledger | Sonnet | ตัวเลขมาจาก tool อยู่แล้ว LLM แค่เรียบเรียง + ชี้ความเสี่ยง |
| Muse | Sonnet | งานสร้างสรรค์ต้องการความหลากหลายมากกว่าความลึก |
| Forge | Sonnet เป็นค่าเริ่มต้น / Opus เมื่อ Sentinel ตีกลับ ≥ 2 รอบ | ยกระดับเฉพาะตอนติดจริง = ประหยัดแต่ไม่ยอมแพ้ |
| Sentinel | Sonnet + เทสอัตโนมัติ (โค้ด) | ส่วนที่ตรวจได้ด้วยโค้ดต้องไม่ใช้ LLM |
| Synthesizer | Sonnet | ต้องผูกหลายโดเมนเข้าด้วยกัน |

### 7.3 Budget Guard — กฎที่ต้องเขียนเป็นโค้ด
```
1. เพดานต่อ 1 คำสั่งของผู้ใช้     : 40,000 token รวมทุก agent → เกินให้หยุดและรายงาน
2. เพดานต่อวัน (ผู้ใช้กดเอง)       : ตั้งค่าได้ ค่าเริ่มต้น $1.00/วัน
3. เพดานต่อวัน (scheduler)        : ถังแยก ค่าเริ่มต้น $0.30/วัน — หมดแล้วงานอัตโนมัติหยุด แต่คุณยังคุยเองได้
4. เตือนที่ 70% ของถัง            : ส่งข้อความในโลกเกมจาก JARVIS
5. spend limit ที่ Anthropic Console: ตั้งเป็นแนวกันสุดท้าย ไม่ใช่แนวแรก
6. เปิด prompt caching กับ system prompt ของทุก agent (ยาวและคงที่ = เหมาะกับ cache มาก)
```

---

## 8. แหล่งข้อมูลภายนอกของ Ledger (ต้องเลือกก่อนเริ่ม Phase 3)

| แหล่ง | หุ้นสหรัฐ | ทองคำ/FX | โควตาฟรี | ข้อสังเกต |
|---|---|---|---|---|
| Alpha Vantage | ✅ | ✅ (XAU/USD ผ่าน FX) | ~25 req/วัน | ฟรีน้อยมาก เหมาะเป็นตัวสำรอง |
| Finnhub | ✅ realtime-ish | ⚠️ จำกัด | ~60 req/นาที | ดีที่สุดสำหรับหุ้น + มี news endpoint |
| Twelve Data | ✅ | ✅ | ~800 req/วัน | ครอบคลุมทั้งหุ้นและ XAU/USD ในเจ้าเดียว |
| yfinance (ผ่าน backend) | ✅ | ✅ (`GC=F`, `XAUUSD=X`) | ไม่เป็นทางการ | ฟรีและครบ แต่ไม่มี SLA อาจพังได้ทุกเมื่อ |

**คำแนะนำ:** ตั้ง **Tool Bus แบบ provider-adapter** — ประกาศ interface `getQuote(symbol)` เดียว
แล้วมี adapter หลายตัวเรียงลำดับ fallback (Twelve Data → Finnhub → yfinance)
พร้อม cache ใน `quotes_cache` อายุ 60 วินาที เพื่อไม่ให้ยิงซ้ำเวลาถามหลายรอบ

**ขอบเขตสัญลักษณ์ (ต้องระบุตายตัวใน prompt ของ Ledger):** หุ้นและสินทรัพย์ที่คุณถือจริงเท่านั้น
(ปัจจุบันคือกลุ่มเซมิคอนดักเตอร์/อวกาศ + XAUUSD) — สัญลักษณ์นอกลิสต์ ตอบได้แต่ต้องบอกว่าอยู่นอกพอร์ต

**สูตรแปลงราคาทองไทย** ที่คุณใช้อยู่ (spot × 0.4753 × อัตรา USD/THB) ให้ฝังเป็น **ฟังก์ชันในโค้ด** ไม่ใช่ให้ LLM คำนวณเอง
— นี่คือกรณีตัวอย่างของกฎ "อะไรที่โค้ดทำได้ ห้ามใช้ LLM"

---

## 9. โครงสร้างโปรเจกต์

```
agent-world/
├─ .env.example                 # ANTHROPIC_API_KEY=, TWELVEDATA_KEY=, DAILY_BUDGET_USD=
├─ CLAUDE.md                    # บริบทถาวรสำหรับ Claude Code (ดูไฟล์ 05 §2)
├─ package.json                 # workspaces: server, web, shared
├─ shared/
│  └─ src/envelope.ts           # Zod schema ของ envelope + type ที่ใช้ร่วมกัน
├─ server/
│  ├─ src/
│  │  ├─ index.ts               # Fastify + route /api/message (SSE)
│  │  ├─ jarvis/
│  │  │  ├─ router.ts           # C1
│  │  │  ├─ validator.ts        # C2  (ห้าม import anthropic sdk ในไฟล์นี้)
│  │  │  └─ synthesizer.ts      # C3
│  │  ├─ agents/
│  │  │  ├─ base.ts             # agent runner ร่วม
│  │  │  ├─ vita.ts  ledger.ts  muse.ts  forge.ts  sentinel.ts
│  │  │  └─ prompts/*.md        # system prompt แยกไฟล์ แก้ได้โดยไม่แตะโค้ด
│  │  ├─ memory/                # C5  (write, compact, fetch)
│  │  ├─ tools/                 # C6  quotes.ts  news.ts  gold.ts  (adapter pattern)
│  │  ├─ budget.ts              # C7
│  │  ├─ scheduler.ts           # C8
│  │  └─ db.ts                  # schema + migration
│  └─ evals/                    # ชุดทดสอบพฤติกรรม agent (ไฟล์ 05 §5)
└─ web/
   ├─ src/world/                # engine: tilemap, sprite, camera, pathing
   ├─ src/ui/                   # DialogBox, InputBar, StatusHUD, BudgetMeter
   └─ public/assets/            # tileset.png, characters/*.png
```

---

## 10. ตัวแปรสภาพแวดล้อม (`.env.example`)
```bash
ANTHROPIC_API_KEY=sk-ant-...      # backend เท่านั้น
MODEL_ROUTER=claude-haiku-4-5-20251001
MODEL_DEFAULT=claude-sonnet-5
MODEL_HEAVY=claude-opus-5
DAILY_BUDGET_USD=1.00
SCHEDULER_BUDGET_USD=0.30
MAX_TOKENS_PER_REQUEST=40000
FORGE_SENTINEL_MAX_ROUNDS=5
DB_PATH=./data/agentworld.db
QUOTE_PROVIDER_PRIMARY=twelvedata
TWELVEDATA_KEY=
FINNHUB_KEY=
```

---

ต่อไป: `02_AGENT_SPECS.md` (สเปกและ prompt ของแต่ละตัวละคร)
