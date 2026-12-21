import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FlawDotError, type LivePage } from "@flawdot/core-model";
import { context, idleSignal, target } from "./support/fakes.js";
import { desktop, expectBox, useCaptureKit } from "./support/capture-kit.js";

// Part of the tests that drive a real Chromium against the pages in test/fixtures/site (see support/capture-kit.ts).
// Every box in those pages is written in pixels, so what is expected does not depend on fonts or on the system.
const kit = useCaptureKit();
const { urlCapture, take, takeAndInspect, server, provider } = kit;

describe("a page that works against the script", () => {
  it("is still captured when it replaces methods of document and of a form", async () => {
    const { elements } = await take("/clobbered.html");
    const byName = new Map(elements.map((element) => [element.selector, element.name]));
    // The element named by a label, and the plain one, are there with the right names.
    expect(byName.get("#ok")).toBe("Named by a label");
    expect(byName.get("#plain")).toBe("plain");
  });
});

describe("names", () => {
  it("cuts a long name, keeps an emoji whole, and leaves text that is not Latin alone", async () => {
    const { elements } = await take("/long-names.html");
    for (const element of elements) expect(element.name?.length ?? 0).toBeLessThanOrEqual(120);
    const names = new Map(elements.map((element) => [element.selector, element.name]));
    expect(names.get("#long")).toHaveLength(120);
    expect(names.get("#label")).toHaveLength(120);
    // 119 letters, then an emoji that would be cut in half: the emoji goes, no lone half stays.
    expect(names.get("#emoji")).toBe("a".repeat(119));
    expect(names.get("#jp")).toBe("日本語のボタン");
  });
});

describe("the cap on the number of elements", () => {
  it("keeps the interactive elements first, then the headings, then the images, and none of the text", async () => {
    const { elements } = await take("/priority.html", { maxElements: 100 });
    expect(elements).toHaveLength(100);
    expect(elements.map((element) => Number(element.mark))).toEqual(
      Array.from({ length: 100 }, (_, index) => index + 1),
    );
    const count = (tag: string): number => elements.filter((element) => element.tag === tag).length;
    expect([count("button"), count("h2"), count("img"), count("p")]).toEqual([40, 40, 20, 0]);
    const tops = elements.map((element) => element.box.y);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
  });

  it("numbers a page under the cap the same way, whether the cap is 160 or 1000", async () => {
    const exact = await take("/priority.html", { maxElements: 160 });
    const roomy = await take("/priority.html", { maxElements: 1000 });
    expect(roomy.elements).toHaveLength(160);
    expect(exact.elements).toEqual(roomy.elements);
  });
});

describe("what the capture never does to a page", () => {
  it("does not fill a form or submit it", async () => {
    const { result } = await takeAndInspect("/form.html", (page) =>
      page.evaluate(() => document.querySelector("input")?.value ?? "missing"),
    );
    expect(result).toBe("");
    expect(server.requests.filter((request) => request.method !== "GET")).toEqual([]);
    expect(server.requests.some((request) => request.url.startsWith("/submit"))).toBe(false);
  });

  it("has no code that clicks, types or presses anything", () => {
    const sources = join(dirname(fileURLToPath(import.meta.url)), "../src");
    const files = readdirSync(sources, { recursive: true, encoding: "utf8" }).filter((name) =>
      name.endsWith(".ts"),
    );
    expect(files.length).toBeGreaterThan(3);
    const forbidden = new RegExp(
      String.raw`\.(click|dblclick|tap|hover|dragTo|fill|press|type|check|uncheck|focus|blur|selectOption|setInputFiles|insertText|dispatchEvent)\(|\b(mouse|keyboard|touchscreen)\.`,
    );
    // The one place that moves the mouse is the reader of the menus (`open-menus.ts`): it may hover, and nothing else of this list.
    const mayHover = "open-menus.ts";
    const withoutHover = new RegExp(forbidden.source.replace("|hover|", "|"));
    expect(files).toContain(mayHover);
    for (const file of files.filter((name) => name !== mayHover)) {
      expect(readFileSync(join(sources, file), "utf8"), file).not.toMatch(forbidden);
    }
    expect(readFileSync(join(sources, mayHover), "utf8"), mayHover).not.toMatch(withoutHover);
  });
});

describe("the live page", () => {
  it("is open when `onLive` runs, and gets the finished capture", async () => {
    const { capture, result } = await takeAndInspect("/landing.html", async (page, finished) => ({
      title: await page.title(),
      sameElements: finished.elements.length,
    }));
    expect(result).toEqual({ title: "Landing", sameElements: capture.elements.length });
    expect(capture.elements.length).toBeGreaterThan(0);
  });

  it("answers `boxOf` with the box of an element, null for a selector that matches nothing or is not valid", async () => {
    let live: LivePage | undefined;
    const capture = await urlCapture().capture(
      target(`${server.origin}/landing.html`),
      desktop,
      context(),
      idleSignal,
      async (found) => {
        live = found;
        expectBox((await found.boxOf("#cta")) ?? { x: -1, y: -1, width: -1, height: -1 }, {
          x: 40,
          y: 200,
          width: 180,
          height: 48,
        });
        expect(await found.boxOf("#nope")).toBeNull();
        expect(await found.boxOf("###")).toBeNull();
      },
    );
    expect(capture.elements.length).toBeGreaterThan(0);
    // After the capture the browser page is gone, and the live page must not pretend otherwise.
    await expect(live?.boxOf("#cta")).rejects.toThrow();
  });

  it("closes the browser context when `onLive` throws, and passes the error on", async () => {
    await expect(
      urlCapture().capture(
        target(`${server.origin}/landing.html`),
        desktop,
        context(),
        idleSignal,
        () => Promise.reject(new FlawDotError("INVALID_INPUT", "from the analyzer")),
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await provider.get()).contexts()).toHaveLength(0);
  });
});
