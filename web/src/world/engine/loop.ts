import { FRAME_MS } from "../constants.js";

// fixed timestep 30fps ตาม docs/04 §1 — ประหยัดแบตและพอสำหรับเกม tile-based
export function startLoop(update: (dtMs: number, nowMs: number) => void, render: (nowMs: number) => void): () => void {
  let rafId = 0;
  let lastFrameAt = performance.now();
  let accumulatorMs = 0;
  let running = true;

  function tick(now: number): void {
    if (!running) return;
    accumulatorMs += now - lastFrameAt;
    lastFrameAt = now;

    while (accumulatorMs >= FRAME_MS) {
      update(FRAME_MS, now);
      accumulatorMs -= FRAME_MS;
    }
    render(now);
    rafId = requestAnimationFrame(tick);
  }

  document.addEventListener("visibilitychange", () => {
    // แท็บไม่ active → หยุด render loop ตาม docs/04 §8 (SSE ยังรับต่อได้เพราะเป็น fetch stream แยก)
    if (document.hidden) {
      running = false;
      cancelAnimationFrame(rafId);
    } else if (!running) {
      running = true;
      lastFrameAt = performance.now();
      accumulatorMs = 0;
      rafId = requestAnimationFrame(tick);
    }
  });

  rafId = requestAnimationFrame(tick);
  return () => {
    running = false;
    cancelAnimationFrame(rafId);
  };
}
