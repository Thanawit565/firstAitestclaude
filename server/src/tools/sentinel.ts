import { execFile } from "node:child_process";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { promisify } from "node:util";
import type { ToolDef } from "../agents/base.js";
import { ensureWorkspaceRoot, resolveWorkspacePath, WORKSPACE_ROOT } from "../forge/workspace.js";

const execFileAsync = promisify(execFile);

// Sentinel ไม่มี writeFile tool ให้เรียกเลย (จงใจไม่ export) — นี่คือการบังคับ "เขียนไฟล์ไม่ได้" ที่ระดับ tool
// ตาม docs/02 §6 ไม่ใช่แค่บอกใน prompt แล้วหวังว่าโมเดลจะเชื่อฟัง
const ALLOWED_COMMANDS: Record<string, { cmd: string; args: string[] }> = {
  "npm test": { cmd: "npm", args: ["test"] },
  tsc: { cmd: "npx", args: ["tsc", "--noEmit"] },
};

interface ReadFileInput {
  path: string;
}
interface RunTestsInput {
  command: string;
}

export function sentinelTools(): ToolDef[] {
  ensureWorkspaceRoot();
  return [
    {
      name: "readFile",
      description: "อ่านไฟล์ในขอบเขต workspace/ เท่านั้น",
      input_schema: {
        type: "object",
        properties: { path: { type: "string" } },
        required: ["path"],
      },
      handler: async (raw) => {
        const input = raw as unknown as ReadFileInput;
        const abs = resolveWorkspacePath(input.path);
        return { content: readFileSync(abs, "utf-8") };
      },
    },
    {
      name: "listFiles",
      description: "แสดงรายชื่อไฟล์ในขอบเขต workspace/",
      input_schema: {
        type: "object",
        properties: { path: { type: "string" } },
      },
      handler: async (raw) => {
        const input = raw as unknown as { path?: string };
        const abs = resolveWorkspacePath(input.path ?? ".");
        const entries = readdirSync(abs).map((name) => ({
          name,
          dir: statSync(`${abs}/${name}`).isDirectory(),
        }));
        return { entries };
      },
    },
    {
      name: "runTests",
      description: `รันเทสจริงจาก allowlist เท่านั้น: ${Object.keys(ALLOWED_COMMANDS).join(", ")} — ต้องใช้ผลนี้ ห้ามอนุมานจากการอ่านโค้ด`,
      input_schema: {
        type: "object",
        properties: { command: { type: "string", enum: Object.keys(ALLOWED_COMMANDS) } },
        required: ["command"],
      },
      handler: async (raw) => {
        const input = raw as unknown as RunTestsInput;
        const spec = ALLOWED_COMMANDS[input.command];
        if (!spec) throw new Error(`คำสั่ง "${input.command}" ไม่อยู่ใน allowlist`);
        try {
          const { stdout, stderr } = await execFileAsync(spec.cmd, spec.args, {
            cwd: WORKSPACE_ROOT,
            timeout: 60_000,
          });
          return { ok: true, stdout, stderr };
        } catch (err) {
          const e = err as { stdout?: string; stderr?: string; message: string };
          return { ok: false, stdout: e.stdout ?? "", stderr: e.stderr ?? e.message };
        }
      },
    },
  ];
}
