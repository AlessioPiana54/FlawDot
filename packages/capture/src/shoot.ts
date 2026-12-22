import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Page } from "playwright-core";

export interface ShotInput {
  /** Where the PNG is written. */
  path: string;
  /** The region of the whole page, in CSS pixels from its top-left corner. */
  clip: { x: number; y: number; width: number; height: number };
  /** Pixels of the picture for each CSS pixel: 1 for a picture at CSS size, the ratio of the screen for its own. */
  pixelRatio: number;
}

/**
 * Photographs a region of the whole page and writes it to `path`. The picture is asked of Chromium directly
 * (`Page.captureScreenshot`), which takes it as the page is: `page.screenshot` of Playwright first waits for the fonts of
 * the page, and a font that never arrives would hold it until it fails. If that way is not there or fails, the
 * screenshot of Playwright is used. It has no time limit of its own: the caller bounds it.
 */
export async function shootRegion(page: Page, input: ShotInput): Promise<Buffer> {
  const picture = await shootWithoutWaiting(page, input).catch(() => undefined);
  if (picture === undefined) {
    return page.screenshot({
      path: input.path,
      fullPage: true,
      clip: input.clip,
      animations: "disabled",
      scale: input.pixelRatio === 1 ? "css" : "device",
    });
  }
  await mkdir(dirname(input.path), { recursive: true });
  await writeFile(input.path, picture);
  return picture;
}

async function shootWithoutWaiting(page: Page, input: ShotInput): Promise<Buffer> {
  const session = await page.context().newCDPSession(page);
  try {
    const { data } = await session.send("Page.captureScreenshot", {
      format: "png",
      clip: { ...input.clip, scale: input.pixelRatio },
      // The region can be below the window: the page is drawn beyond it, without scrolling.
      captureBeyondViewport: true,
    });
    return Buffer.from(data, "base64");
  } finally {
    await session.detach().catch(() => undefined);
  }
}
