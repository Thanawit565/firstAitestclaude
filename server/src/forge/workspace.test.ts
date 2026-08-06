import { describe, expect, it } from "vitest";
import { resolveWorkspacePath, WorkspacePathError } from "./workspace.js";

describe("resolveWorkspacePath", () => {
  it("resolves a normal relative path inside workspace/", () => {
    const abs = resolveWorkspacePath("notes/plan.md");
    expect(abs.replace(/\\/g, "/")).toMatch(/\/workspace\/notes\/plan\.md$/);
  });

  it("blocks path traversal ที่พยายามหลุดออกนอก workspace/", () => {
    expect(() => resolveWorkspacePath("../../secret.env")).toThrow(WorkspacePathError);
    expect(() => resolveWorkspacePath("../outside.ts")).toThrow(WorkspacePathError);
  });

  it("blocks absolute path ที่ชี้ออกนอก workspace/", () => {
    expect(() => resolveWorkspacePath("C:/Windows/System32/drivers/etc/hosts")).toThrow(WorkspacePathError);
  });
});
