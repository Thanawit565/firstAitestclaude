import { MAP_HEIGHT_PX, MAP_WIDTH_PX, SCALE } from "../constants.js";

// v1: กล้องนิ่ง — ทั้งแผนที่พอดีจอเมื่อ scale x2 (docs/04 §1, §3)
export const camera = {
  scale: SCALE,
  worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return { x: worldX * this.scale, y: worldY * this.scale };
  },
  screenToWorld(screenX: number, screenY: number): { x: number; y: number } {
    return { x: screenX / this.scale, y: screenY / this.scale };
  },
  canvasWidth(): number {
    return MAP_WIDTH_PX * this.scale;
  },
  canvasHeight(): number {
    return MAP_HEIGHT_PX * this.scale;
  },
};
