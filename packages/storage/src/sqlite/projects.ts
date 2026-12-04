import type { DatabaseSync } from "node:sqlite";
import {
  projectSchema,
  type Clock,
  type Project,
  type ProjectRepository,
} from "@flawdot/core-model";
import { projectFromOrigin } from "../project-id.js";
import { checkStored } from "./db.js";
import { read, tx } from "./tx.js";

const COLUMNS = "id, origin, created_at AS createdAt";

const toProject = (row: unknown): Project => checkStored(projectSchema, row, "project");

export function createProjectRepository(db: DatabaseSync, clock: Clock): ProjectRepository {
  return {
    getOrCreate: async (origin) => {
      const { id, origin: canonical } = projectFromOrigin(origin);
      // Two connections can arrive together: the id decides, and the origin kept is the one of the first.
      return tx(db, () => {
        db.prepare(
          "INSERT INTO projects(id, origin, created_at) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING",
        ).run(id, canonical, clock.now().toISOString());
        return toProject(db.prepare(`SELECT ${COLUMNS} FROM projects WHERE id = ?`).get(id));
      });
    },
    list: async () =>
      read(() =>
        db.prepare(`SELECT ${COLUMNS} FROM projects ORDER BY created_at, id`).all().map(toProject),
      ),
  };
}
