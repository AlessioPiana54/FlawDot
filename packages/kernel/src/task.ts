import {
  FlawDotError,
  type AbortSignalLike,
  type Capture,
  type CaptureLimits,
  type CaptureOutcome,
  type Category,
  type Finding,
  type FindingState,
  type FlawDotErrorShape,
  type PageTarget,
  type ProgressEvent,
  type ProjectId,
  type ReportLanguage,
  type RunId,
  type Viewport,
} from "@flawdot/core-model";
import type { AiSession } from "./ai-session.js";

/** What every task of a run shares, and nothing a task changes: it can be read from many tasks at the same time. */
export interface RunContext {
  readonly runId: RunId;
  readonly projectId: ProjectId;
  readonly language: ReportLanguage;
  readonly limits: CaptureLimits;
  /** The "ignore" states of the project, by fingerprint, as they were when the run started. */
  readonly states: ReadonlyMap<string, FindingState>;
  /**
   * Reads the states again: an ignore that the user made while the run was going counts for the pages that come after it.
   * Without it a task uses `states`.
   */
  readonly refreshStates?: () => Promise<ReadonlyMap<string, FindingState>>;
  readonly signal: AbortSignalLike;
  /** The AI of this run: its fulfiller, its limit on the requests and what is known of the key. */
  readonly ai: AiSession;
  emit(event: ProgressEvent): void;
}

/** Something that went wrong in a page that was captured: the capture stays, the part that failed is left out. */
export interface AnalysisProblem {
  readonly analyzer: string;
  readonly error: FlawDotErrorShape;
  /** A key: the problem is told once for the run under it, by the first page that gets to say it. */
  readonly once?: string;
}

/** What one page at one viewport gathers on its way through the steps. It belongs to that one task. */
export interface TaskState {
  readonly target: PageTarget;
  readonly viewport: Viewport;
  capture?: Capture;
  /** All the findings of the page, the ignored ones too. */
  findings: Finding[];
  /** The ones that are not ignored, numbered. These are the findings that count and that are drawn. */
  visible: Finding[];
  analyzed: Category[];
  /** The categories that an analyzer of the AI judged not to apply to this page. Never also in `analyzed`. */
  notApplicable: Category[];
  needsReview: number;
  /** The rules of axe by mark, for every mark that a rule found, also those that did not get a finding. */
  ruleMarks: Map<number, Set<string>>;
  problems: AnalysisProblem[];
  /** The prompt version of each AI analyzer that was asked about this page, by analyzer id. */
  promptVersions: Record<string, string>;
  /** The visible name of the element of each finding, by mark as text: set when the findings are numbered. */
  names: Record<string, string>;
  annotatedPath: string | null;
  /** The user cancelled while the AI was busy (or before it started): the page is kept, without the findings of the AI. */
  aiCut?: true;
  /** This capture is made again: the findings of the first attempt are removed when the new ones are saved. */
  readonly replacing?: true;
}

/** Where an event of a task happens: the run, the page and the viewport. */
export const locate = (task: TaskState, runId: RunId) =>
  ({ runId, url: task.target.url, viewport: task.viewport.name }) as const;

/** The capture of a task, which every step after the first needs. A step that runs without it is a mistake in the order of the steps. */
export function capturedOf(task: TaskState): Capture {
  if (task.capture === undefined) {
    throw new FlawDotError("INTERNAL", "A step ran before the page was captured.");
  }
  return task.capture;
}

export const newTask = (
  target: PageTarget,
  viewport: Viewport,
  options: { readonly replacing?: boolean } = {},
): TaskState => ({
  target,
  viewport,
  ...(options.replacing === true ? { replacing: true as const } : {}),
  findings: [],
  visible: [],
  analyzed: [],
  notApplicable: [],
  needsReview: 0,
  ruleMarks: new Map(),
  problems: [],
  promptVersions: {},
  names: {},
  annotatedPath: null,
});

/**
 * One step of a task. The steps are an ordered list that is set up in one place, so a step can be added without touching
 * the others. A step that is `interruptible` is the part that waits for a browser: a
 * cancel stops the task before it and right after it. Once the findings start to be saved the task goes to the end,
 * because a cancelled task must not leave findings behind.
 */
export interface Step {
  readonly name: string;
  readonly interruptible?: boolean;
  run(task: TaskState, ctx: RunContext): Promise<void>;
}

export type TaskResult =
  | {
      readonly kind: "done";
      readonly outcome: Extract<CaptureOutcome, { status: "done" }>;
      /** What the run keeps of `TaskState.promptVersions`: set only when an AI analyzer was asked. */
      readonly promptVersions?: Readonly<Record<string, string>>;
      /** The user cancelled before the AI was done with this page: it is kept with the rules only, and the run is cancelled. */
      readonly aiCut?: true;
    }
  | { readonly kind: "failed"; readonly outcome: Extract<CaptureOutcome, { status: "failed" }> }
  | { readonly kind: "cancelled" };
