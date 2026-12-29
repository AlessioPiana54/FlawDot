import {
  FlawDotError,
  analysisPlanSchema,
  parseOrThrow,
  projectIdSchema,
  settingsPatchSchema,
  type AiFulfiller,
  type AbortSignalLike,
  type AiMode,
  type AnalysisPlan,
  type DiscoverOptions,
  type DiscoveryResult,
  type Annotator,
  type ArtifactStore,
  type Clock,
  type IdGenerator,
  type InputPlugin,
  type ProgressEvent,
  type Project,
  type LoginSession,
  type ProjectId,
  type ReportData,
  type RunId,
  type RunSummary,
  type ViewportName,
  type SetFindingStateInput,
  type Settings,
  type SettingsPatch,
  type AnalyzerPlugin,
} from "@flawdot/core-model";
import {
  AI_MAX_CONCURRENT,
  AI_MAX_TASKS_PER_PAGE,
  AI_MAX_TASKS_PER_RUN,
  createAiSession,
} from "./ai-session.js";
import { planEstimate, type PlanEstimate } from "./estimate.js";
import { createEventChannel, type EventChannel } from "./event-channel.js";
import { setFindingState, type SetFindingStateResult } from "./finding-state.js";
import { loadHistory } from "./history.js";
import { loadReport } from "./load-report.js";
import { login } from "./login.js";
import { executeRetry } from "./retry.js";
import { createLimiter } from "./limiter.js";
import { cancelRun, type CancelRunOutcome } from "./cancel-run.js";
import { DEFAULT_LIVENESS, type Liveness } from "./liveness.js";
import { executeRun, type RunRepositories } from "./run.js";
import { CAPTURE_MAX_CONCURRENT } from "./scheduler.js";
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
  /**
   * Stops a run, wherever its process is: see `CancelRunOutcome`. The run that this process makes is told to stop, as
   * `RunHandle.cancel` does; one that another process makes gets a request in the shared repository, which that process
   * looks for every second; one whose process is gone (no beat for 30 s) is ended here, as cancelled, with the captures
   * it had. A run that does not exist is INVALID_INPUT.
   */
  cancelRun(runId: RunId): Promise<CancelRunOutcome>;
  /**
   * Makes one capture again for a run that is over: one that failed, or one that was never made because the run was
   * cancelled. It gives the handle at once, like `analyze`, and what it says is a run of one capture; the run is made again
   * from all its captures and `done` is its summary. A page or viewport that is not part of the run, a capture that is
   * done, a run that does not exist or is going (or has a retry going) is INVALID_INPUT, and it rejects `done`, with
   * `events` ending at once.
   */
  retryCapture(runId: RunId, url: string, viewport: ViewportName): RunHandle;
  /**
   * Finds the pages of a site from an address, and the options to choose from. It asks the discovery that the kernel was
   * made with. A failure that is not a `FlawDotError` is INTERNAL, with a message that tells nothing of the site.
   */
  discover(
    input: string,
    opts: DiscoverOptions,
    signal?: AbortSignalLike,
    /** Told where the search is as it goes (`DiscoverOptions.onProgress`, which a caller that gives both has first). */
    onProgress?: DiscoverOptions["onProgress"],
  ): Promise<DiscoveryResult>;
  /**
   * Lets the user log in to the site of `url` by hand, in a visible browser, and saves the login for the next analyses of
   * that site. It resolves when the window is closed: `saved` is false when there was nothing to save. A cancel rejects with
   * CANCELLED and saves nothing. The address must be http or https, with no user name or password.
   */
  login(
    url: string,
    signal?: AbortSignalLike,
  ): Promise<{ readonly saved: boolean; readonly projectId: ProjectId }>;
  /**
   * Forgets the saved login of a site: the next analyses of it go in as a visitor who never logged in. It does nothing, and
   * is not an error, when there was no login. A login window that is open for the site is refused (INVALID_INPUT): it
   * would save the login again when it closes.
   */
  forgetLogin(projectId: ProjectId): Promise<void>;
  /**
   * What a plan comes to before it starts: captures, minutes, cost and up to how many AI tasks. It is pure, so it is not a
   * promise, and it is made again for every change of the plan. A plan that is not valid throws INVALID_INPUT.
   */
  estimate(plan: AnalysisPlan): PlanEstimate;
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
  /** Finds the pages of a site. It comes from the composition root: the kernel may not import the discovery. */
  readonly discovery: Pick<InputPlugin, "discover">;
  /** The browser in which the user logs in by hand. It comes from the composition root too. */
  readonly login: LoginSession;
  /** Where the saved logins are: the kernel only forgets them. */
  readonly sessions: Pick<ArtifactStore, "clearSession">;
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
  /** What the kernel does at most at the same time. Every limit has a default, which is what a kernel is made with. */
  readonly limits?: {
    /** Pages captured at the same time in the whole kernel (default 2). */
    readonly captures?: number;
    /** Requests of the AI with the fulfiller at the same time, in each run (default 4). */
    readonly aiRequests?: number;
    /** Requests of the AI that a page may have, and a run (default 12 and 60): an analyzer is asked whole or left out. */
    readonly aiTasksPerPage?: number;
    readonly aiTasksPerRun?: number;
  };
  /** How often a run says that it is alive and looks for a request to stop it, and when it is an orphan. Only tests change it. */
  readonly liveness?: Partial<Liveness>;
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
  // One set of places for the captures of the whole kernel: a run that is going and another that starts share them.
  const captures = deps.limits?.captures ?? CAPTURE_MAX_CONCURRENT;
  const captureLimit = createLimiter(captures);
  const caps = {
    perPage: deps.limits?.aiTasksPerPage ?? AI_MAX_TASKS_PER_PAGE,
    perRun: deps.limits?.aiTasksPerRun ?? AI_MAX_TASKS_PER_RUN,
  };
  const aiAnalyzers = deps.analyzers.filter((analyzer) => analyzer.kind === "ai").length;
  const makeAi = (mode: AiMode) =>
    createAiSession(
      fulfillerFor(deps.ai, mode),
      deps.limits?.aiRequests ?? AI_MAX_CONCURRENT,
      caps,
    );
  const steps = createSteps({
    input,
    analyzers: deps.analyzers.flatMap((analyzer) => (analyzer.kind === "rule" ? [analyzer] : [])),
    aiAnalyzers: deps.analyzers.flatMap((analyzer) => (analyzer.kind === "ai" ? [analyzer] : [])),
    findings: deps.repos.findings,
    annotator: deps.annotator,
    ids: deps.ids,
  });

  /** The runs and the retries that are going: a run that is going cannot be made again, nor made again twice. */
  const active = new Set<RunId>();
  /** The projects that have a login window open. */
  const openLogins = new Set<ProjectId>();
  /** How to stop each piece of work that this process is making. */
  const stoppers = new Map<RunId, () => void>();
  const liveness: Liveness = { ...DEFAULT_LIVENESS, ...deps.liveness };

  /** The handle of a piece of work that has a controller, an event channel and a summary at the end. */
  function startHandle(
    runId: RunId,
    work: (signal: AbortSignalLike, channel: EventChannel, stop: () => void) => Promise<RunSummary>,
  ): RunHandle {
    const controller = new AbortController();
    const channel = createEventChannel();
    const stop = (): void => controller.abort();
    active.add(runId);
    stoppers.set(runId, stop);
    // The place of the run is given back when its end is told, not after the summary: whoever hears `run_finished` may
    // already ask for something that needs the run to be over (a capture made again, an ignore). By then it is saved.
    const watched: EventChannel = {
      ...channel,
      emit: (event) => {
        if (event.type === "run_finished") {
          active.delete(runId);
          stoppers.delete(runId);
        }
        channel.emit(event);
      },
    };
    const done = work(controller.signal, watched, stop).finally(() => {
      active.delete(runId);
      stoppers.delete(runId);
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
  }

  return {
    analyze(candidate) {
      // The plan comes from outside. A bad one is refused before the run has an id, so no run exists to be left behind.
      const plan = parseOrThrow(analysisPlanSchema, candidate, { what: "analysis plan" });
      const ai = makeAi(plan.ai);
      const runId = deps.ids.runId();
      return startHandle(runId, (signal, channel, stop) =>
        executeRun({
          plan,
          runId,
          entry: deps.entry,
          repos: deps.repos,
          steps,
          ai,
          clock: deps.clock,
          signal,
          events: channel,
          concurrency: captures,
          limit: captureLimit,
          liveness,
          stop,
        }),
      );
    },
    retryCapture(runId, url, viewport) {
      if (active.has(runId)) {
        const channel = createEventChannel();
        channel.close();
        const done = Promise.reject(
          new FlawDotError("INVALID_INPUT", "That analysis is still going on."),
        ) as Promise<RunSummary>;
        done.catch(nothing);
        return { runId, events: channel.events, cancel: async () => undefined, done };
      }
      return startHandle(runId, (signal, channel, stop) =>
        executeRetry({
          runId,
          url,
          viewport,
          repos: deps.repos,
          steps,
          makeAi,
          clock: deps.clock,
          signal,
          events: channel,
          concurrency: captures,
          limit: captureLimit,
          liveness,
          stop,
        }),
      );
    },
    cancelRun: (runId) =>
      cancelRun(
        { repos: deps.repos, clock: deps.clock, liveness, stopHere: (id) => stoppers.get(id) },
        runId,
      ),
    login: (address, signal) =>
      login(
        { login: deps.login, repos: deps.repos, open: openLogins },
        address,
        signal ?? new AbortController().signal,
      ),
    forgetLogin: async (projectId) => {
      const id = parseOrThrow(projectIdSchema, projectId, { what: "project id" });
      if (openLogins.has(id)) {
        throw new FlawDotError(
          "INVALID_INPUT",
          "A login window for this site is open: finish it, or close it, first.",
        );
      }
      try {
        await deps.sessions.clearSession(id);
      } catch (error) {
        throw error instanceof FlawDotError
          ? error
          : new FlawDotError("INTERNAL", "The saved login could not be forgotten.", {
              cause: error,
            });
      }
    },
    discover: async (input, opts, signal, onProgress) => {
      try {
        return await deps.discovery.discover(
          input,
          onProgress === undefined || opts.onProgress !== undefined
            ? opts
            : { ...opts, onProgress },
          signal ?? new AbortController().signal,
        );
      } catch (error) {
        throw error instanceof FlawDotError
          ? error
          : new FlawDotError("INTERNAL", "The pages of the site could not be searched.", {
              cause: error,
            });
      }
    },
    estimate: (plan) =>
      planEstimate(
        parseOrThrow(analysisPlanSchema, plan, { what: "analysis plan" }),
        caps,
        aiAnalyzers,
      ),
    report: (runId) =>
      loadReport(deps.repos, runId, {
        liveness: { now: deps.clock.now(), orphanAfterMs: liveness.orphanAfterMs },
      }),
    history: (projectId, options) => loadHistory(deps.repos, projectId, options),
    setFindingState: (input) =>
      setFindingState(
        {
          repos: deps.repos,
          annotator: deps.annotator,
          clock: deps.clock,
          isActive: (id) => active.has(id),
        },
        input,
      ),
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
