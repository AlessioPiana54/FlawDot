import type { DatabaseSync } from "node:sqlite";
import {
  FlawDotError,
  findingSchema,
  findingStateSchema,
  parseOrThrow,
  type Finding,
  type FindingRepository,
  type FindingState,
} from "@flawdot/core-model";
import { checkStored, readJson, requireRow } from "./db.js";
import { read, tx } from "./tx.js";

const toFinding = (row: unknown): Finding => readJson(findingSchema, row, "finding");

export function createFindingRepository(db: DatabaseSync): FindingRepository {
  return {
    saveAll: async (batch) => {
      // Everything is checked before the transaction opens, and inside it a throw undoes what was written:
      // a batch is saved whole or not at all.
      const valid = batch.map((finding) =>
        parseOrThrow(findingSchema, finding, { what: "finding" }),
      );
      tx(db, () => {
        const upsert = db.prepare(
          `INSERT INTO findings(id, run_id, fingerprint, page_url, template_key, viewport, category,
                                severity, number, data_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             fingerprint = excluded.fingerprint, page_url = excluded.page_url,
             template_key = excluded.template_key, viewport = excluded.viewport,
             category = excluded.category, severity = excluded.severity,
             number = excluded.number, data_json = excluded.data_json
           WHERE findings.run_id = excluded.run_id`,
        );
        for (const finding of valid) {
          requireRow(db, "runs", finding.runId, "Run not found");
          // The id of a finding belongs to one run: the WHERE refuses another run, in the store and also
          // inside this batch (the first one is already written), and then no row changes.
          const { changes } = upsert.run(
            finding.id,
            finding.runId,
            finding.fingerprint,
            finding.pageUrl,
            finding.templateKey,
            finding.viewport,
            finding.category,
            finding.severity,
            finding.number,
            JSON.stringify(finding),
          );
          if (changes === 0) {
            throw new FlawDotError("INVALID_INPUT", "A finding id belongs to one run only");
          }
        }
      });
    },
    byRun: async (id) =>
      read(() =>
        db
          .prepare("SELECT data_json FROM findings WHERE run_id = ? ORDER BY id")
          .all(id)
          .map(toFinding),
      ),
    deleteByCapture: async (id, pageUrl, viewport) => {
      tx(db, () => {
        db.prepare("DELETE FROM findings WHERE run_id = ? AND page_url = ? AND viewport = ?").run(
          id,
          pageUrl,
          viewport,
        );
      });
    },
    setState: async (projectId, fingerprint, state) => {
      const key = parseOrThrow(findingSchema.shape.fingerprint, fingerprint, {
        what: "fingerprint",
      });
      const valid = parseOrThrow(findingStateSchema, state, { what: "finding state" });
      tx(db, () => {
        requireRow(db, "projects", projectId, "Project not found");
        if (valid.kind === "open") {
          db.prepare("DELETE FROM finding_states WHERE project_id = ? AND fingerprint = ?").run(
            projectId,
            key,
          );
          return;
        }
        db.prepare(
          `INSERT INTO finding_states(project_id, fingerprint, reason, at) VALUES (?, ?, ?, ?)
           ON CONFLICT(project_id, fingerprint) DO UPDATE SET reason = excluded.reason, at = excluded.at`,
        ).run(projectId, key, valid.reason, valid.at);
      });
    },
    states: async (projectId) =>
      read(() => {
        const rows = db
          .prepare("SELECT fingerprint, reason, at FROM finding_states WHERE project_id = ?")
          .all(projectId) as { fingerprint: string; reason: string; at: string }[];
        return new Map<string, FindingState>(
          rows.map((row) => [
            row.fingerprint,
            checkStored(
              findingStateSchema,
              { kind: "ignored", reason: row.reason, at: row.at },
              "finding state",
            ),
          ]),
        );
      }),
  };
}
