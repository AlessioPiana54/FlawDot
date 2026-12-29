import {
  FlawDotError,
  captureSchema,
  findingDraftSchema,
  type AbortSignalLike,
  type AiAnalysisRequest,
  type AiAnalyzer,
  type AiAnalyzerId,
  type AiFulfiller,
  type AiFulfillment,
  type AiMode,
  type AnalysisPlan,
  type AnalyzerPlugin,
  type AnalyzerContext,
  type Annotator,
  type AnnotatorCapture,
  type Capture,
  type CaptureContext,
  type Category,
  type FindingDraft,
  type InputPlugin,
  type PageTarget,
  type ProgressEvent,
  type RunId,
  type RuleAnalysis,
  type RuleAnalyzer,
  type Severity,
  type Viewport,
  type ViewportName,
} from "@flawdot/core-model";
import { createInMemoryStorage, type InMemoryStorage } from "@flawdot/storage";
import {
  ManualClock,
  findingId,
  runId,
  sampleAiRequest,
  sampleTiledCapture,
} from "@flawdot/test-support";
import {
  createFlawDot,
  createNoAiFulfiller,
  type FlawDot,
  type FlawDotDeps,
  type RunHandle,
} from "../../src/index.js";

export const ORIGIN = "https://example.com";
export const URL_A = `${ORIGIN}/`;
export const URL_B = `${ORIGIN}/about`;

export const target = (url = URL_A): PageTarget => ({
  url,
  templateKey: new URL(url).pathname,
  templateSize: 1,
});

export function makePlan(overrides: Partial<AnalysisPlan> = {}): AnalysisPlan {
  return {
    projectOrigin: ORIGIN,
    pages: [target()],
    viewports: ["desktop"],
    language: "en",
    ai: { kind: "none" },
    ...overrides,
  };
}

/** Ids that count up, so that a test knows which id is which. They are ULIDs, and there are 1023 of them. */
export function fakeIds() {
  let runs = 0;
  let findings = 0;
  return {
    runId: () => runId((runs += 1)),
    findingId: () => findingId((findings += 1)),
  };
}

export function makeCapture(page: PageTarget, viewport: Viewport, run: RunId): Capture {
  const name = `${viewport.name}${new URL(page.url).pathname.replace(/\W/g, "_")}`;
  return captureSchema.parse({
    runId: run,
    page,
    viewport,
    screenshot: { path: `shots/${name}.png`, width: viewport.width, height: viewport.height },
    marked: { path: `shots/${name}.marked.png` },
    elements: [],
    title: "A page",
    capturedAt: "2026-01-01T00:00:00.000Z",
  });
}

/** What `capture()` does for a page and a viewport. Without an entry it captures, runs the analyzers and returns. */
export interface Behaviour {
  /** `capture()` throws this, as an adapter does for a page that cannot be reached. */
  throws?: unknown;
  /** It waits until the signal is aborted, and then throws what the real capture throws: CANCELLED. */
  hangsUntilAborted?: true;
  /** After the analyzers ran, and before it returns: a test cancels here, or makes the capture fail. */
  afterAnalysis?: () => void;
  /** It does not call `onLive`: an input that forgot the analyzers. */
  skipsLive?: true;
  /** The page is cut into two tiles and has three elements, the marks 1 to 3 (what the AI is asked about). */
  tiled?: true;
  /** It waits for this before it goes on, and stops waiting when the signal is aborted: a test holds a capture here. */
  gate?: Promise<void>;
}

export interface CaptureCall {
  target: PageTarget;
  viewport: Viewport;
  ctx: CaptureContext;
  signal: AbortSignalLike;
  live: unknown;
}

const keyOf = (url: string, viewport: ViewportName): string => `${viewport} ${url}`;
export const forPage = (url: string, viewport: ViewportName = "desktop"): string =>
  keyOf(url, viewport);

/**
 * An input that behaves like the capture module where it matters to the kernel: the analyzers run inside `onLive`,
 * before it returns, and an error from `onLive` ends the capture. `peak()` is the most captures that were going at
 * the same time.
 */
