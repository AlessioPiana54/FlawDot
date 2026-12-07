import {
  FlawDotError,
  analysisPlanSchema,
  parseOrThrow,
  settingsPatchSchema,
  type AiFulfiller,
  type AiMode,
  type AnalysisPlan,
  type Annotator,
  type Clock,
  type IdGenerator,
  type InputPlugin,
  type ProgressEvent,
  type Project,
  type ProjectId,
  type ReportData,
  type RunId,
  type RunSummary,
  type SetFindingStateInput,
  type Settings,
  type SettingsPatch,
  type AnalyzerPlugin,
} from "@flawdot/core-model";
import { createAiSession } from "./ai-session.js";
import { createEventChannel } from "./event-channel.js";
import { setFindingState, type SetFindingStateResult } from "./finding-state.js";
import { loadHistory } from "./history.js";
import { loadReport } from "./load-report.js";
import { executeRun, type RunRepositories } from "./run.js";
import { createSteps } from "./steps.js";

/** An analysis that is going on. */
export interface RunHandle {
  readonly runId: RunId;
  /** Every event from the first, to anybody who reads, whenever they start. It ends after `run_finished`. */
  readonly events: AsyncIterable<ProgressEvent>;
  /** Stops the analysis and gives back when it is over. What was captured stays saved. Safe to call again. */
  cancel(): Promise<void>;
  /**
   * The numbers of the run when it is over. A capture or an analyzer that fails does not reject it: that is in the
   * events and in the report, and a task whose findings cannot be saved is a failed capture. It rejects when the run
   * itself cannot be saved or read. Before the run is saved as it ended there is no `run_finished`; after it there is,
   * and `done` rejects only because the summary could not be made.
   */
  readonly done: Promise<RunSummary>;
}

export interface FlawDot {
  /** Starts an analysis and gives the handle at once. A plan that is not valid throws here, and nothing is created. */
  analyze(plan: AnalysisPlan): RunHandle;
  /** The report of a run, from what is saved and the weights in force now. */
  report(runId: RunId): Promise<ReportData>;
  /**
   * The finished runs of a project, the newest first (30 by default), with the weights in force now. A project that has
   * no run gives an empty list. A limit that is not a whole number above zero is INVALID_INPUT.
   */
  history(projectId: ProjectId, options?: { readonly limit?: number }): Promise<RunSummary[]>;
  /**
   * Ignores a problem, or brings it back, for the whole project (by fingerprint). Gives the report of the run with the new
   * numbers, and the pictures that could not be drawn again. See `setFindingState` in finding-state.ts for the scope.
   */
  setFindingState(input: SetFindingStateInput): Promise<SetFindingStateResult>;
  /** The sites that were analyzed. */
  projects(): Promise<Project[]>;
  readonly settings: {
    get(): Promise<Settings>;
    /**
     * Changes some of the settings (a field is replaced as a whole). Nothing is analyzed again: the scores are built
     * from the saved findings every time, so the old reports and the history change with the weights. An unknown key
     * or a value out of range is INVALID_INPUT and nothing changes.
     */
    update(patch: SettingsPatch): Promise<Settings>;
  };
}

export interface FlawDotDeps {
  /** How the analyses are started: the app (`web`) or Claude Code (`mcp`). Only the one that builds the kernel knows. */
  readonly entry: "web" | "mcp";
  readonly inputs: readonly Pick<InputPlugin, "id" | "capture">[];
  readonly analyzers: readonly AnalyzerPlugin[];
  readonly repos: RunRepositories;
  readonly annotator: Annotator;
  readonly clock: Clock;
  readonly ids: IdGenerator;
  /**
   * Who answers the AI for a mode of the plan: the one that builds the kernel knows the key, the queue of Claude Code
   * and the fake of the tests. It is called once for each run, with the mode of its plan. A fulfiller that says `none`
   * leaves the AI steps off whatever the plan says: the categories of the AI have no score.
   */
  readonly ai: (mode: AiMode) => AiFulfiller;
}

const nothing = (): void => undefined;

/** A field that is undefined is not a change: the repository would replace the setting with nothing. */
const withoutUndefined = (patch: SettingsPatch): Partial<Settings> =>
  Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));

/** The fulfiller for a plan. Whatever goes wrong here is told before the run has an id, as a plan that is not valid. */
function fulfillerFor(make: FlawDotDeps["ai"], mode: AiMode): AiFulfiller {
  let fulfiller: AiFulfiller;
  try {
    fulfiller = make(mode);
  } catch (error) {
    throw error instanceof FlawDotError
      ? error
      : new FlawDotError("INTERNAL", "The AI of the analysis could not be set up.", {
          cause: error,
        });
  }
  return fulfiller;
}

export function createFlawDot(deps: FlawDotDeps): FlawDot {
  const input = deps.inputs.find((candidate) => candidate.id === "url");
  if (input === undefined) {
    throw new FlawDotError("INVALID_INPUT", "The kernel needs an input for URLs.");
  }
  const steps = createSteps({
    input,
    analyzers: deps.analyzers.flatMap((analyzer) => (analyzer.kind === "rule" ? [analyzer] : [])),
    aiAnalyzers: deps.analyzers.flatMap((analyzer) => (analyzer.kind === "ai" ? [analyzer] : [])),
    findings: deps.repos.findings,
    annotator: deps.annotator,
    ids: deps.ids,
  });

  return {
    analyze(candidate) {
      // The plan comes from outside. A bad one is refused before the run has an id, so no run exists to be left behind.
      const plan = parseOrThrow(analysisPlanSchema, candidate, { what: "analysis plan" });
      const ai = createAiSession(fulfillerFor(deps.ai, plan.ai));
      const runId = deps.ids.runId();
      const controller = new AbortController();
      const channel = createEventChannel();

      const done = executeRun({
        plan,
        runId,
        entry: deps.entry,
        repos: deps.repos,
        steps,
        ai,
        clock: deps.clock,
        signal: controller.signal,
        events: channel,
      }).finally(() => {
        channel.close();
      });
      // Somebody may read only the events and never `done`: a rejection that nobody awaits would end the process.
      done.catch(nothing);

      return {
        runId,
        events: channel.events,
        cancel: async () => {
          controller.abort();
          await done.then(nothing, nothing);
        },
        done,
      };
    },
    report: (runId) => loadReport(deps.repos, runId),
    history: (projectId, options) => loadHistory(deps.repos, projectId, options),
    setFindingState: (input) =>
      setFindingState({ repos: deps.repos, annotator: deps.annotator, clock: deps.clock }, input),
    projects: () => deps.repos.projects.list(),
    settings: {
      get: () => deps.repos.settings.get(),
      update: async (patch) =>
        deps.repos.settings.update(
          withoutUndefined(parseOrThrow(settingsPatchSchema, patch, { what: "settings" })),
        ),
    },
  };
}
