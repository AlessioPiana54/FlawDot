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

const toRun = (row: unknown): Run => readJson(runSchema, row, "run");

export function createRunRepository(db: DatabaseSync): RunRepository {
  return {
    save: async (run) => {
      const valid = parseOrThrow(runSchema, run, { what: "run" });
      tx(db, () => {
        requireRow(db, "projects", valid.projectId, "Project not found");
        // A run is saved again to change its status, never to move it: the WHERE refuses a second project,
        // and then no row changes.
        const { changes } = db
          .prepare(
            `INSERT INTO runs(id, project_id, status, started_at, finished_at, data_json)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET
               status = excluded.status, started_at = excluded.started_at,
               finished_at = excluded.finished_at, data_json = excluded.data_json
             WHERE runs.project_id = excluded.project_id`,
          )
          .run(
            valid.id,
            valid.projectId,
            valid.status,
            valid.startedAt,
            valid.finishedAt,
            JSON.stringify(valid),
          );
        if (changes === 0) {
          throw new FlawDotError("INVALID_INPUT", "A run belongs to one project only");
        }
      });
    },
    get: async (id) =>
      read(() => {
        const row = db.prepare("SELECT data_json FROM runs WHERE id = ?").get(id);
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
            `SELECT data_json FROM runs
             WHERE project_id = ?1 AND status = 'completed' AND (?2 IS NULL OR id < ?2)
             ORDER BY id DESC LIMIT 1`,
          )
          .get(projectId, before ?? null);
        return row === undefined ? null : toRun(row);
      }),
    list: async (projectId) =>
      read(() =>
        db
          .prepare("SELECT data_json FROM runs WHERE project_id = ? ORDER BY id DESC")
          .all(projectId)
          .map(toRun),
      ),
  };
}
