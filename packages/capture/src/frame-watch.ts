import type { Page } from "playwright-core";

/**
 * What the capture knows of the iframes of a page: an iframe can be added, can load another document or can go away at
 * any time (an advertisement that rotates, a widget that loads late), also while it is being read. The page itself is
 * watched by `watchDocuments`; this counts the changes of the frames below it.
 */
export interface FrameWatch {
  /** How many times an iframe was attached, loaded another document or was detached: it changes when one moves. */
  changes(): number;
}

export function watchFrames(page: Page): FrameWatch {
  let changes = 0;
  const count = (frame: unknown): void => {
    if (frame !== page.mainFrame()) changes += 1;
  };
  page.on("frameattached", count);
  page.on("framenavigated", count);
  page.on("framedetached", count);
  return { changes: () => changes };
}
