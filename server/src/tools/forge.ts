import { execFile } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import type { ToolDef } from "../agents/base.js";
import { ensureWorkspaceRoot, relativeToWorkspace, resolveWorkspacePath, WORKSPACE_ROOT } from "../forge/workspace.js";

const execFileAsync = promisify(execFile);

// allowlist ตาม docs/02 §5 — ห้ามรันคำสั่งอื่นแม้ Forge จะขอ (บังคับที่ tool ไม่ใช่ prompt)
const ALLOWED_COMMANDS: Record<string, { cmd: string; args: string[] }> = {
  "npm test": { cmd: "npm", args: ["test"] },
  "npm run build": { cmd: "npm", args: ["run", "build"] },
  tsc: { cmd: "npx", args: ["tsc", "--noEmit"] },
  "git diff": { cmd: "git", args: ["diff"] },
};

interface ReadFileInput {
  path: string;
}
interface WriteFileInput {
  path: string;
  content: string;
}
interface RunCommandInput {
  command: string;
}

export function forgeTools(): ToolDef[] {
  ensureWorkspaceRoot();
  return [
    {
      name: "readFile",
      description: "อ่านไฟล์ในขอบเขต workspace/",
      inputSchema: {
        path: z.string().describe("path สัมพัทธ์ใน workspace/"),
      },
      handler: async (raw) => {
        const input = raw as unknown as ReadFileInput;
        const abs = resolveWorkspacePath(input.path);
        return { content: readFileSync(abs, "utf-8") };
      },
    },
    {
      name: "writeFile",
      description: "เขียน/สร้างไฟล์ในขอบเขต workspace/ เท่านั้น",
      inputSchema: {
        path: z.string().describe("path สัมพัทธ์ใน workspace/"),
        content: z.string(),
      },
      handler: async (raw) => {
        const input = raw as unknown as WriteFileInput;
        const abs = resolveWorkspacePath(input.path);
        mkdirSync(dirname(abs), { recursive: true });
        writeFileSync(abs, input.content, "utf-8");
        return { written: relativeToWorkspace(abs) };
      },
    },
    {
      name: "listFiles",
      description: "แสดงรายชื่อไฟล์ในขอบเขต workspace/",
      inputSchema: {
        path: z.string().describe('path สัมพัทธ์ เว้นว่าง = "."').optional(),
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
      name: "runCommand",
      description: `รันคำสั่งจาก allowlist เท่านั้น: ${Object.keys(ALLOWED_COMMANDS).join(", ")}`,
      inputSchema: {
        command: z.string().describe(`หนึ่งใน: ${Object.keys(ALLOWED_COMMANDS).join(", ")}`),
      },
      handler: async (raw) => {
        const input = raw as unknown as RunCommandInput;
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
