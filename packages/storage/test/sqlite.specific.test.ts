import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import {
  ManualClock,
  findingId,
  fingerprint,
  makeFinding,
  makeRun,
  projectId,
  rejectionOf,
  runId,
} from "@flawdot/test-support";
import { createSqliteStorage, type SqliteStorage } from "../src/index.js";
import { openDatabase } from "../src/sqlite/db.js";
import { useSqliteHomes } from "./sqlite.support.js";

const { newHome, open } = useSqliteHomes();
const raw = (home: string) => openDatabase(join(home, "flawdot.db"));

const EXAMPLE = "https://example.com";
const withRun = async (home: string) => {
  const storage = open(home);
  await storage.projects.getOrCreate(EXAMPLE);
  await storage.runs.save(makeRun());
  return storage;
};

describe("what is kept after the file is closed and opened again", () => {
  it("returns the same project, run (with its four optional fields), findings, state and settings", async () => {
    const home = newHome();
    const run = makeRun({
      needsReview: 3,
      analyzedCategories: ["accessibility"],
      promptVersions: { "ui-visual": "ui-visual@2" },
      captures: [
        {
          url: "https://example.com/",
          viewport: "desktop",
          status: "done",
          screenshot: { path: "runs/x/desktop.png", width: 1440, height: 900 },
          annotatedPath: null,
          analyzed: ["accessibility"],
          needsReview: 3,
          analysisFailures: 0,
          names: { "1": "Buy now" },
        },
      ],
    });
    const finding = makeFinding({ title: "It's a 'quoted'; DROP TABLE runs; -- title" });
    const first = open(home);
    const project = await first.projects.getOrCreate(EXAMPLE);
    await first.runs.save(run);
    await first.findings.saveAll([finding]);
    await first.findings.setState(project.id, fingerprint("a"), {
      kind: "ignored",
      reason: "false_positive",
      at: "2026-01-02T00:00:00.000Z",
    });
    const settings = await first.settings.update({ defaultLanguage: "it" });
    first.close();

    const second = open(home);
    expect(await second.projects.list()).toEqual([project]);
    expect(await second.runs.get(run.id)).toEqual(run);
    expect(await second.findings.byRun(run.id)).toEqual([finding]);
    expect([...(await second.findings.states(project.id))]).toEqual([
      [
        fingerprint("a"),
        { kind: "ignored", reason: "false_positive", at: "2026-01-02T00:00:00.000Z" },
      ],
    ]);
    expect(await second.settings.get()).toEqual(settings);
    // the title that looks like SQL was a value, not a statement
    const db = raw(home);
    expect(db.prepare("SELECT count(*) AS n FROM runs").get()).toMatchObject({ n: 1 });
    db.close();
  });

  it("keeps a field that is absent absent: an older run has none of the four", async () => {
    const home = newHome();
    const storage = await withRun(home);
    const back = await storage.runs.get(runId(1));
    for (const key of ["needsReview", "analyzedCategories", "captures", "promptVersions"]) {
      expect(key in back).toBe(false);
    }
  });

  it("returns what the model says, never what a derived column says", async () => {
    const home = newHome();
    const storage = await withRun(home);
    await storage.findings.saveAll([makeFinding()]);
    const db = raw(home);
    db.exec(
      "UPDATE runs SET status = 'cancelled'; UPDATE findings SET number = 99, severity = 'low'",
    );
    db.close();
    expect((await storage.runs.get(runId(1))).status).toBe("completed");
    expect((await storage.findings.byRun(runId(1)))[0]).toMatchObject({
      number: 1,
      severity: "critical",
    });
  });
});

