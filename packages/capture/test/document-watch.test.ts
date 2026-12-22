import { EventEmitter } from "node:events";
import type { Page } from "playwright-core";
import { describe, expect, it, vi } from "vitest";
import { watchDocuments } from "../src/document-watch.js";

// A page of Playwright as the watcher sees it: events, and the frame that is the page itself.
function fakePage() {
  const events = new EventEmitter();
  const mainFrame = {};
  const waitForLoadState = vi.fn(() => Promise.resolve());
  const page = Object.assign(events, { mainFrame: () => mainFrame, waitForLoadState });
  const request = (options: { status?: number; frame?: object; navigation?: boolean } = {}) => {
    const answer = { status: () => options.status ?? 200 };
    return {
      answer,
      isNavigationRequest: () => options.navigation ?? true,
      frame: () => options.frame ?? mainFrame,
      response: () => Promise.resolve(answer),
    };
  };
  return { page: page as unknown as Page, events, request, waitForLoadState };
}

const tick = (): Promise<void> => new Promise((done) => setImmediate(done));

describe("watchDocuments", () => {
  it("counts the documents that the page itself starts to load, and nothing else", () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    events.emit("request", request());
    events.emit("request", request({ navigation: false })); // a script, an image
    events.emit("request", request({ frame: {} })); // the page of an iframe
    events.emit("request", {
      isNavigationRequest: () => true,
      frame: () => {
        throw new Error("Service Worker requests do not have an associated frame");
      },
    });
    expect(watch.changes()).toBe(1);
  });

  it("gives the answer of the new document once it has loaded", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    const next = request({ status: 401 });
    events.emit("request", next);
    let settled: unknown = "pending";
    void watch.settled().then((answer) => (settled = answer));
    await tick();
    expect(settled).toBe("pending");
    events.emit("load");
    await tick();
    expect(settled).toBe(next.answer);
  });

  it("gives the answer of the last hop of a redirect, also to whoever waited on the first", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    events.emit("request", request({ status: 302 }));
    const waiting = watch.settled();
    const last = request({ status: 200 });
    events.emit("request", last);
    events.emit("load");
    expect(await waiting).toBe(last.answer);
    expect(watch.changes()).toBe(2);
  });

  it("gives nothing when the navigation failed: the page stays the one it was", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    const failed = request();
    events.emit("request", failed);
    events.emit("requestfailed", request()); // another one
    const waiting = watch.settled();
    events.emit("requestfailed", failed);
    expect(await waiting).toBeNull();
  });

  it.each([204, 205])(
    "gives nothing for a %i, which leaves the page where it is",
    async (status) => {
      const { page, events, request } = fakePage();
      const watch = watchDocuments(page);
      const empty = request({ status });
      events.emit("request", empty);
      const waiting = watch.settled();
      events.emit("requestfinished", empty);
      expect(await waiting).toBeNull();
    },
  );

  it("keeps waiting when an answer with a document has finished, until the document loads", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    const next = request({ status: 200 });
    events.emit("request", next);
    let settled: unknown = "pending";
    void watch.settled().then((answer) => (settled = answer));
    events.emit("requestfinished", request({ status: 204 })); // not this navigation
    events.emit("requestfinished", next);
    await tick();
    expect(settled).toBe("pending");
    events.emit("load");
    await tick();
    expect(settled).toBe(next.answer);
  });

  it("waits for the page to load when no navigation is pending, and has no answer to give", async () => {
    const { page, waitForLoadState } = fakePage();
    const watch = watchDocuments(page);
    expect(await watch.settled()).toBeNull();
    expect(waitForLoadState).toHaveBeenCalledWith("load");
  });

  it("still gives the answer of a document that loaded before anyone asked", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    const replaced = request({ status: 403 });
    events.emit("request", replaced);
    events.emit("load");
    await tick();
    expect(await watch.settled()).toBe(replaced.answer);
  });

  it("gives no answer for a document that loaded before anyone asked when its navigation then failed", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    events.emit("request", request({ status: 403 }));
    events.emit("load");
    const failing = request();
    events.emit("request", failing);
    events.emit("requestfailed", failing);
    await tick();
    expect(await watch.settled()).toBeNull();
  });

  it("does not take the load of the document it had for the load of the next one", async () => {
    const { page, events, request } = fakePage();
    const watch = watchDocuments(page);
    events.emit("request", request());
    events.emit("load"); // the first document
    const next = request();
    events.emit("request", next);
    let settled: unknown = "pending";
    void watch.settled().then((answer) => (settled = answer));
    await tick();
    expect(settled).toBe("pending");
    events.emit("load");
    await tick();
    expect(settled).toBe(next.answer);
  });

  it("gives nothing, and leaves no error unhandled, when the answer can no longer be read (the page was closed)", async () => {
    const { page, events, request } = fakePage();
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown): void => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const watch = watchDocuments(page);
      const closed = () => ({
        ...request(),
        response: () =>
          Promise.reject(new Error("Target page, context or browser has been closed")),
      });
      const nobodyWaits = closed();
      events.emit("request", nobodyWaits);
      events.emit("requestfinished", nobodyWaits);
      events.emit("load"); // nobody asked for this answer
      const waited = closed();
      events.emit("request", waited);
      const waiting = watch.settled();
      events.emit("load");
      expect(await waiting).toBeNull();
      await new Promise((done) => setTimeout(done, 20));
      expect(unhandled).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
  });
});
