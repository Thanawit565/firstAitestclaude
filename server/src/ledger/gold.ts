// สูตรแปลงราคาทองไทยที่ผู้ใช้ใช้อยู่จริง (docs/01 §8) — ฝังเป็นฟังก์ชันในโค้ด ห้ามให้ LLM คำนวณเอง
// ตามกฎ "อะไรที่โค้ดทำได้ ห้ามใช้ LLM" ใน CLAUDE.md
const BAHT_WEIGHT_FACTOR = 0.4753;

export interface GoldThbResult {
  baht_price: number;
  formula_note: string;
}

export function goldThb(spotUsdPerOz: number, usdThbRate: number): GoldThbResult {
  const bahtPrice = spotUsdPerOz * BAHT_WEIGHT_FACTOR * usdThbRate;
  return {
    baht_price: Math.round(bahtPrice * 100) / 100,
    formula_note: `spot(${spotUsdPerOz} USD/oz) × ${BAHT_WEIGHT_FACTOR} × USD/THB(${usdThbRate}) = ${bahtPrice.toFixed(2)} บาท ต่อทองคำหนัก 1 บาท`,
  };
}
