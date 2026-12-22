import { createHash } from "node:crypto";
import type { Page, Response } from "playwright-core";
import {
  FlawDotError,
  SELECTOR_MAX,
  boxSchema,
  captureSchema,
  isFlawDotError,
  parseOrThrow,
  parseSelectorPath,
  type ArtifactStore,
  type Clock,
  type SessionState,
  type InputPlugin,
  type LivePage,
  type Viewport,
  originOf,
} from "@flawdot/core-model";
import type { BrowserProvider } from "./browser-provider.js";
import { measureBox } from "./in-page/measure.js";
import { boxOfPath } from "./measure-path.js";
import { collectCandidates } from "./in-page/collect.js";
import { withContext } from "./context.js";
import { deadlineSignal } from "./deadline.js";
import { watchDocuments, type DocumentWatch } from "./document-watch.js";
import { createGuard, type Guard } from "./guard.js";
import { readAriaSnapshot } from "./aria.js";
import { shootMarked } from "./marked.js";
import { checkArrival, checkLoginOverPage, finalUrlFor } from "./navigation.js";
import {
  NAVIGATION_TIMEOUT_MS,
  cannotOpen,
  keepsMoving,
  outOfTime,
  replacedByNavigation,
  savedLoginFailed,
  toFlawDotError,
  type CapturePhase,
} from "./navigation-errors.js";
import { loginForSite } from "./session-use.js";
import { pngSize } from "./png.js";
import { shootRegion } from "./shoot.js";
import { RAW_MAX, parseFrames, parsePageMetrics, parseRawPage } from "./raw.js";
import { readFrames, untilStill, type FrameLimits } from "./frames.js";
import { watchFrames } from "./frame-watch.js";
import { playwrightFrameReader } from "./playwright-frame.js";
import { dropOutsideCut, numberElements, usableElements } from "./set-of-marks.js";
import { QUIET_NETWORK_MS, stabilize, type StabilizeOptions } from "./stabilize.js";
import { buildTruncation, maxCutHeight, maxCutWidth } from "./tiles.js";

export interface UrlCaptureDeps {
  browser: BrowserProvider;
  artifacts: ArtifactStore;
  clock: Clock;
  /** How long to wait for a page to load. Only tests change it, to check the timeout without waiting 30 s. */
  navigationTimeoutMs?: number;
  /** How long to wait for the network to go quiet. Only tests change it, for a page that never does. */
  quietNetworkMs?: number;
  /** How long the whole capture may take, up to the analyzers. Only tests change it, to see it end without waiting. */
  captureTimeoutMs?: number;
  /** The limits of the reading of the iframes (how many, how deep, how long). Only tests change them. */
  frameLimits?: Partial<FrameLimits>;
}

/**
 * The most time one capture takes, from the start to its pictures (the analyzers that run on the open page come after,
 * with their own limits). Each wait on the page has its own limit too, but a capture is made of many of them.
 */
export const CAPTURE_TIMEOUT_MS = 90_000;
/** A page that replaces itself by another more than this many times while it is settled is not captured. */
const MAX_SELF_NAVIGATIONS = 3;

/** The files of one capture share a name that cannot hold a character from the URL: it is a hash of it. */
function fileNameFor(url: string, viewport: Viewport): string {
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 12);
  // Two captures of one page at different pixel ratios must not write the same file.
  const ratio = viewport.deviceScaleFactor === 1 ? "" : `@${String(viewport.deviceScaleFactor)}x`;
  return `${hash}__${viewport.name}${ratio}`;
}

interface SettleInput {
  page: Page;
  /** The answer to the navigation that the capture asked for. */
  first: Response | null;
  documents: DocumentWatch;
  url: string;
  guard: Guard;
  settling: Omit<StabilizeOptions, "guard">;
  /** Told when the capture starts to measure a page, and when it loads one again: only the messages depend on it. */
  phase(now: CapturePhase): void;
}

/**
 * Settles the page and reads what is on it. A script of the page can replace it by another document at any time, also
 * in the middle of a call (a redirect to the page of the visitor's language, a `location.replace`): then what was read
 * is lost, and the new document is looked at like the first one (its answer, a login, the settling), at most
 * `MAX_SELF_NAVIGATIONS` more times. A route of history is not a new document: the address tells it.
 */
