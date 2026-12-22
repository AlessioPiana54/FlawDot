import type { Frame } from "playwright-core";
import type { FrameReader } from "./frames.js";
import { collectCandidates } from "./in-page/collect.js";
import { findElement } from "./in-page/measure-path.js";
import { stabilizeFrame } from "./stabilize.js";

/**
 * A document of the browser, as `readFrames` reads it. This is the one place that knows Playwright for the iframes:
 * a frame is reached with `contentFrame()` from the iframe element, as `boxOfPath` does, and this works also for an
 * iframe of another site, which lives in another process and which a script of the page cannot enter.
 */
export function playwrightFrameReader(frame: Frame): FrameReader {
  return {
    async child(selectors) {
      const handle = await frame.evaluateHandle(findElement, [...selectors]);
      try {
        const element = handle.asElement();
        if (element === null) return null;
        const inner = await element.contentFrame();
        return inner === null ? null : playwrightFrameReader(inner);
      } finally {
        await handle.dispose().catch(() => undefined);
      }
    },
    prepare: () => stabilizeFrame(frame),
    collect: (argument) => frame.evaluate(collectCandidates, argument),
  };
}
