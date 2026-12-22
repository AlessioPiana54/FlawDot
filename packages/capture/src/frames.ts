import {
  FlawDotError,
  SELECTOR_FRAME_SEPARATOR,
  SELECTOR_MAX,
  parseSelectorPath,
  type AbortSignalLike,
} from "@flawdot/core-model";
import {
  childOrigin,
  childRegion,
  childScale,
  placeElements,
  type Point,
  type Region,
  type Scale,
} from "./frame-geometry.js";
import { createGuard } from "./guard.js";
import type { CollectArgument } from "./in-page/collect.js";
import { RAW_MAX, VISIT_TOTAL_MAX, isRecord, parseFrames, parseRawPage } from "./raw.js";
import type { RawElement, RawFrame } from "./set-of-marks.js";

// The elements in the iframes of a page. Each iframe is a document of its own, read by the same script as the page
// (`collectCandidates`), by Playwright from outside: a script in the page cannot enter an iframe of another site, and
// Playwright can. What one iframe says is checked, moved to where it is in the page, and put together with the rest;
// the walk is in document order inside each document, and the elements of an iframe come after the ones of the page
// that holds it: the number of a circle follows the reading order of the picture, not this order, which only breaks a
// tie and decides who is dropped first when there is no room for all.
//
// An iframe that cannot be read is skipped, never the cause of a failure: it may be gone, it may be a page of someone
// else that does not answer. Only the capture being cancelled stops the walk.

/** The most iframes read in a page, how many iframes deep, and the time for one and for all of them. */
export const FRAMES_MAX = 20;
export const FRAME_DEPTH_MAX = 3;
export const FRAME_MS = 5_000;
export const FRAMES_TOTAL_MS = 20_000;

export interface FrameLimits {
  framesMax: number;
  depthMax: number;
  frameMs: number;
  totalMs: number;
}

/**
 * A document that can be read, as far as this walk needs to know: the browser is behind it, and a test puts a made-up
 * document there. `child` finds the iframe that is at the end of `selectors` (the selectors of a chain of shadow roots,
 * the last one the `<iframe>`) in this document.
 */
export interface FrameReader {
  child(selectors: readonly string[]): Promise<FrameReader | null>;
  /** Stops what moves in the document and scrolls it to the top, so that its boxes do not change under the picture. */
  prepare(): Promise<void>;
  collect(argument: CollectArgument): Promise<unknown>;
}

/** The page that was read: its iframes, and what its own read used of the budget that all the documents share. */
export interface TopRead {
  reader: FrameReader;
  frames: readonly RawFrame[];
  /** How many iframes the page saw: at least as many as `frames`. */
  total: number;
  /** How many elements the page looked at, and how many it reported. */
  visited: number;
  rawCount: number;
  /** The part of the page that is in the picture. */
  cut: { width: number; height: number };
}

export interface FramesRead {
  /** The elements of the iframes, in the coordinates of the page, in the order of the document. */
  elements: RawElement[];
  /** The iframes that the picture shows, and how many of them were read. */
  found: number;
  read: number;
  /** True when an iframe stopped at its limit, or one was not read because the budget of the scan was spent. */
  scanStopped: boolean;
}

interface Walk {
  elements: RawElement[];
  found: number;
  read: number;
  scanStopped: boolean;
  rawLeft: number;
  visitLeft: number;
  domOffset: number;
}

interface Deps {
  url: string;
  signal: AbortSignalLike;
  limits?: Partial<FrameLimits>;
  now?: () => number;
}

const isCancelled = (error: unknown, signal: AbortSignalLike): boolean =>
  signal.aborted || (error instanceof FlawDotError && error.code === "CANCELLED");

/** The selectors that lead to an iframe in its document: one, or the chain of shadow hosts and then the iframe. */
function stepsOf(selector: string): string[] {
  const path = parseSelectorPath(selector);
  const only = path.length === 1 ? path[0] : undefined;
  if (only === undefined) return [];
  return typeof only === "string" ? [only] : [...only];
}

