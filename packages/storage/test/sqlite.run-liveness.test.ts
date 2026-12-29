import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { makeRun, projectId, runId } from "@flawdot/test-support";
import { openDatabase } from "../src/sqlite/db.js";
import { MIGRATIONS, readVersion } from "../src/sqlite/migrations.js";
import { useSqliteHomes } from "./sqlite.support.js";

// A database file with its migrations: slow on a busy machine.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

// Version 3 of the file: a run can say that it is alive, and another process can ask it to stop.
const { newHome, open } = useSqliteHomes();

const AT = "2026-01-01T00:00:00.000Z";

/** A file of version 2, as the Task 24a left it, with a finished run and a run that was going when the process died. */
function fileOfVersion2(home: string): void {
  const db = openDatabase(join(home, "flawdot.db"), { migrations: MIGRATIONS.slice(0, 2) });
  db.prepare("INSERT INTO projects(id, origin, created_at) VALUES (?, ?, ?)").run(
    "example.com",
    "https://example.com",
    AT,
  );
  for (const run of [
    makeRun({ id: runId(1) }),
    makeRun({ id: runId(2), status: "running", finishedAt: null }),
  ]) {
    db.prepare(
      `INSERT INTO runs(id, project_id, status, started_at, finished_at, data_json)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(
      run.id,
      "example.com",
      run.status,
      run.startedAt,
      run.finishedAt ?? null,
      JSON.stringify(run),
    );
  }
  db.close();
}

describe("version 3: the beat of a run and the requests to stop it", () => {
  it("brings a file of version 2 to the last version, and keeps every run as it was", async () => {
    const home = newHome();
    fileOfVersion2(home);

    const storage = open(home);
    const runs = await storage.runs.list(projectId("example.com"));
    storage.close();

    expect(runs.map((run) => [run.id, run.status, run.heartbeatAt])).toEqual([
      [runId(2), "running", undefined],
      [runId(1), "completed", undefined],
    ]);
    const db = openDatabase(join(home, "flawdot.db"));
    expect(readVersion(db)).toBe(MIGRATIONS.length);
    db.close();
  });

  it("makes a run that was going before it a run that has never beaten, and can be stopped as any other", async () => {
    const home = newHome();
    fileOfVersion2(home);
    const storage = open(home);

    expect(await storage.runs.heartbeat(runId(2), new Date(AT))).toBe(true);
    expect((await storage.runs.get(runId(2))).heartbeatAt).toBe(AT);
    expect(await storage.runs.requestCancel(runId(2))).toBe(true);
    expect(await storage.runs.cancelRequested(runId(2))).toBe(true);
    storage.close();
  });

  it("is seen by a second connection to the same file: a stop that one asks, the other finds", async () => {
    const home = newHome();
    fileOfVersion2(home);
    const owner = open(home);
    const other = open(home);

    await owner.runs.heartbeat(runId(2), new Date(AT));
    expect(await other.runs.cancelRequested(runId(2))).toBe(false);
    await other.runs.requestCancel(runId(2));
    expect(await owner.runs.cancelRequested(runId(2))).toBe(true);
    expect((await other.runs.get(runId(2))).heartbeatAt).toBe(AT);

    // The owner ends the run: the request goes, for the other connection too.
    await owner.runs.save(makeRun({ id: runId(2), status: "cancelled" }));
    expect(await other.runs.cancelRequested(runId(2))).toBe(false);
    owner.close();
    other.close();
  });
});