describe("a value that is stored and is not the model", () => {
  const cases: [string, string, (s: SqliteStorage) => Promise<unknown>][] = [
    [
      "a run that is not JSON",
      "UPDATE runs SET data_json = '{ not json'",
      (s) => s.runs.get(runId(1)),
    ],
    [
      "a run that is JSON of another shape",
      "UPDATE runs SET data_json = '{\"a\":1}'",
      (s) => s.runs.list(projectId("example.com")),
    ],
    [
      "the latest completed run",
      "UPDATE runs SET data_json = '[]'",
      (s) => s.runs.latestCompleted(projectId("example.com")),
    ],
    [
      "a finding",
      "UPDATE findings SET data_json = '{\"title\":1}'",
      (s) => s.findings.byRun(runId(1)),
    ],
    [
      "a state with a reason that does not exist",
      "UPDATE finding_states SET reason = 'because'",
      (s) => s.findings.states(projectId("example.com")),
    ],
    [
      "the settings",
      'UPDATE settings SET data_json = \'{"language":"xx"}\'',
      (s) => s.settings.get(),
    ],
    [
      "the settings when they are updated",
      "UPDATE settings SET data_json = 'nope'",
      (s) => s.settings.update({}),
    ],
    ["a project", "UPDATE projects SET origin = 'ftp://example.com'", (s) => s.projects.list()],
    [
      "a project that is asked for",
      "UPDATE projects SET created_at = 'yesterday'",
      (s) => s.projects.getOrCreate(EXAMPLE),
    ],
  ];
  it.each(cases)("is INTERNAL and says nothing of it: %s", async (_label, sql, read) => {
    const home = newHome();
    const storage = await withRun(home);
    await storage.findings.saveAll([makeFinding()]);
    await storage.findings.setState(projectId("example.com"), fingerprint("a"), {
      kind: "ignored",
      reason: "not_a_problem",
      at: "2026-01-02T00:00:00.000Z",
    });
    await storage.settings.update({});
    const db = raw(home);
    db.exec(sql);
    db.close();
    const error = await rejectionOf(() => read(storage));
    expect(error).toBeInstanceOf(FlawDotError);
    expect(error).toMatchObject({ code: "INTERNAL" });
    expect((error as Error).message).toMatch(/^A stored [a-z ]+ is not valid$/);
  });
});

describe("a batch of findings is saved whole or not at all", () => {
  it("undoes the rows already written when the database itself refuses the third", async () => {
    const home = newHome();
    const storage = await withRun(home);
    const db = raw(home);
    db.exec(
      `CREATE TRIGGER refuse BEFORE INSERT ON findings WHEN NEW.id = '${findingId(3)}'
       BEGIN SELECT RAISE(ABORT, 'refused at /secret/place'); END`,
    );
    db.close();
    const batch = [1, 2, 3].map((n) =>
      makeFinding({ id: findingId(n), number: null, location: { kind: "page" } as never }),
    );
    const error = await rejectionOf(() => storage.findings.saveAll(batch));
    expect(error).toMatchObject({ code: "INTERNAL" });
    expect((error as Error).message).not.toContain("secret");
    expect(await storage.findings.byRun(runId(1))).toEqual([]);
  });

  it("undoes the first when the second names a run that is not there", async () => {
    const home = newHome();
    const storage = await withRun(home);
    const error = await rejectionOf(() =>
      storage.findings.saveAll([
        makeFinding({ id: findingId(1) }),
        makeFinding({ id: findingId(2), runId: runId(9) }),
      ]),
    );
    expect(error).toMatchObject({ code: "INVALID_INPUT", message: "Run not found" });
    expect(await storage.findings.byRun(runId(1))).toEqual([]);
  });

  it("keeps the old row when a finding that is saved again belongs to another run", async () => {
    const home = newHome();
    const storage = await withRun(home);
    await storage.runs.save(makeRun({ id: runId(2) }));
    await storage.findings.saveAll([makeFinding({ title: "first" })]);
    const error = await rejectionOf(() =>
      storage.findings.saveAll([makeFinding({ runId: runId(2), title: "stolen" })]),
    );
    expect(error).toMatchObject({ message: "A finding id belongs to one run only" });
    expect((await storage.findings.byRun(runId(1)))[0]?.title).toBe("first");
    expect(await storage.findings.byRun(runId(2))).toEqual([]);
  });
});

describe("a run saved again", () => {
  it("is not moved to another project, and the saved one is not changed by the refusal", async () => {
    const home = newHome();
    const storage = await withRun(home);
    await storage.projects.getOrCreate("https://other.example");
    const error = await rejectionOf(() =>
      storage.runs.save(makeRun({ projectId: projectId("other.example"), status: "cancelled" })),
    );
    expect(error).toMatchObject({ message: "A run belongs to one project only" });
    expect((await storage.runs.get(runId(1))).status).toBe("completed");
  });

  it("can be saved again with the same project: running becomes completed", async () => {
    const home = newHome();
    const storage = open(home);
    await storage.projects.getOrCreate(EXAMPLE);
    await storage.runs.save(makeRun({ status: "running", finishedAt: null }));
    await storage.runs.save(makeRun());
    expect((await storage.runs.get(runId(1))).status).toBe("completed");
    expect(await storage.runs.list(projectId("example.com"))).toHaveLength(1);
  });
});

