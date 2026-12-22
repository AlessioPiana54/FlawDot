import {
  FlawDotError,
  parseOrThrow,
  runSchema,
  type Project,
  type ProjectId,
  type Run,
  type RunId,
  type RunRepository,
} from "@flawdot/core-model";
import { compareText } from "../compare.js";

const withoutBeat = ({ heartbeatAt: _beat, ...run }: Run): Run => run;

export function createRunRepository(
  runs: Map<RunId, Run>,
  projects: ReadonlyMap<ProjectId, Project>,
  cancelRequests: Set<RunId> = new Set(),
): RunRepository {
  /** The runs of one project, the newest first: the id is a ULID, so the order of the ids is the order of creation. */
  const ofProject = (projectId: ProjectId): Run[] =>
    [...runs.values()]
      .filter((run) => run.projectId === projectId)
      .sort((a, b) => compareText(b.id, a.id));

  return {
    save: async (run) => {
      const valid = parseOrThrow(runSchema, run, { what: "run" }); // a new object: the caller keeps no hold on it
      if (!projects.has(valid.projectId)) {
        throw new FlawDotError("INVALID_INPUT", "Project not found");
      }
      // A run is saved again to change its status, never to move it: its findings and the ignored fingerprints
      // are tied to its project.
      const saved = runs.get(valid.id);
      if (saved !== undefined && saved.projectId !== valid.projectId) {
        throw new FlawDotError("INVALID_INPUT", "A run belongs to one project only");
      }
      // The beat belongs to a run that is going, as in the database: one that is over has none.
      runs.set(valid.id, valid.status === "running" ? valid : withoutBeat(valid));
      if (valid.status !== "running") cancelRequests.delete(valid.id);
    },
    get: async (id) => {
      const run = runs.get(id);
      if (run === undefined) {
        throw new FlawDotError("INVALID_INPUT", "Run not found");
      }
      return structuredClone(run);
    },
    latestCompleted: async (projectId, before) => {
      const found = ofProject(projectId).find(
        (run) => run.status === "completed" && (before === undefined || run.id < before),
      );
      return found === undefined ? null : structuredClone(found);
    },
    list: async (projectId) => ofProject(projectId).map((run) => structuredClone(run)),

    heartbeat: async (runId, at, captures, ifBeatBefore) => {
      const run = runs.get(runId);
      if (run === undefined || run.status !== "running") return false;
      if (
        ifBeatBefore !== undefined &&
        run.heartbeatAt !== undefined &&
        run.heartbeatAt >= ifBeatBefore.toISOString()
      ) {
        return false;
      }
      // The whole run is checked, as in the database: what is stored is always a valid run.
      const next = parseOrThrow(
        runSchema,
        {
          ...run,
          heartbeatAt: at.toISOString(),
          ...(captures === undefined ? {} : { captures: [...captures] }),
        },
        { what: "run" },
      );
      runs.set(runId, next);
      return true;
    },

    requestCancel: async (runId) => {
      const run = runs.get(runId);
      if (run === undefined) throw new FlawDotError("INVALID_INPUT", "Run not found");
      if (run.status !== "running") return false;
      cancelRequests.add(runId);
      return true;
    },

    cancelRequested: async (runId) =>
      cancelRequests.has(runId) && runs.get(runId)?.status === "running",

    saveIfRunning: async (run) => {
      const valid = parseOrThrow(runSchema, run, { what: "run" });
      const saved = runs.get(valid.id);
      if (saved === undefined || saved.status !== "running") return false;
      if (saved.projectId !== valid.projectId) {
        throw new FlawDotError("INVALID_INPUT", "A run belongs to one project only");
      }
      const beat = saved.heartbeatAt;
      const next =
        valid.status !== "running" || beat === undefined
          ? withoutBeat(valid)
          : { ...valid, heartbeatAt: beat };
      runs.set(valid.id, next);
      if (valid.status !== "running") cancelRequests.delete(valid.id);
      return true;
    },
  };
}
