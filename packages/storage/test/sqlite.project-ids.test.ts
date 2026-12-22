import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint, makeRun, projectId, runId } from "@flawdot/test-support";
import { openDatabase } from "../src/sqlite/db.js";
import { MIGRATIONS, readVersion } from "../src/sqlite/migrations.js";
import { useSqliteHomes } from "./sqlite.support.js";

// Up to the Task 24a the port of a project was written after "-" ("localhost-3000"), so port 3000 of localhost and a host
// called "localhost-3000" were one project. Version 2 of the file moves the ids of the projects with a port to "~".
const { newHome, open } = useSqliteHomes();

const AT = "2026-01-01T00:00:00.000Z";

/** A file of version 1, as an earlier FlawDot left it, with the projects given as [id, origin]. */
function legacyFile(home: string, projects: readonly (readonly [string, string])[]): void {
  const db = openDatabase(join(home, "flawdot.db"), { migrations: MIGRATIONS.slice(0, 1) });
  for (const [id, origin] of projects) {
    db.prepare("INSERT INTO projects(id, origin, created_at) VALUES (?, ?, ?)").run(id, origin, AT);
  }
  projects.forEach(([id], index) => {
    const run = makeRun({ id: runId(index + 1), projectId: projectId(id) });
    db.prepare(
      `INSERT INTO runs(id, project_id, status, started_at, finished_at, data_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(run.id, id, run.status, run.startedAt, run.finishedAt ?? null, JSON.stringify(run));
    db.prepare(
      "INSERT INTO finding_states(project_id, fingerprint, reason, at) VALUES (?, ?, 'false_positive', ?)",
    ).run(id, fingerprint(String(index)), AT);
  });
  db.close();
}

describe("version 2: the port of a project after ~", () => {
  it("moves a project with a port, with its runs and its ignored problems, to the new id", async () => {
    const home = newHome();
    legacyFile(home, [
      ["localhost-3000", "http://localhost:3000"],
      ["example.com-8443", "https://example.com:8443"],
    ]);

    const storage = open(home);

    expect((await storage.projects.list()).map((project) => project.id)).toEqual([
      "example.com~8443",
      "localhost~3000",
    ]);
    const [run] = await storage.runs.list(projectId("localhost~3000"));
    expect(run).toMatchObject({ id: runId(1), projectId: "localhost~3000" });
    expect([...(await storage.findings.states(projectId("localhost~3000"))).keys()]).toEqual([
      fingerprint("0"),
    ]);
    expect(await storage.runs.list(projectId("localhost-3000"))).toEqual([]);
    // the next call for the same site finds the moved project, with its first origin and time
    expect(await storage.projects.getOrCreate("http://localhost:3000")).toEqual({
      id: "localhost~3000",
      origin: "http://localhost:3000",
      createdAt: AT,
    });
  });

  it("leaves a project with no port, even when its host ends with a dash and digits", async () => {
    const home = newHome();
    legacyFile(home, [
      ["example.com", "https://example.com"],
      ["server-1234", "http://server-1234"],
    ]);

    const storage = open(home);

    expect((await storage.projects.list()).map((project) => project.id).sort()).toEqual([
      "example.com",
      "server-1234",
    ]);
    expect((await storage.runs.list(projectId("server-1234")))[0]?.projectId).toBe("server-1234");
  });

  it("is applied once, and a host called like the old id is a project of its own afterwards", async () => {
    const home = newHome();
    legacyFile(home, [["localhost-3000", "http://localhost:3000"]]);
    open(home).close();

    const storage = open(home);
    const host = await storage.projects.getOrCreate("http://localhost-3000");

    expect(host.id).toBe("localhost-3000");
    expect((await storage.projects.list()).map((project) => project.id).sort()).toEqual([
      "localhost-3000",
      "localhost~3000",
    ]);
    expect(await storage.runs.list(projectId("localhost-3000"))).toEqual([]);
  });

  it("brings a file of version 1 to the last version", () => {
    const home = newHome();
    legacyFile(home, []);
    open(home).close();

    const db = openDatabase(join(home, "flawdot.db"));
    expect(readVersion(db)).toBe(MIGRATIONS.length);
    db.close();
  });
});