export async function readFrames(top: TopRead, deps: Deps): Promise<FramesRead> {
  const limits: FrameLimits = {
    framesMax: FRAMES_MAX,
    depthMax: FRAME_DEPTH_MAX,
    frameMs: FRAME_MS,
    totalMs: FRAMES_TOTAL_MS,
    ...deps.limits,
  };
  const now = deps.now ?? Date.now;
  const started = now();
  const walk: Walk = {
    elements: [],
    found: 0,
    read: 0,
    scanStopped: false,
    rawLeft: RAW_MAX - top.rawCount,
    visitLeft: VISIT_TOTAL_MAX - top.visited,
    domOffset: top.visited,
  };

  const visit = async (
    reader: FrameReader,
    listed: readonly RawFrame[],
    total: number,
    depth: number,
    origin: Point,
    scale: Scale,
    region: Region,
    prefix: string,
  ): Promise<void> => {
    walk.found += total;
    for (const frame of listed) {
      const inside = childOrigin(origin, scale, frame);
      const shown = childRegion(region, inside, scale, frame);
      if (shown === null) {
        walk.found -= 1; // the picture does not show it: it is not one that was left out
        continue;
      }
      if (depth >= limits.depthMax || walk.read >= limits.framesMax) continue;
      if (walk.rawLeft <= 0 || walk.visitLeft <= 0) {
        walk.scanStopped = true;
        continue;
      }
      const remaining = limits.totalMs - (now() - started);
      if (remaining <= 0) continue;
      const framePrefix = `${prefix}${frame.selector}${SELECTOR_FRAME_SEPARATOR}`;
      const room = SELECTOR_MAX - framePrefix.length;
      const steps = stepsOf(frame.selector);
      if (room <= 0 || steps.length === 0) continue;

      let child: FrameReader;
      let result: unknown;
      try {
        const guard = createGuard(deps.url, Math.min(limits.frameMs, remaining), deps.signal);
        const got = await guard(
          (async () => {
            const inner = await reader.child(steps);
            if (inner === null) return null;
            await inner.prepare();
            const raw = await inner.collect({
              max: walk.rawLeft,
              selectorMax: room,
              visitMax: walk.visitLeft,
            });
            return { inner, raw };
          })(),
        );
        if (got === null) continue;
        child = got.inner;
        result = got.raw;
      } catch (error) {
        if (isCancelled(error, deps.signal)) throw error;
        continue; // gone, closed, replaced, too slow: this one is not read, the next one may be
      }

      let page: ReturnType<typeof parseRawPage>;
      try {
        page = parseRawPage(result);
      } catch {
        continue; // the script did not answer as written
      }
      const said = parseFrames(result);
      walk.read += 1;
      walk.elements.push(
        ...placeElements(page.elements, {
          prefix: framePrefix,
          origin: inside,
          scale: childScale(scale, frame),
          region: shown,
          domOffset: walk.domOffset,
        }),
      );
      walk.rawLeft -= page.elements.length;
      walk.visitLeft -= said.visited;
      walk.domOffset += said.visited;
      if (isRecord(result) && result["reachedMax"] === true) walk.scanStopped = true;
      await visit(
        child,
        said.frames,
        said.total,
        depth + 1,
        inside,
        childScale(scale, frame),
        shown,
        framePrefix,
      );
    }
  };

  if (top.total > 0) {
    await visit(
      top.reader,
      top.frames,
      top.total,
      0,
      { x: 0, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 0, width: top.cut.width, height: top.cut.height },
      "",
    );
  }
  return {
    elements: walk.elements,
    found: walk.found,
    read: walk.read,
    scanStopped: walk.scanStopped,
  };
}

/** How many times what depends on the iframes is done, at most, when they change while it is done. */
export const FRAME_READ_ROUNDS = 3;

/**
 * `run`, and once more (up to `FRAME_READ_ROUNDS` times in all) when an iframe was attached, replaced or removed while
 * it ran: what it made is then of a document that is gone. An iframe that never stays still (an advertisement that
 * rotates) has no state to catch, and the last result is as good as any.
 */
export async function untilStill<T>(run: () => Promise<T>, changes: () => number): Promise<T> {
  for (let round = 1; ; round += 1) {
    const before = changes();
    const result = await run();
    if (changes() === before || round >= FRAME_READ_ROUNDS) return result;
  }
}
