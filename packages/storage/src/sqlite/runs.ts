import type { DatabaseSync } from "node:sqlite";
import {
  FlawDotError,
  parseOrThrow,
  runSchema,
  type Run,
  type RunRepository,
} from "@flawdot/core-model";
import { readJson, requireRow } from "./db.js";
import { read, tx } from "./tx.js";

// The beat of a run is in a column of its own, so that a beat (every few seconds) does not rewrite the run, and a
// `save` of the run, which writes the rest, never loses it. It is put back into the run when the run is read.
const COLUMNS = "data_json, heartbeat_at";

const toRun = (row: unknown): Run => {
  const { heartbeatAt: _stored, ...run } = readJson(runSchema, row, "run");
  const beat = (row as { heartbeat_at: unknown }).heartbeat_at;
  return run.status === "running" && typeof beat === "string" ? { ...run, heartbeatAt: beat } : run;
};

export function createRunRepository(db: DatabaseSync): RunRepository {
  /** The ends of a run take away the request to stop it: it was seen, or there is nothing left to stop. */
  const clearRequest = (id: string): void => {
    db.prepare("DELETE FROM cancel_requests WHERE run_id = ?").run(id);
  };

  return {
    save: async (run) => {
      const valid = parseOrThrow(runSchema, run, { what: "run" });
      tx(db, () => {
        requireRow(db, "projects", valid.projectId, "Project not found");
        // A run is saved again to change its status, never to move it: the WHERE refuses a second project,
        // and then no row changes. The beat belongs to a run that is going: a save as running sets it (or clears it),
        // and a save as over takes it away.
        const { changes } = db
          .prepare(
            `INSERT INTO runs(id, project_id, status, started_at, finished_at, data_json, heartbeat_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               status = excluded.status, started_at = excluded.started_at,
               finished_at = excluded.finished_at, data_json = excluded.data_json,
               heartbeat_at = CASE WHEN excluded.status = 'running' THEN excluded.heartbeat_at END
             WHERE runs.project_id = excluded.project_id`,
          )
          .run(
            valid.id,
            valid.projectId,
            valid.status,
            valid.startedAt,
            valid.finishedAt,
            JSON.stringify(valid),
            valid.heartbeatAt ?? null,
          );
        if (changes === 0) {
          throw new FlawDotError("INVALID_INPUT", "A run belongs to one project only");
        }
        if (valid.status !== "running") clearRequest(valid.id);
      });
    },
    get: async (id) =>
      read(() => {
        const row = db.prepare(`SELECT ${COLUMNS} FROM runs WHERE id = ?`).get(id);
        if (row === undefined) {
          throw new FlawDotError("INVALID_INPUT", "Run not found");
        }
        return toRun(row);
      }),
    latestCompleted: async (projectId, before) =>
      read(() => {
        // The id is a ULID: the order of the ids is the order of creation, and `before` is exclusive.
        const row = db
          .prepare(
            `SELECT ${COLUMNS} FROM runs
             WHERE project_id = ?1 AND status = 'completed' AND (?2 IS NULL OR id < ?2)
             ORDER BY id DESC LIMIT 1`,
          )
          .get(projectId, before ?? null);
        return row === undefined ? null : toRun(row);
      }),
    list: async (projectId) =>
      read(() =>
        db
          .prepare(`SELECT ${COLUMNS} FROM runs WHERE project_id = ? ORDER BY id DESC`)
          .all(projectId)
          .map(toRun),
      ),

    heartbeat: async (runId, at, captures, ifBeatBefore) =>
      tx(db, () => {
        const row = db.prepare(`SELECT ${COLUMNS}, status FROM runs WHERE id = ?`).get(runId) as
          { status: string } | undefined;
        if (row === undefined || row.status !== "running") return false;
        // Taking a run: only one that has no beat, or an old one. The check and the write are in this one transaction.
        const stored = (row as { heartbeat_at?: string | null }).heartbeat_at;
        if (
          ifBeatBefore !== undefined &&
          typeof stored === "string" &&
          stored >= ifBeatBefore.toISOString()
        ) {
          return false;
        }
        const beat = at.toISOString();
        if (captures === undefined) {
          db.prepare("UPDATE runs SET heartbeat_at = ? WHERE id = ?").run(beat, runId);
          return true;
        }
        // The outcomes are put in the run and the whole run is checked, so what is stored is always a valid run.
        const next = parseOrThrow(
          runSchema,
          { ...readJson(runSchema, row, "run"), captures: [...captures] },
          { what: "run" },
        );
        db.prepare("UPDATE runs SET heartbeat_at = ?, data_json = ? WHERE id = ?").run(
          beat,
          JSON.stringify(next),
          runId,
        );
        return true;
      }),

    requestCancel: async (runId) =>
      tx(db, () => {
        const row = db.prepare("SELECT status FROM runs WHERE id = ?").get(runId) as
          { status: string } | undefined;
        if (row === undefined) throw new FlawDotError("INVALID_INPUT", "Run not found");
        if (row.status !== "running") return false;
        db.prepare("INSERT OR IGNORE INTO cancel_requests(run_id) VALUES (?)").run(runId);
        return true;
      }),

    cancelRequested: async (runId) =>
      read(
        () =>
          db
            .prepare(
              `SELECT 1 AS found FROM cancel_requests c JOIN runs r ON r.id = c.run_id
               WHERE c.run_id = ? AND r.status = 'running'`,
            )
            .get(runId) !== undefined,
      ),

    saveIfRunning: async (run) => {
      const valid = parseOrThrow(runSchema, run, { what: "run" });
      return tx(db, () => {
        const row = db.prepare("SELECT project_id, status FROM runs WHERE id = ?").get(valid.id) as
          { project_id: string; status: string } | undefined;
        if (row === undefined || row.status !== "running") return false;
        if (row.project_id !== valid.projectId) {
          throw new FlawDotError("INVALID_INPUT", "A run belongs to one project only");
        }
        db.prepare(
          `UPDATE runs SET status = ?1, started_at = ?2, finished_at = ?3, data_json = ?4,
             heartbeat_at = CASE WHEN ?1 = 'running' THEN heartbeat_at END WHERE id = ?5`,
        ).run(valid.status, valid.startedAt, valid.finishedAt, JSON.stringify(valid), valid.id);
        if (valid.status !== "running") clearRequest(valid.id);
        return true;
      });
    },
  };
}
