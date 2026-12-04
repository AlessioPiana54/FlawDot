import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  FlawDotError,
  type Clock,
  type FindingRepository,
  type ProjectRepository,
  type RunRepository,
  type SettingsRepository,
} from "@flawdot/core-model";
import { platformRestrict, type Restrict } from "../secrets/restrict.js";
import { openDatabase } from "./db.js";
import { createFindingRepository } from "./findings.js";
import { createProjectRepository } from "./projects.js";
import { createRunRepository } from "./runs.js";
import { createSettingsRepository } from "./settings.js";

export interface SqliteStorageOptions {
  /** The data folder (`~/.flawdot`): the database is `<home>/flawdot.db`. It is created if it is missing. */
  readonly home: string;
  readonly clock: Clock;
  /** How long a write waits for another connection (the web app and the MCP server share the file). Default 5000. */
  readonly busyTimeoutMs?: number | undefined;
  /** Makes the database files private where the system has no modes. Default: `icacls` on Windows, nothing elsewhere. */
  readonly restrict?: Restrict | undefined;
}

export interface SqliteStorage {
  readonly projects: ProjectRepository;
  readonly runs: RunRepository;
  readonly findings: FindingRepository;
  readonly settings: SettingsRepository;
  /** Closes the connection. Safe to call twice; a repository used after it rejects with `INTERNAL`. */
  close(): void;
}

/**
 * One connection for the four repositories. It opens and migrates at once (the driver is synchronous), and every
 * method of the repositories is `async` all the same, so a failure is a rejected promise, as in the memory adapter.
 */
export function createSqliteStorage(options: SqliteStorageOptions): SqliteStorage {
  const restrict =
    options.restrict ?? (process.platform === "win32" ? platformRestrict : undefined);
  const isNew = !existsSync(options.home);
  try {
    mkdirSync(options.home, { recursive: true, mode: 0o700 });
  } catch (error) {
    throw new FlawDotError("INTERNAL", "The data folder cannot be created", { cause: error });
  }
  // Windows has no modes, and a file takes the access list of its folder: a folder that is made here is restricted
  // before any file is made in it. One that already exists is not touched (it can hold much, and the user may have put
  // it where they want); the files are restricted one by one all the same, at every open.
  if (isNew && restrict !== undefined) {
    try {
      restrict.folder(options.home);
    } catch {
      throw new FlawDotError("INTERNAL", "The data folder could not be made private");
    }
  }
  const db = openDatabase(join(options.home, "flawdot.db"), {
    busyTimeoutMs: options.busyTimeoutMs,
    restrict,
  });
  let closed = false;
  return {
    projects: createProjectRepository(db, options.clock),
    runs: createRunRepository(db),
    findings: createFindingRepository(db),
    settings: createSettingsRepository(db),
    close: () => {
      if (!closed) {
        closed = true;
        db.close();
      }
    },
  };
}
