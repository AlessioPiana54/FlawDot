import type { DatabaseSync } from "node:sqlite";
import { FlawDotError } from "@flawdot/core-model";
import { tx } from "./tx.js";

/**
 * One step of the schema. A migration that has been released is never edited: a change is a new migration at the
 * end of the list. `up` runs inside the transaction of `migrate`, so it must not start or end one.
 */
export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly up: (db: DatabaseSync) => void;
}

/**
 * Version 1. The model (`Run`, `Finding`, the settings) is kept whole in `data_json`, and that is what is read back,
 * always checked again with its Zod schema. The other columns exist to filter and to sort, and are written from the
 * same validated object in the same statement. Order is by id (a ULID) and by ISO date, both plain text, so the
 * default BINARY collation is the right one: never NOCASE.
 * Nothing is unique on `projects.origin`: http and https of one host are the same project (its id), and the origin
 * kept is the one of the first call. Nothing cascades: no port deletes anything.
 */
const initial: Migration = {
  version: 1,
  name: "initial",
  up: (db) =>
    db.exec(`
      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        origin TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) STRICT;
      CREATE TABLE runs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL REFERENCES projects(id),
        status TEXT NOT NULL,
        started_at TEXT NOT NULL,
        finished_at TEXT,
        data_json TEXT NOT NULL
      ) STRICT;
      CREATE INDEX runs_by_project ON runs(project_id, id);
      CREATE TABLE findings (
        id TEXT PRIMARY KEY,
        run_id TEXT NOT NULL REFERENCES runs(id),
        fingerprint TEXT NOT NULL,
        page_url TEXT NOT NULL,
        template_key TEXT NOT NULL,
        viewport TEXT NOT NULL,
        category TEXT NOT NULL,
        severity TEXT NOT NULL,
        number INTEGER,
        data_json TEXT NOT NULL
      ) STRICT;
      CREATE INDEX findings_by_run ON findings(run_id, id);
      CREATE INDEX findings_by_fingerprint ON findings(fingerprint);
      CREATE TABLE finding_states (
        project_id TEXT NOT NULL REFERENCES projects(id),
        fingerprint TEXT NOT NULL,
        reason TEXT NOT NULL,
        at TEXT NOT NULL,
        PRIMARY KEY (project_id, fingerprint)
      ) STRICT;
      CREATE TABLE settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data_json TEXT NOT NULL
      ) STRICT;
    `),
};

/**
 * Version 2 (Task 24a, 2026-12): the port of a project is written after "~", no longer after "-" ("localhost-3000" becomes
 * "localhost~3000"), so a host called "localhost-3000" is not the same project as port 3000 of localhost. The rule is read
 * from the origin that the project row keeps, never guessed from the id: an id moves only when its origin has a port and
 * the id ends with "-" and that port, so a host whose name ends with "-<digits>" and has no port keeps its id. Written
 * here and not called from `projectFromOrigin`, because a migration must not change when that function does. The runs and
 * the ignored problems of the project follow it; `data_json` of a run holds the id too.
 */
const projectPortSeparator: Migration = {
  version: 2,
  name: "project port separator",
  up: (db) => {
    const rows = db.prepare("SELECT id, origin FROM projects").all() as {
      id: string;
      origin: string;
    }[];
    for (const { id, origin } of rows) {
      const port = new URL(origin).port;
      if (port === "" || !id.endsWith(`-${port}`)) {
        continue;
      }
      const moved = `${id.slice(0, -(port.length + 1))}~${port}`;
      // The new row first, then the rows that point to the project, then the old row: the foreign keys hold at each step.
      db.prepare(
        "INSERT INTO projects(id, origin, created_at) SELECT ?, origin, created_at FROM projects WHERE id = ?",
      ).run(moved, id);
      db.prepare(
        "UPDATE runs SET project_id = ?1, data_json = json_set(data_json, '$.projectId', ?1) WHERE project_id = ?2",
      ).run(moved, id);
      db.prepare("UPDATE finding_states SET project_id = ? WHERE project_id = ?").run(moved, id);
      db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    }
  },
};

/**
 * Version 3: a run says that its process is alive, and another process can ask it to stop. `heartbeat_at` is a column
 * apart from `data_json` because it is written every few seconds and a beat must not rewrite the run; a run that
 * is already stored has none. `cancel_requests` has a row for a stop that was asked and not yet seen, and nothing else:
 * the rows go when the run ends. Nothing that is stored is touched.
 */
const runLiveness: Migration = {
  version: 3,
  name: "run-liveness",
  up: (db) =>
    db.exec(`
      ALTER TABLE runs ADD COLUMN heartbeat_at TEXT;
      CREATE TABLE cancel_requests (
        run_id TEXT PRIMARY KEY REFERENCES runs(id),
        requested_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      ) STRICT;
    `),
};

export const MIGRATIONS: readonly Migration[] = [initial, projectPortSeparator, runLiveness];

/** The versions must be 1, 2, 3 with no gap, no repeat and no other order: a list that is not is a bug in the code. */
export function assertMigrationList(list: readonly Migration[]): void {
  list.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new FlawDotError("INTERNAL", "The list of migrations is not 1, 2, 3 in order");
    }
  });
}

export function readVersion(db: DatabaseSync): number {
  return Number((db.prepare("PRAGMA user_version").get() as { user_version: number }).user_version);
}

/**
 * Brings the file to the last version, in one transaction. The version is read after the lock is taken, so two
 * processes that open a new file together migrate it once (the busy answer that the first pragmas can give is
 * retried by `openDatabase`). A file made by a newer FlawDot is never touched. Whatever goes wrong inside a
 * migration is reported without its cause: it can hold a path or a row.
 */
export function migrate(db: DatabaseSync, list: readonly Migration[] = MIGRATIONS): void {
  assertMigrationList(list);
  tx(db, () => {
    const current = readVersion(db);
    if (current > list.length) {
      throw new FlawDotError(
        "INTERNAL",
        "The database was made by a newer FlawDot: update FlawDot to open it",
      );
    }
    for (const migration of list.slice(current)) {
      try {
        migration.up(db);
      } catch {
        throw new FlawDotError("INTERNAL", `Migration ${migration.version} failed`);
      }
      db.exec(`PRAGMA user_version = ${migration.version}`);
    }
  });
}