describe("the settings", () => {
  it("keep the last change, not the first, and a change that is refused changes nothing", async () => {
    const storage = open(newHome());
    await storage.settings.update({ defaultLanguage: "it" });
    await storage.settings.update({ aiTier: "economy" });
    await storage.settings.update({ defaultLanguage: "en" });
    expect(await storage.settings.get()).toMatchObject({
      defaultLanguage: "en",
      aiTier: "economy",
    });
    await rejectionOf(() => storage.settings.update({ aiTier: "nonsense" } as never));
    expect(await storage.settings.get()).toMatchObject({
      defaultLanguage: "en",
      aiTier: "economy",
    });
  });
});

describe("the file", () => {
  it("has no unique origin: http and https of one site are one project, and the file accepts two rows with one origin", async () => {
    const home = newHome();
    const storage = open(home);
    const http = await storage.projects.getOrCreate("http://example.com");
    const https = await storage.projects.getOrCreate("https://example.com");
    expect(https).toEqual(http);
    const db = raw(home);
    db.exec("INSERT INTO projects(id, origin, created_at) VALUES ('b', 'http://example.com', 'x')");
    expect(db.prepare("SELECT count(*) AS n FROM projects").get()).toMatchObject({ n: 2 });
    db.close();
  });

  it("refuses a run with no project and a finding with no run (foreign keys are on)", () => {
    const home = newHome();
    open(home);
    const db = raw(home);
    expect(() =>
      db.exec(
        "INSERT INTO runs(id, project_id, status, started_at, data_json) VALUES ('r', 'nope', 's', 't', '{}')",
      ),
    ).toThrow();
    expect(() =>
      db.exec(
        `INSERT INTO findings(id, run_id, fingerprint, page_url, template_key, viewport, category, severity, data_json)
         VALUES ('f', 'nope', 'x', 'u', 't', 'desktop', 'c', 's', '{}')`,
      ),
    ).toThrow();
    db.close();
  });

  it("rejects a host name with SQL in it and leaves the tables alone", async () => {
    const home = newHome();
    const storage = open(home);
    const error = await rejectionOf(() =>
      storage.projects.getOrCreate("http://a'; DROP TABLE runs; --.example.com"),
    );
    expect(error).toMatchObject({ code: "INVALID_INPUT" });
    expect(await storage.projects.list()).toEqual([]);
    const db = raw(home);
    expect(db.prepare("SELECT count(*) AS n FROM runs").get()).toMatchObject({ n: 0 });
    db.close();
  });
});

describe("close and the folder", () => {
  it("can be closed twice", () => {
    const storage = open(newHome());
    storage.close();
    expect(() => storage.close()).not.toThrow();
  });

  it("rejects every method after close with INTERNAL, and says it is closed", async () => {
    const storage = open(newHome());
    storage.close();
    const calls: (() => Promise<unknown>)[] = [
      () => storage.projects.getOrCreate(EXAMPLE),
      () => storage.projects.list(),
      () => storage.runs.save(makeRun()),
      () => storage.runs.get(runId(1)),
      () => storage.runs.latestCompleted(projectId("example.com")),
      () => storage.runs.list(projectId("example.com")),
      () => storage.findings.saveAll([makeFinding()]),
      () => storage.findings.byRun(runId(1)),
      () => storage.findings.setState(projectId("example.com"), fingerprint("a"), { kind: "open" }),
      () => storage.findings.states(projectId("example.com")),
      () => storage.settings.get(),
      () => storage.settings.update({}),
    ];
    for (const call of calls) {
      expect(await rejectionOf(call)).toMatchObject({
        code: "INTERNAL",
        message: "The database is closed",
      });
    }
  });

  it("creates the folder, nested, when it is missing", async () => {
    const home = join(newHome(), "a", "b");
    const storage = open(home);
    expect(await storage.projects.list()).toEqual([]);
  });

  it("says the folder cannot be created, without its path, when a file is in the way", () => {
    const base = newHome();
    const file = join(base, "file");
    writeFileSync(file, "x");
    let caught: unknown;
    try {
      createSqliteStorage({ home: join(file, "inside"), clock: new ManualClock() });
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({
      code: "INTERNAL",
      message: "The data folder cannot be created",
    });
  });
});