async function settleAndRead(input: SettleInput): Promise<unknown> {
  const { page, documents, url, guard } = input;
  let arriving = input.first;
  for (let round = 0; ; round += 1) {
    const seen = documents.changes();
    let reported: unknown;
    let replaced = false;
    try {
      // A login page, an answer that is not a page: said now, before the page is scrolled and photographed.
      await checkArrival(page, arriving, url, guard);
      arriving = null;
      input.phase("measuring");
      await stabilize(page, { guard, ...input.settling });
      // A single-page app can send the visitor to its login route after the page has loaded, while the capture
      // waited for the network to go quiet and scrolled. The address is looked at again, with no response this time
      // (there is no new answer to read), and so is a login that came up over the page.
      await checkArrival(page, null, url, guard);
      await checkLoginOverPage(page, url, guard);
      reported = await guard(
        page.evaluate(collectCandidates, { max: RAW_MAX, selectorMax: SELECTOR_MAX }),
      );
    } catch (error) {
      // A real error (ours, or one of the browser while the page stayed where it was) is passed on.
      if (isFlawDotError(error)) throw error;
      if (!replacedByNavigation(error) && documents.changes() === seen) throw error;
      replaced = true;
    }
    if (!replaced && documents.changes() === seen) {
      // A script can leave the browser on a place that is not a web page (`about:blank`).
      if (!/^https?:\/\//i.test(page.url())) throw cannotOpen(url);
      return reported;
    }
    if (round >= MAX_SELF_NAVIGATIONS) throw keepsMoving(url);
    input.phase("loading");
    arriving = await guard(documents.settled());
  }
}

/**
 * The `url` input, capture half: opens the page in its own browser context, measures it and photographs it. It
 * never fills a form, clicks or navigates away from the page, and it always closes its context. The browser itself
 * belongs to the provider, which the caller closes.
 */
export function createUrlCapture(deps: UrlCaptureDeps): Pick<InputPlugin, "capture"> {
  const timeout = deps.navigationTimeoutMs ?? NAVIGATION_TIMEOUT_MS;

  return {
    async capture(pageTarget, viewport, ctx, signal, onLive) {
      const url = pageTarget.url;
      // The whole capture has a limit of time: when it runs out the browser context is closed, and every wait ends.
      const deadline = deadlineSignal(signal, deps.captureTimeoutMs ?? CAPTURE_TIMEOUT_MS);
      const guard = createGuard(url, timeout, deadline.signal);

      /** A page that is still open, for the analyzers that need it (axe). It is valid only while `onLive` runs. */
      const liveFor = (page: Page): LivePage => ({
        page,
        boxOf: async (target) => {
          // A text with a separator (`#host >>> #button`, the selector of an element in a shadow root) is a path;
          // a path that is already one stays as it is.
          const path = typeof target === "string" ? parseSelectorPath(target) : target;
          const plain =
            typeof target === "string" && path.length === 1 && typeof path[0] === "string";
          return plain
            ? parseOrThrow(boxSchema.nullable(), await guard(page.evaluate(measureBox, target)), {
                code: "INTERNAL",
                what: "box",
              })
            : boxOfPath(page, path, guard);
        },
      });

      // Only the error message depends on where the capture was when it failed.
      let phase: CapturePhase = "loading";
      // The login that the user saved for this site, if there is one: the page is seen as that visitor sees it.
      let login: SessionState | undefined;

      try {
        if (signal.aborted) throw new FlawDotError("CANCELLED", "The capture was cancelled.");
        login = await loginForSite(deps.artifacts, ctx.projectId, originOf(url));
        const browser = await deps.browser.get();
        return await withContext(
          browser,
          viewport,
          deadline.signal,
          async (browserContext) => {
            browserContext.setDefaultTimeout(timeout);
            const page = await browserContext.newPage();
            const documents = watchDocuments(page);
            const frameWatch = watchFrames(page);
            // The picture is never taller than the user allows, nor than the browser can draw at this pixel ratio.
            const maxCut = maxCutHeight(ctx.limits, viewport.deviceScaleFactor);
            const reported = await settleAndRead({
              page,
              first: await page.goto(url, { timeout, waitUntil: "load" }),
              documents,
              url,
              guard,
              settling: {
                quietNetworkMs: deps.quietNetworkMs ?? QUIET_NETWORK_MS,
                screenHeight: viewport.height,
                limitHeight: maxCut,
              },
              phase: (now) => {
                phase = now;
              },
            });
            const documentsAtRead = documents.changes();

            const found = parseRawPage(reported);
            const metrics = parsePageMetrics(reported);
            const keptHeight = Math.min(metrics.height, maxCut);
            const width = Math.min(metrics.width, maxCutWidth(viewport.deviceScaleFactor));
            // The iframes are documents of their own: what is in them is read one by one, with the budget that the
            // page left, and put in the coordinates of the page. An iframe that cannot be read is left out.
            const said = parseFrames(reported);
            // What depends on the iframes: they are read, the elements are numbered, the pictures are taken. If an
            // iframe is attached, replaced or removed while the pictures are taken, the elements and the pictures
            // are of two states of it: all is done again, a few times at most, and the last one is kept.
            const readAndShoot = async () => {
              phase = "measuring";
              const inFrames = await readFrames(
                {
                  reader: playwrightFrameReader(page.mainFrame()),
                  frames: said.frames,
                  total: said.total,
                  visited: said.visited,
                  rawCount: found.elements.length,
                  cut: { width, height: keptHeight },
                },
                {
                  url,
                  signal: deadline.signal,
                  ...(deps.frameLimits === undefined ? {} : { limits: deps.frameLimits }),
                },
              );
              // What the picture does not show gets no number, and takes no place of the cap.
              const inPicture = dropOutsideCut([...found.elements, ...inFrames.elements], {
                width,
                height: keptHeight,
              });
              const elements = numberElements(inPicture, ctx.limits.maxElements);
              const truncation = buildTruncation({
                found: usableElements(inPicture).length,
                kept: elements.length,
                scanStopped: metrics.scanStopped || inFrames.scanStopped,
                fullHeight: metrics.height,
                keptHeight,
                frames: { found: inFrames.found, read: inFrames.read },
              });

              const name = fileNameFor(url, viewport);
              const screenshotPath = deps.artifacts.pathFor(ctx.runId, "screenshot", name);
              phase = "picture";
              const picture = await guard(
                shootRegion(page, {
                  path: screenshotPath,
                  clip: { x: 0, y: 0, width, height: keptHeight },
                  pixelRatio: viewport.deviceScaleFactor,
                }),
              );
              const size = pngSize(picture);

              const { marked, tiles } = await shootMarked(page, {
                elements,
                width,
                keptHeight,
                screenHeight: viewport.height,
                markedPath: deps.artifacts.pathFor(ctx.runId, "marked", name),
                tilePathFor: (index) =>
                  deps.artifacts.pathFor(ctx.runId, "tile", `${name}__t${String(index)}`),
                guard,
              });
              const ariaSnapshot = await readAriaSnapshot(page, timeout);
              return {
                elements,
                truncation,
                screenshotPath,
                size,
                marked,
                tiles,
                ariaSnapshot,
              };
            };
            const shot = await untilStill(readAndShoot, () => frameWatch.changes());
            const { elements, truncation, screenshotPath, size, marked, tiles, ariaSnapshot } =
              shot;
            // A login can come up over the page, or a route can move to one, at any time: the last look is after the
            // pictures, so that a capture never gives the picture of a page that asks for a login.
            await checkArrival(page, null, url, guard);
            await checkLoginOverPage(page, url, guard);
            // The elements and the pictures are of one document: if the page replaced itself while it was photographed,
            // they are of two, and a capture that mixes them is not given.
            if (documents.changes() !== documentsAtRead) throw keepsMoving(url);
            const finalUrl = finalUrlFor(url, page.url());

            const capture = parseOrThrow(
              captureSchema,
              {
                runId: ctx.runId,
                page: pageTarget,
                ...(finalUrl === undefined ? {} : { finalUrl }),
                viewport,
                screenshot: { path: screenshotPath, ...size },
                marked,
                tiles,
                elements,
                title: found.title,
                ...(ariaSnapshot === undefined ? {} : { ariaSnapshot }),
                ...(truncation === undefined ? {} : { truncation }),
                capturedAt: deps.clock.now().toISOString(),
              },
              { code: "INTERNAL", what: "capture" },
            );
            // What goes wrong from here on is the caller's (an analyzer's), not the page's: the time of the capture
            // stops here, and the caller can still abort it.
            phase = "analysis";
            deadline.stopTimer();
            if (onLive !== undefined) await onLive(liveFor(page), capture);
            return capture;
          },
          login,
        );
      } catch (error) {
        // The time of the whole capture closes the context, and what was waiting on it fails: say that it ran out.
        const failure =
          deadline.expired() && !signal.aborted
            ? outOfTime(url, phase)
            : toFlawDotError(error, { url, signal, phase });
        // A page that still asks for a login after the saved one was used: the saved one is the thing that failed.
        throw failure.code === "LOGIN_REQUIRED" && login !== undefined
          ? savedLoginFailed(url)
          : failure;
      } finally {
        deadline.dispose();
      }
    },
  };
}
