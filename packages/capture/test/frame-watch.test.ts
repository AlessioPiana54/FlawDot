import { EventEmitter } from "node:events";
import { describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { watchFrames } from "../src/frame-watch.js";

// A page that only says when a frame is attached, navigates or is detached.
function fakePage() {
  const events = new EventEmitter();
  const main = { name: "main" };
  const page = {
    on: (name: string, handler: (frame: unknown) => void) => events.on(name, handler),
    mainFrame: () => main,
  };
  return { page: page as unknown as Page, events, main };
}

describe("watchFrames: when the iframes of a page change", () => {
  it("starts at the number of changes that it has seen, which is none", () => {
    expect(watchFrames(fakePage().page).changes()).toBe(0);
  });

  it.each(["frameattached", "framenavigated", "framedetached"])(
    "counts a frame of the page that is %s",
    (name) => {
      const { page, events } = fakePage();
      const watch = watchFrames(page);
      events.emit(name, { name: "child" });
      events.emit(name, { name: "another" });
      expect(watch.changes()).toBe(2);
    },
  );

  it.each(["frameattached", "framenavigated", "framedetached"])(
    "does not count the page itself, that another watch follows (%s)",
    (name) => {
      const { page, events, main } = fakePage();
      const watch = watchFrames(page);
      events.emit(name, main);
      expect(watch.changes()).toBe(0);
    },
  );

  it("adds up what happens in all the frames", () => {
    const { page, events } = fakePage();
    const watch = watchFrames(page);
    events.emit("frameattached", { name: "a" });
    events.emit("framenavigated", { name: "a" });
    events.emit("framedetached", { name: "a" });
    expect(watch.changes()).toBe(3);
  });
});
