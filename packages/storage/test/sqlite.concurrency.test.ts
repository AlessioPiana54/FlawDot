import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  findingId,
  makeFinding,
  makeRun,
  projectId,
  rejectionOf,
  runId,
} from "@flawdot/test-support";
import { openDatabase } from "../src/sqlite/db.js";
import { useSqliteHomes } from "./sqlite.support.js";

// The web app and the MCP server open the same file, each with its own connection: these are two of them, in one
// process. The driver is synchronous, so they take turns by themselves; what happens when two processes really
// compete is in `sqlite.processes.test.ts`.
const { newHome, open } = useSqliteHomes();

describe("two connections to one file", () => {
  it("each one sees what the other saved, at once", async () => {
    const home = newHome();
    const web = open(home);
    const mcp = open(home);
    await web.projects.getOrCreate("https://example.com");
    await web.runs.save(makeRun());
    expect((await mcp.runs.get(runId(1))).status).toBe("completed");
    await mcp.findings.saveAll([makeFinding()]);
    expect(await web.findings.byRun(runId(1))).toHaveLength(1);
    await mcp.settings.update({ defaultLanguage: "it" });
    expect((await web.settings.get()).defaultLanguage).toBe("it");
  });

  it("both ask for the same site: one project, with the first origin and date", async () => {
    const home = newHome();
    const web = open(home);
    const mcp = open(home);
    const [a, b] = await Promise.all([
      web.projects.getOrCreate("http://example.com"),
      mcp.projects.getOrCreate("https://example.com"),
    ]);
    expect(b).toEqual(a);
    expect(await web.projects.list()).toHaveLength(1);
    expect(await mcp.projects.list()).toEqual([a]);
  });

  it("interleaved writes from both lose nothing", async () => {
    const home = newHome();
    const web = open(home);
    const mcp = open(home);
    await web.projects.getOrCreate("https://example.com");
    const writes = Array.from({ length: 20 }, (_unused, n) =>
      (n % 2 === 0 ? web : mcp).runs.save(makeRun({ id: runId(n + 1) })),
    );
    await Promise.all(writes);
    expect(await web.runs.list(projectId("example.com"))).toHaveLength(20);
    const findings = Array.from({ length: 20 }, (_unused, n) =>
      (n % 2 === 0 ? mcp : web).findings.saveAll([makeFinding({ id: findingId(n + 1) })]),
    );
    await Promise.all(findings);
    expect(await mcp.findings.byRun(runId(1))).toHaveLength(20);
  });

  it("do not wait for each other to read: a reader goes on while a writer holds the lock", async () => {
    const home = newHome();
    const web = open(home);
    await web.projects.getOrCreate("https://example.com");
    await web.runs.save(makeRun());
    const reader = open(home, 50);
    const holder = openDatabase(join(home, "flawdot.db"));
    holder.exec("BEGIN IMMEDIATE");
    try {
      expect((await reader.runs.get(runId(1))).id).toBe(runId(1)); // WAL: a read is not a write
    } finally {
      holder.exec("ROLLBACK");
      holder.close();
    }
  });

  it("give up on a lock that is held too long: INTERNAL, retryable, and no path in it", async () => {
    const home = newHome();
    const web = open(home);
    await web.projects.getOrCreate("https://example.com");
    const waiting = open(home, 50);
    const holder = openDatabase(join(home, "flawdot.db"));
    holder.exec("BEGIN IMMEDIATE");
    try {
      const error = await rejectionOf(() => waiting.runs.save(makeRun()));
      expect(error).toMatchObject({ code: "INTERNAL", retryable: true });
      expect((error as Error).message).toBe("The database is busy: try again");
      expect((error as Error).message).not.toContain(home);
    } finally {
      holder.exec("ROLLBACK");
      holder.close();
    }
    await waiting.runs.save(makeRun()); // and it works as soon as the lock is let go
    expect((await web.runs.get(runId(1))).id).toBe(runId(1));
  });
});
