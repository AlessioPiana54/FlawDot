import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { shootRegion } from "../src/shoot.js";

const PNG = Buffer.from("not really a png, but bytes");
const clip = { x: 0, y: 100, width: 300, height: 200 };

function fakePage(options: { cdp?: "works" | "no session" | "refuses" }) {
  const send = vi.fn((_method: string, _params: unknown) =>
    options.cdp === "refuses"
      ? Promise.reject(new Error("Protocol error"))
      : Promise.resolve({ data: PNG.toString("base64") }),
  );
  const detach = vi.fn(() => Promise.resolve());
  const newCDPSession = vi.fn(() =>
    options.cdp === "no session"
      ? Promise.reject(new Error("CDP session is only available in Chromium"))
      : Promise.resolve({ send, detach }),
  );
  const screenshot = vi.fn((_options: unknown) => Promise.resolve(Buffer.from("from playwright")));
  const page = { context: () => ({ newCDPSession }), screenshot };
  return { page: page as unknown as Page, send, detach, screenshot };
}

describe("shootRegion", () => {
  let folder: string | undefined;
  afterEach(() => {
    if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
    folder = undefined;
  });
  const pathIn = (name: string): string => {
    folder ??= mkdtempSync(join(tmpdir(), "flawdot-shoot-"));
    return join(folder, "nested", name);
  };

  it("asks the browser for the region of the whole page, without waiting for anything, and writes it", async () => {
    const { page, send, detach, screenshot } = fakePage({ cdp: "works" });
    const path = pathIn("a.png");
    const picture = await shootRegion(page, { path, clip, pixelRatio: 2 });
    expect(picture.equals(PNG)).toBe(true);
    expect(readFileSync(path).equals(PNG)).toBe(true);
    expect(send).toHaveBeenCalledWith("Page.captureScreenshot", {
      format: "png",
      clip: { ...clip, scale: 2 },
      captureBeyondViewport: true,
    });
    expect(detach).toHaveBeenCalledTimes(1);
    expect(screenshot).not.toHaveBeenCalled();
  });

  it.each(["no session", "refuses"] as const)(
    "falls back on the screenshot of Playwright when the browser %s",
    async (cdp) => {
      const { page, screenshot } = fakePage({ cdp });
      const path = pathIn("b.png");
      const picture = await shootRegion(page, { path, clip, pixelRatio: 1 });
      expect(picture.toString()).toBe("from playwright");
      expect(screenshot).toHaveBeenCalledWith({
        path,
        fullPage: true,
        clip,
        animations: "disabled",
        scale: "css",
      });
    },
  );

  it("asks Playwright for the pixels of the screen when the ratio is not 1", async () => {
    const { page, screenshot } = fakePage({ cdp: "refuses" });
    await shootRegion(page, { path: pathIn("c.png"), clip, pixelRatio: 2 });
    expect(screenshot).toHaveBeenCalledWith(expect.objectContaining({ scale: "device" }));
  });
});