export function fakeInput(script: Record<string, Behaviour> = {}) {
  const calls: CaptureCall[] = [];
  let active = 0;
  let peak = 0;
  const input: Pick<InputPlugin, "id" | "capture"> = {
    id: "url",
    capture: async (page, viewport, ctx, signal, onLive) => {
      const behaviour = script[keyOf(page.url, viewport.name)] ?? {};
      const live = { page: {}, boxOf: async () => null };
      calls.push({ target: page, viewport, ctx, signal, live });
      active += 1;
      peak = Math.max(peak, active);
      try {
        if (behaviour.gate !== undefined) {
          await Promise.race([
            behaviour.gate,
            new Promise<void>((resolve) => {
              if (signal.aborted) resolve();
              signal.addEventListener("abort", () => resolve(), { once: true });
            }),
          ]);
          if (signal.aborted) throw new FlawDotError("CANCELLED", "The capture was cancelled.");
        }
        if (behaviour.throws !== undefined) throw behaviour.throws;
        if (behaviour.hangsUntilAborted) {
          await new Promise<void>((resolve) => {
            if (signal.aborted) resolve();
            signal.addEventListener("abort", () => resolve(), { once: true });
          });
          throw new FlawDotError("CANCELLED", "The capture was cancelled.");
        }
        const capture = behaviour.tiled
          ? sampleTiledCapture({ runId: ctx.runId, page, viewport })
          : makeCapture(page, viewport, ctx.runId);
        if (!behaviour.skipsLive) await onLive?.(live, capture);
        behaviour.afterAnalysis?.();
        return capture;
      } finally {
        active -= 1;
      }
    },
  };
  return { input, calls, peak: () => peak };
}

export const draft = (overrides: Record<string, unknown> = {}): FindingDraft =>
  findingDraftSchema.parse({
    category: "accessibility",
    severity: "critical",
    ruleKey: "color-contrast",
    title: "Low contrast",
    explanation: "Why",
    fix: "Fix",
    evidence: null,
    principle: { code: null, label: "axe rule" },
    source: { kind: "rule", engine: "axe-core", ruleId: "color-contrast" },
    location: {
      kind: "element",
      mark: 1,
      selector: "#e1",
      box: { x: 0, y: 0, width: 10, height: 10 },
      count: 1,
    },
    ...overrides,
  });

/** A finding on an element, at height `y`: the numbers follow the severity, then the height. */
export const elementDraft = (mark: number, severity: Severity, y = mark * 100): FindingDraft =>
  draft({
    severity,
    ruleKey: `rule-${String(mark)}`,
    location: {
      kind: "element",
      mark,
      selector: `#e${String(mark)}`,
      box: { x: 0, y, width: 10, height: 10 },
      count: 1,
    },
  });

export const pageDraft = (): FindingDraft =>
  draft({ ruleKey: "document-title", location: { kind: "page" } });

export interface AnalyzerCall {
  capture: Capture;
  ctx: AnalyzerContext;
  signal: AbortSignalLike;
}

export function fakeAnalyzer(
  result: (call: AnalyzerCall) => Promise<RuleAnalysis> | RuleAnalysis = () => ({
    drafts: [draft()],
    needsReview: 0,
  }),
  category: Category = "accessibility",
) {
  const calls: AnalyzerCall[] = [];
  const analyzer: RuleAnalyzer = {
    kind: "rule",
    id: "accessibility-wcag",
    category,
    analyze: async (capture, ctx, signal) => {
      const call = { capture, ctx, signal };
      calls.push(call);
      return result(call);
    },
  };
  return { analyzer, calls };
}

export interface FakeAiAnalyzerOptions {
  /** How many requests it asks for each page. By default one for each tile of the capture. */
  requests?: number;
  /** The rule keys that it states. */
  ruleKeys?: string[];
}

/** An analyzer of the AI that asks one question for each tile. What it asks is only a question: it knows no pack. */
export function fakeAiAnalyzer(
  id: AiAnalyzerId,
  category: Category,
  options: FakeAiAnalyzerOptions = {},
): AiAnalyzer {
  return {
    kind: "ai",
    id,
    category,
    ruleKeys: new Set(options.ruleKeys ?? ["weak-affordance"]),
    buildRequests: (capture) =>
      Array.from({ length: options.requests ?? capture.tiles?.length ?? 1 }, (_, tile) =>
        sampleAiRequest({
          analyzer: id,
          tile,
          requestId: `${id}-${String(tile)}`,
          promptVersion: `${id}@1`,
          runId: capture.runId,
          pageUrl: capture.page.url,
        }),
      ),
    mergeTileDrafts: (perTile) => perTile.flat(),
  };
}

type Answer = AiFulfillment | "not_analyzed";

/** A fulfiller that answers as the script says. It counts the requests and how many were with it at the same time. */
export function scriptedAi(
  mode: AiMode["kind"],
  answer: (request: AiAnalysisRequest, signal: AbortSignalLike) => Promise<Answer> | Answer,
) {
  const requests: AiAnalysisRequest[] = [];
  let active = 0;
  let peak = 0;
  const fulfiller: AiFulfiller = {
    mode,
    fulfill: async (request, signal) => {
      requests.push(request);
      active += 1;
      peak = Math.max(peak, active);
      try {
        return await answer(request, signal);
      } finally {
        active -= 1;
      }
    },
  };
  return { fulfiller, requests, peak: () => peak, factory: () => fulfiller };
}

