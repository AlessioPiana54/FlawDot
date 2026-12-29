import type { ProgressEvent, ViewportName } from "@flawdot/core-model";

/** Where one capture of a page at a viewport is. */
export type CellPhase = "waiting" | "capture" | "rules" | "ai" | "done" | "failed";

export interface Cell {
  readonly url: string;
  readonly viewport: ViewportName;
  readonly phase: CellPhase;
  /** For a capture that is done: how many problems it has. */
  readonly findings: number | null;
  /** For a capture that is done: what its AI checks cost on the key of the person, in dollars; null when nothing was priced. */
  readonly costUsd: number | null;
  /** For a capture that failed: what the server said. */
  readonly error: {
    readonly code: string;
    readonly message: string;
    readonly retryable: boolean;
  } | null;
  /** The analyzers that failed on a capture that was made: its picture is kept, its scores are not complete. */
  readonly analysisFailures: readonly string[];
}

export interface Progress {
  /** How many captures the run will make, once the run says so. */
  readonly total: number | null;
  /** In the order that the pages and the viewports were first seen (or given). */
  readonly cells: readonly Cell[];
  /** How the run ended; null while it goes. */
  readonly finished: "completed" | "cancelled" | "partial" | null;
}

const emptyCell = (url: string, viewport: ViewportName): Cell => ({
  url,
  viewport,
  phase: "waiting",
  findings: null,
  costUsd: null,
  error: null,
  analysisFailures: [],
});

/** The table before any event: the rows that are already known, all waiting. */
export function seedProgress(
  pages: readonly string[] = [],
  viewports: readonly ViewportName[] = [],
): Progress {
  return {
    total: pages.length * viewports.length || null,
    cells: pages.flatMap((url) => viewports.map((viewport) => emptyCell(url, viewport))),
    finished: null,
  };
}

function update(
  progress: Progress,
  url: string,
  viewport: ViewportName,
  change: (cell: Cell) => Cell,
): Progress {
  const at = progress.cells.findIndex((cell) => cell.url === url && cell.viewport === viewport);
  if (at === -1)
    return { ...progress, cells: [...progress.cells, change(emptyCell(url, viewport))] };
  return {
    ...progress,
    cells: progress.cells.map((cell, index) => (index === at ? change(cell) : cell)),
  };
}

/**
 * What one event of the run changes. An event is about one page at one viewport and says so, so the events of two pages that
 * are going at the same time can be mixed in any order: nothing here depends on what came just before.
 */
export function applyEvent(progress: Progress, event: ProgressEvent): Progress {
  switch (event.type) {
    case "run_started":
      // A capture that is made again is a run of one: the table stays, and only the first run says how many there are.
      return progress.total === null || progress.cells.length === 0
        ? { ...progress, total: event.total }
        : { ...progress, finished: null };
    case "phase":
      return update(progress, event.url, event.viewport, (cell) => ({
        ...cell,
        phase: event.phase === "done" ? "done" : event.phase,
        error: null,
      }));
    case "capture_done":
      return update(progress, event.url, event.viewport, (cell) => ({
        ...cell,
        phase: "done",
        findings: event.findings,
        costUsd: event.costUsd,
        error: null,
      }));
    case "capture_failed":
      return update(progress, event.url, event.viewport, (cell) => ({
        ...cell,
        phase: "failed",
        error: event.error,
      }));
    case "analysis_failed":
      return update(progress, event.url, event.viewport, (cell) => ({
        ...cell,
        analysisFailures: cell.analysisFailures.includes(event.analyzer)
          ? cell.analysisFailures
          : [...cell.analysisFailures, event.analyzer],
      }));
    case "run_finished":
      return { ...progress, finished: event.status };
  }
}

export interface Summary {
  readonly done: number;
  readonly failed: number;
  readonly total: number;
}

export function summarize(progress: Progress): Summary {
  return {
    done: progress.cells.filter((cell) => cell.phase === "done").length,
    failed: progress.cells.filter((cell) => cell.phase === "failed").length,
    total: Math.max(progress.total ?? 0, progress.cells.length),
  };
}

/** What the AI checks of the captures that are done have cost so far, in dollars; null when no capture priced anything. */
export function spentUsd(progress: Progress): number | null {
  const priced = progress.cells.flatMap((cell) => (cell.costUsd === null ? [] : [cell.costUsd]));
  return priced.length === 0 ? null : priced.reduce((sum, usd) => sum + usd, 0);
}

/** The distinct pages and viewports of the table, in the order they were first seen. */
export function axes(progress: Progress): { pages: string[]; viewports: ViewportName[] } {
  return {
    pages: [...new Set(progress.cells.map((cell) => cell.url))],
    viewports: [...new Set(progress.cells.map((cell) => cell.viewport))],
  };
}
