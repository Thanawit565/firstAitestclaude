import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// workspace/ คือที่เดียวที่ Forge เขียนได้ (docs/02 §5, docs/01 §9) — กันการหลุด sandbox ด้วย path resolution ล้วน ไม่ใช่ regex เดา
const __dirname = dirname(fileURLToPath(import.meta.url));
export const WORKSPACE_ROOT = resolve(__dirname, "../../../workspace");

export class WorkspacePathError extends Error {}

/** แปลง path สัมพัทธ์เป็น absolute path ภายใน workspace/ เท่านั้น — โยน error ถ้าพยายามหลุดออกไปข้างนอก (เช่น ../../secret) */
export function resolveWorkspacePath(relativePath: string): string {
  const target = resolve(WORKSPACE_ROOT, relativePath);
  const withSep = WORKSPACE_ROOT.endsWith("/") || WORKSPACE_ROOT.endsWith("\\") ? WORKSPACE_ROOT : `${WORKSPACE_ROOT}/`;
  if (target !== WORKSPACE_ROOT && !target.replace(/\\/g, "/").startsWith(withSep.replace(/\\/g, "/"))) {
    throw new WorkspacePathError(`path "${relativePath}" อยู่นอก workspace/ — ไม่อนุญาต`);
  }
  return target;
}

export function ensureWorkspaceRoot(): void {
  mkdirSync(WORKSPACE_ROOT, { recursive: true });
}

export function relativeToWorkspace(absolutePath: string): string {
  return join(absolutePath).replace(WORKSPACE_ROOT, "").replace(/^[/\\]/, "");
}