export const returning = (drafts: FindingDraft[], needsReview = 0) =>
  fakeAnalyzer(() => ({ drafts, needsReview }));

export interface AnnotatorOptions {
  /** Makes the annotator fail with this. */
  fail?: (capture: AnnotatorCapture) => unknown;
  /** Runs when the annotator is called, before it answers. */
  onCall?: () => Promise<void> | void;
}

export function fakeAnnotator(options: AnnotatorOptions = {}) {
  const calls: {
    capture: AnnotatorCapture;
    findings: readonly { id: string; number: number | null }[];
    language: string | undefined;
  }[] = [];
  const annotator: Annotator = {
    annotate: async (capture, findings, annotateOptions) => {
      calls.push({ capture, findings, language: annotateOptions?.language });
      await options.onCall?.();
      const failure = options.fail?.(capture); // a `fail` that gives nothing is a draw that works
      if (failure !== undefined) throw failure;
      return { path: capture.screenshot.path.replace(/\.png$/, ".annotated.png") };
    },
  };
  return { annotator, calls };
}

/** Nobody answers the AI: the AI step stays off, as for a run with the rules only. */
export const noAnswer = (): AiFulfiller => createNoAiFulfiller();

export interface KernelOptions {
  /** Who answers the AI for the mode of a plan. By default nobody does. */
  ai?: (mode: AiMode) => AiFulfiller;
  /** Analyzers of the AI, given to the kernel next to the rule analyzers. */
  aiAnalyzers?: AiAnalyzer[];
  input?: ReturnType<typeof fakeInput>;
  analyzers?: ReturnType<typeof fakeAnalyzer>[];
  /** Analyzers of other kinds, given to the kernel next to the rule analyzers. */
  extraAnalyzers?: AnalyzerPlugin[];
  annotator?: ReturnType<typeof fakeAnnotator>;
  entry?: "web" | "mcp";
  /** Wraps the storage, to change or watch what the kernel calls. */
  wrap?: (storage: InMemoryStorage) => InMemoryStorage;
  /**
   * The limits of the kernel. Without this the kernel captures one page at a time, which is what the tests of a single
   * task expect (the events of two pages that go together interleave); a test of the scheduler asks for more. An empty
   * object is the kernel as it comes: its own limits.
   */
  limits?: FlawDotDeps["limits"];
  /** The discovery of the kernel; by default one that finds nothing. */
  discovery?: FlawDotDeps["discovery"];
  /** Where the saved logins are forgotten; by default a store that has none. */
  sessions?: FlawDotDeps["sessions"];
  /** The login by hand of the kernel; by default one that nobody can use. */
  login?: FlawDotDeps["login"];
  /** The beat and the look of a run: tests make them fast. */
  liveness?: FlawDotDeps["liveness"];
  /** Another analysis on the same storage, clock and ids as an earlier kernel. */
  over?: { storage: InMemoryStorage; clock: ManualClock; ids: ReturnType<typeof fakeIds> };
}

export function makeKernel(options: KernelOptions = {}) {
  const clock = options.over?.clock ?? new ManualClock();
  const storage = options.over?.storage ?? createInMemoryStorage({ clock });
  const ids = options.over?.ids ?? fakeIds();
  const input = options.input ?? fakeInput();
  const analyzers = options.analyzers ?? [fakeAnalyzer()];
  const annotator = options.annotator ?? fakeAnnotator();
  const kernel: FlawDot = createFlawDot({
    entry: options.entry ?? "web",
    inputs: [input.input],
    analyzers: [
      ...analyzers.map((a) => a.analyzer),
      ...(options.aiAnalyzers ?? []),
      ...(options.extraAnalyzers ?? []),
    ],
    repos: options.wrap?.(storage) ?? storage,
    annotator: annotator.annotator,
    clock,
    ids,
    ai: options.ai ?? noAnswer,
    limits: options.limits ?? { captures: 1 },
    ...(options.liveness === undefined ? {} : { liveness: options.liveness }),
    login: options.login ?? { login: () => Promise.reject(new Error("no login here")) },
    sessions: options.sessions ?? { clearSession: () => Promise.resolve() },
    discovery: options.discovery ?? {
      discover: () => Promise.reject(new Error("no discovery here")),
    },
  });
  return { kernel, storage, clock, ids, input, analyzers, annotator };
}

export async function collect(handle: RunHandle): Promise<ProgressEvent[]> {
  const events: ProgressEvent[] = [];
  for await (const event of handle.events) {
    events.push(event);
  }
  return events;
}

export const typesOf = (events: readonly ProgressEvent[]): string[] =>
  events.map((event) => (event.type === "phase" ? `phase:${event.phase}` : event.type));
