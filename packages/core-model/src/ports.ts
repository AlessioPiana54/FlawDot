// Ports towards the outside world (dependency inversion): the kernel and the plugins use them, adapters implement
// them. They stay whole: each module that uses one narrows it with `Pick<>` to what it needs. The contract tests
// that every adapter of a port must pass are in `@flawdot/test-support`; each adapter runs them in its own tests.
import type { AiAnalysisRequest } from "./ai-request.js";
import type {
  Capture,
  CaptureOutcome,
  Project,
  ReportLanguage,
  Run,
  ViewportName,
} from "./domain.js";
import type { Finding, FindingState } from "./finding.js";
import type { FindingId, ProjectId, RunId } from "./ids.js";
import type { AiAnalysisResponse } from "./schemas.js";
import type { SessionState } from "./session.js";
import type { Settings } from "./settings.js";

/**
 * What core-model needs from an `AbortSignal`. core-model is built without DOM or Node types, so it cannot name
 * the real one; the real one has this shape, so the kernel passes its signals as they are. The methods of the
 * interfaces that take it are written as methods, so an adapter may still declare its parameter as `AbortSignal`.
 */
export interface AbortSignalLike {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

/**
 * A page as a browser drew it, after its scripts ran: what discovery reads when the links of a site are built with
 * JavaScript and the text of the page has none.
 */
export interface RenderedPage {
  /**
   * The `href` of every `<a>` and `<area>` of the drawn page, in the order of the document (the open shadow roots too), as the
   * browser resolves them (a `<base>` counts, and so does where a script moved the address). They are NOT filtered:
   * `javascript:`, `mailto:`, other origins and addresses with a password are for the reader to judge.
   */
  readonly links: readonly string[];
  /** Where the page ended, after redirects and after the scripts moved it. It is not checked to be on the origin. */
  readonly finalUrl: string;
  /** The drawn page as HTML, left out when it is larger than 1 000 000 characters. */
  readonly html?: string;
}

/**
 * Reads a page the way a visitor sees it, in a browser. One call is one page: a GET navigation that never leaves the
 * origin of `url` (a redirect or a script that goes elsewhere is stopped), that takes at most 10 s and that stops when
 * `signal` aborts. It does not click, fill a form or answer a banner. Rejects with a `FlawDotError`: CANCELLED, TIMEOUT,
 * UNREACHABLE, INVALID_INPUT (not a page, or an error status), LOGIN_REQUIRED, INTERNAL (no browser).
 */
export interface RenderedLinks {
  get(url: string, signal: AbortSignalLike): Promise<RenderedPage>;
}

/** Time comes in through this port so tests can freeze it. */
export interface Clock {
  now(): Date;
}

/** ULIDs, sortable by creation time. A fake generator in tests makes every id predictable. */
export interface IdGenerator {
  runId(): RunId;
  findingId(): FindingId;
}

/** One project per site (a host name, or `localhost-<port>`). */
export interface ProjectRepository {
  getOrCreate(origin: string): Promise<Project>;
  list(): Promise<Project[]>;
}

export interface RunRepository {
  save(run: Run): Promise<void>;
  get(id: RunId): Promise<Run>;
  /**
   * The newest run of the project that is `completed`, optionally older than `before`. The comparison with the
   * previous analysis uses only completed runs, so the name says it.
   */
  latestCompleted(projectId: ProjectId, before?: RunId): Promise<Run | null>;
  list(projectId: ProjectId): Promise<Run[]>;
  /**
   * Says that the process of a run is alive, and, with `captures`, keeps what the run has captured so far (so a run that
   * is left running by a process that dies still has its finished captures). True when the run is going and was written;
   * false, and nothing written, when the run is over or does not exist: the process that beats learns that someone ended
   * its run. It rewrites only the beat and the captures, never the rest of the run.
   *
   * With `ifBeatBefore` the beat is written only if the run has none, or its beat is older than that time: it is how a
   * process takes a run that nobody makes. Of two processes that take the same run at once, one gets true and the other
   * false (the run is alive now), because the check and the write are one step.
   */
  heartbeat(
    runId: RunId,
    at: Date,
    captures?: readonly CaptureOutcome[],
    ifBeatBefore?: Date,
  ): Promise<boolean>;
  /**
   * Asks the process that makes the run to stop it, from any process that shares the repository. True when the request is
   * recorded (a run that is going; asking twice is the same request); false when the run is over, with nothing recorded.
   * A run that does not exist is INVALID_INPUT. The request is taken away when the run is saved as over.
   */
  requestCancel(runId: RunId): Promise<boolean>;
  /** Whether a stop was asked for the run and the run is still going. False for a run that does not exist. */
  cancelRequested(runId: RunId): Promise<boolean>;
  /**
   * Saves `run` only if the stored run is still "running": the way to close a run whose process is gone without
   * overwriting the end that a process that is alive may be saving at the same moment. True when it was saved. False
   * when the run is over or does not exist. A run under another project is INVALID_INPUT, as in `save`.
   */
  saveIfRunning(run: Run): Promise<boolean>;
}

export interface FindingRepository {
  /** Saves findings; one that is already saved (same id) is replaced, which is how new circle numbers are stored. */
  saveAll(findings: readonly Finding[]): Promise<void>;
  byRun(id: RunId): Promise<Finding[]>;
  /**
   * Removes the findings of one page at one viewport of a run: what a capture that is made again replaces. Nothing is an
   * error (no findings, a run that is not there), and the states of the project are not touched.
   */
  deleteByCapture(runId: RunId, pageUrl: string, viewport: ViewportName): Promise<void>;
  /** "Ignore" is tied to the project and the fingerprint, not to one finding, so it holds in later runs too. */
  setState(projectId: ProjectId, fingerprint: string, state: FindingState): Promise<void>;
  /** Keyed by fingerprint. */
  states(projectId: ProjectId): Promise<ReadonlyMap<string, FindingState>>;
}

export interface SettingsRepository {
  get(): Promise<Settings>;
  /** Replaces the fields in `patch` (a field is replaced as a whole) and gives back the settings now in force. */
  update(patch: Partial<Settings>): Promise<Settings>;
}

/** The API key of the user. It never leaves this port towards logs or errors. */
export interface SecretStore {
  getApiKey(): Promise<string | null>;
  setApiKey(key: string): Promise<void>;
  clearApiKey(): Promise<void>;
}

/**
 * The 32-byte key that seals the saved logins of the user, one per FlawDot home, made the first time a login is saved.
 * It is not the API key: another entry, another format. Every failure of the store that holds it is a `FlawDotError`
 * with the code `INTERNAL` and a fixed message (no path, no value, no text of the system).
 */
export interface KeyVault {
  /** The key, or `null` when there is none (or what is stored is not a key). Rejects when the store cannot answer. */
  get(): Promise<Uint8Array | null>;
  /** The key, made and kept if there was none. Two callers, in one process or in two, get the same key. */
  getOrCreate(): Promise<Uint8Array>;
  /** Removes the key. A login that was sealed with it can no longer be read: the user logs in again. */
  clear(): Promise<void>;
}

/**
 * What the annotator reads of a capture: where the picture is and which page and viewport it shows. A whole `Capture`
 * fits, and so does one built from a saved run, which is how a picture is drawn again after a problem is ignored.
 */
export type AnnotatorCapture = Pick<Capture, "runId" | "page" | "viewport" | "screenshot">;

/** Draws the numbered circles on the screenshot. Findings that are ignored or have no number get no circle. */
export interface Annotator {
  /** `options.language` is the language of the legend (English if not given): the language of the report. */
  annotate(
    capture: AnnotatorCapture,
    findings: readonly Finding[],
    options?: { readonly language?: ReportLanguage },
  ): Promise<{ path: string }>;
}

/**
 * Where files go. It only hands out paths: whoever makes a file (Playwright, sharp) writes it there. It is a port
 * of core-model, and not of the storage module, because capture, annotation, exporters and the web server all use it.
 *
 * `name` is a base name with no extension: the store adds the one of the kind ("png", "marked.png", "annotated.png",
 * "tile.png"). So the screenshot, the marked screenshot and the annotated one of a page share one `name`, and a caller
 * never has to know how a store spells an extension. A tile has the name of its page with the number of the tile
 * added ("<name>__t3"), so the tiles of a page are told apart by the name and not by a second argument.
 *
 * The exception is `export`: only the exporter knows the format, so its `name` carries the extension ("report.pdf").
 * A store makes the folder of the path it hands out and refuses a name that could lead out of it, by throwing a
 * `FlawDotError` with the code `INVALID_INPUT`.
 */
export interface ArtifactStore {
  pathFor(
    runId: RunId,
    kind: "screenshot" | "marked" | "annotated" | "export" | "tile",
    name: string,
  ): string;
  /** Where the saved login session of a project lives. */
  sessionPath(projectId: ProjectId): string;
  clearSession(projectId: ProjectId): Promise<void>;
  /**
   * Saves the login of a project, replacing the one that was there. The file is private to the user, is sealed with the
   * key of a `KeyVault` (what is in it is not readable without that key), and is never written half: a reader sees the
   * old login or the new one. A state that is not valid is refused and nothing is written. Every
   * error has a fixed message that names no path and no value.
   */
  saveSession(projectId: ProjectId, state: SessionState): Promise<void>;
  /**
   * The saved login of a project, or `null` when there is none. A file that cannot be read as a login says so with
   * `INVALID_INPUT` and a fixed message ("log in again"); a login that is saved over it replaces it.
   */
  loadSession(projectId: ProjectId): Promise<SessionState | null>;
}

/**
 * A browser that the user drives to log in to a site by hand: nothing is typed by FlawDot and no password passes through
 * it, only what the browser keeps (cookies and local storage) is saved, for the site of `url` alone.
 */
export interface LoginSession {
  /**
   * Opens a visible browser on `url` and resolves when the user closes the window, saving what the site kept. `saved` is
   * false when there was nothing to save (the file that was there stays). A cancel rejects with CANCELLED and saves
   * nothing; the end of the time limit saves what there is.
   */
  login(
    target: { readonly url: string; readonly projectId: ProjectId },
    signal: AbortSignalLike,
  ): Promise<{ readonly saved: boolean }>;
}

/**
 * How the MCP mode asks Claude Code to analyze a tile: the request waits in a queue until Claude Code takes it,
 * and the promise settles when `record_findings` brings the answer. Only this side is a port, because it is the
 * only side that `McpFulfiller` needs; taking requests and recording answers belong to the MCP server itself.
 */
export interface McpRequestQueue {
  submit(request: AiAnalysisRequest, signal: AbortSignalLike): Promise<AiAnalysisResponse>;
}
