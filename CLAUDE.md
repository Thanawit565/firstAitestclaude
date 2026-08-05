# Agent World — บริบทโปรเจกต์

## คืออะไร
ผู้ช่วย AI ส่วนตัวหลาย agent (JARVIS orchestrator + Ledger/Vita/Muse/Forge/Sentinel)
แสดงผลเป็นโลกเกม RPG พิกเซล ผู้ใช้คนเดียว รันบน localhost

## กฎที่ห้ามละเมิด
1. อะไรที่ตรวจได้ด้วยโค้ด ห้ามใช้ LLM ตรวจ
2. ANTHROPIC_API_KEY อยู่ฝั่ง server เท่านั้น ห้ามให้ client เห็น ห้าม hardcode
3. ทุก agent ตอบเป็น Envelope ตาม shared/src/envelope.ts เท่านั้น
4. server/src/jarvis/validator.ts ห้าม import SDK ของ LLM เด็ดขาด
5. ทุกฟีเจอร์ใหม่ต้องมาพร้อมเทสอย่างน้อย 1 เคส
6. ห้ามเพิ่ม dependency ใหม่โดยไม่ถามก่อน

## คำสั่งที่ใช้บ่อย
npm run dev        # รัน server + web พร้อมกัน
npm test           # unit test
npm run eval       # ชุดทดสอบพฤติกรรม agent

## เอกสารอ้างอิง
docs/00-05*.md — อ่าน 01 (สถาปัตยกรรม) 02 (สเปก agent) 03 (protocol) ก่อนแก้โค้ดส่วนกลาง

## สไตล์
TypeScript strict · ไม่ใช้ any · ฟังก์ชันสั้น · คอมเมนต์ภาษาไทยได้ในส่วนที่ตรรกะซับซ้อน

## สถานะปัจจุบัน
Phase 0 (รากฐาน) — ดู docs/05_BUILD_ROADMAP.md §3 สำหรับนิยามว่าเสร็จของแต่ละเฟส
