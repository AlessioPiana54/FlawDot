/// <reference lib="dom" />
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Box, Capture } from "@flawdot/core-model";
import { createUrlCapture } from "../src/index.js";
import { context, fixedClock, idleSignal, target } from "./support/fakes.js";
import { startFixtureServer, type FixtureServer } from "./support/fixture-server.js";
import { desktop, expectBox, useCaptureKit } from "./support/capture-kit.js";

// The elements in the iframes of a page are numbered too, as the ones in the page. The page of this file has an
// iframe of every kind, and is captured once; every test reads what that one visit found. One of the iframes is of
// another site (`localhost` against `127.0.0.1`), which lives in a process of its own.
const kit = useCaptureKit();

interface Visit {
  capture: Capture;
  /** The box that `boxOf` gives for the selector of every element in an iframe, measured while the page was open. */
  measured: Map<string, Box | null>;
}

let other: FixtureServer;
let visit: Visit;

beforeAll(async () => {
  other = await startFixtureServer();
  const measured = new Map<string, Box | null>();
  const to = `${other.origin.replace("127.0.0.1", "localhost")}/path-deepest.html`;
  const capture = await createUrlCapture({
    browser: kit.provider,
    artifacts: kit.artifacts,
    clock: fixedClock,
    quietNetworkMs: 300,
  }).capture(
    target(`${kit.server.origin}/frames-edge.html?to=${encodeURIComponent(to)}`),
    desktop,
    context(),
    idleSignal,
    async (live, finished) => {
      for (const element of finished.elements) {
        if (element.selector.includes(" |> ")) {
          measured.set(element.selector, await live.boxOf(element.selector));
        }
      }
    },
  );
  visit = { capture, measured };
}, 120_000);

afterAll(async () => {
  await other.close();
});

const selectors = (): string[] => visit.capture.elements.map((element) => element.selector);
const find = (selector: string) =>
  visit.capture.elements.find((element) => element.selector === selector);

describe("the elements in an iframe", () => {
  it("are numbered, with the selector of the iframe, ' |> ' and the selector inside", () => {
    expect(selectors()).toEqual(
      expect.arrayContaining([
        "#padded |> #deepest",
        "#inline |> #deepest",
        "#ad-123456 |> #deepest",
      ]),
    );
  });

  it("start where the document of the iframe is drawn: inside its border and its padding", () => {
    // The iframe is at 20,20 with a border of 3 and a padding of 7, and the button is at 7,5 in its document.
    expectBox(find("#padded |> #deepest")!.box, { x: 37, y: 35, width: 30, height: 12 });
  });

  it("have the box that boxOf measures for the same selector, so that a finding of axe lands on them", () => {
    const inFrames = selectors().filter((selector) => selector.includes(" |> "));
    expect(inFrames.length).toBeGreaterThanOrEqual(7);
    for (const selector of inFrames) {
      const measured = visit.measured.get(selector);
      expect(measured, selector).toBeTruthy();
      expectBox(find(selector)!.box, measured!);
    }
  });

  it("are read in an iframe that is behind a shadow host, in an iframe of another site, and in one with no src", () => {
    expect(selectors()).toEqual(
      expect.arrayContaining(["#sh >>> #sf |> #deepest", "#cross |> #deepest", "#clip |> #in"]),
    );
  });

  it("are read in an iframe that is in a link, which has no circle of its own", () => {
    expect(selectors()).toContain("#linked |> #deepest");
    expect(selectors()).not.toContain("#linked");
    expect(selectors()).toContain("#link");
  });

  it("are left out when the iframe does not show them", () => {
    expect(selectors()).not.toContain("#clip |> #below");
  });

  it("are not read in an iframe that is hidden, that is a pixel wide, or that a transform turns", () => {
    for (const selector of selectors()) {
      expect(selector.startsWith("#hidden |>")).toBe(false);
      expect(selector.startsWith("#tiny |>")).toBe(false);
      expect(selector.startsWith("#turned |>")).toBe(false);
      expect(selector.startsWith("#flipped |>")).toBe(false);
      expect(selector.startsWith("#spun |>")).toBe(false);
      expect(selector.includes("#st |>")).toBe(false);
    }
  });

  it("are read in an iframe that a transform draws smaller, with the box that the page shows", () => {
    // The iframe is at 600,60 with a border of 4, and drawn half as wide (the border too); the button is at 7,5 in its
    // document, 30 by 12.
    expectBox(find("#scaled |> #deepest")!.box, { x: 605.5, y: 69, width: 15, height: 12 });
    // The iframe is at 600,140 and drawn half as high.
    expectBox(find("#scaledy |> #deepest")!.box, { x: 607, y: 142.5, width: 30, height: 6 });
  });

  it("include what appears in an iframe when it is scrolled, as in the page", () => {
    expect(selectors()).toContain("#lazy |> #late");
  });

  it("leave out the banner of consent that an iframe shows, and keep the rest of it", () => {
    expect(selectors()).not.toContain("#banner |> #accept");
    expect(selectors()).not.toContain("#banner |> #ok2");
    expect(selectors()).toContain("#banner |> #real");
  });

  it("are the ones of the document that an iframe has now, when it replaced itself while the page was settled", () => {
    expect(selectors()).toContain("#moving |> #deepest");
    expect(selectors()).not.toContain("#moving |> #old");
  });

  it("are read again, with the pictures, when an iframe is replaced while the pictures are taken", () => {
    expect(selectors()).toContain("#shifty |> #deepest");
    expect(selectors()).not.toContain("#shifty |> #first");
  });

  it("do not stop the capture when an iframe never answers", () => {
    expect(selectors()).toContain("#stuck");
    expect(selectors().some((selector) => selector.startsWith("#stuck |>"))).toBe(false);
  });

  it("say how many iframes were not read: the ones that a transform turns or flips and the one that never answers", () => {
    expect(visit.capture.truncation?.frames).toEqual({ found: 18, read: 13 });
  });
});
