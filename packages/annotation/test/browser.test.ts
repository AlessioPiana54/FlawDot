import { describe, expect, it, vi } from "vitest";
import { finding } from "./support/builders.js";

const IMAGE = { width: 800, height: 600, scale: 1 };

describe("the browser entry of annotation", () => {
  it("loads without sharp and without node: modules, so a page can import it", async () => {
    vi.resetModules();
    vi.doMock("sharp", () => {
      throw new Error("sharp must not be loaded by the browser entry");
    });
    vi.doMock("node:fs", () => {
      throw new Error("node:fs must not be loaded by the browser entry");
    });
    try {
      const entry = await import("../src/browser.js");
      expect(Object.keys(entry).sort()).toEqual([
        "DEFAULT_THEME",
        "layoutAnnotation",
        "renderMarksBody",
        "renderMarksSvg",
      ]);
    } finally {
      vi.doUnmock("sharp");
      vi.doUnmock("node:fs");
      vi.resetModules();
    }
  });

  it("gives the same picture as the PNG: the full svg is the open tag, the body and the close tag", async () => {
    const { layoutAnnotation, renderMarksBody, renderMarksSvg, DEFAULT_THEME } =
      await import("../src/browser.js");
    const annotation = layoutAnnotation([finding(1, "critical", [300, 250, 100, 40])], IMAGE);
    const body = renderMarksBody(annotation, IMAGE, DEFAULT_THEME);
    const svg = renderMarksSvg(annotation, IMAGE, DEFAULT_THEME);
    expect(body.startsWith("<svg")).toBe(false);
    expect(body).toContain("<circle");
    expect(svg).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">${body}</svg>`,
    );
  });
});
