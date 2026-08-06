// ค่าคงที่ของโลกตาม docs/04_UI_PIXEL_SPEC.md §1
export const TILE_SIZE = 16;
export const CHAR_WIDTH = 16;
export const CHAR_HEIGHT = 24;
export const MAP_WIDTH_TILES = 40;
export const MAP_HEIGHT_TILES = 24;
export const MAP_WIDTH_PX = MAP_WIDTH_TILES * TILE_SIZE;
export const MAP_HEIGHT_PX = MAP_HEIGHT_TILES * TILE_SIZE;
export const SCALE = 2;
export const FPS = 30;
export const FRAME_MS = 1000 / FPS;
