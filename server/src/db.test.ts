import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDb, TABLE_NAMES } from "./db.js";

let dir: string;

afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

describe("openDb", () => {
  it("creates the db file and every table from the schema", () => {
    dir = mkdtempSync(join(tmpdir(), "agentworld-test-"));
    const dbPath = join(dir, "test.db");
    const db = openDb(dbPath);

    expect(existsSync(dbPath)).toBe(true);

    const rows = db
      .prepare<[], { name: string }>("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((r) => r.name);

    for (const table of TABLE_NAMES) {
      expect(rows).toContain(table);
    }

    db.close();
  });
});
