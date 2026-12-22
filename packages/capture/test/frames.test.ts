import { describe, expect, it } from "vitest";
import { FlawDotError } from "@flawdot/core-model";
import {
  FRAMES_MAX,
  FRAME_DEPTH_MAX,
  FRAME_MS,
  FRAME_READ_ROUNDS,
  FRAMES_TOTAL_MS,
  readFrames,
  untilStill,
  type FrameReader,
} from "../src/frames.js";
import type { CollectArgument } from "../src/in-page/collect.js";
import { VISIT_TOTAL_MAX } from "../src/raw.js";
import type { RawFrame } from "../src/set-of-marks.js";

// The walk through the iframes of a page, with documents that are made up: no browser, only what each one says.

interface Doc {
  /** Where this document is drawn in the document that holds it (the content of its iframe); a default if absent. */
  at?: { x: number; y: number; width: number; height: number };
  /** How much bigger the pixels of this document are than the ones of the document that holds it. */
  scale?: { x: number; y: number };
  /** The iframes that this document lists, by their selector, and what each one holds. */
  frames?: Record<string, Doc>;
  total?: number;
  elements?: { selector: string; x: number; y: number }[];
  visited?: number;
  reachedMax?: boolean;
  /** Milliseconds that the document takes to answer. */
  delay?: number;
  /** Something that goes wrong. */
  failIn?: "child" | "prepare" | "collect";
  failWith?: unknown;
  /** What `collect` says instead of a result. */
  result?: unknown;
}

const frameAt = (
  selector: string,
  x = 0,
  y = 0,
  width = 300,
  height = 200,
  scale = { x: 1, y: 1 },
): RawFrame => ({
  selector,
  content: { x, y, width, height },
  scale,
});

const listFrames = (doc: Doc, x = 0, y = 0): RawFrame[] =>
  Object.entries(doc.frames ?? {}).map(([selector, held]) =>
    frameAt(
      selector,
      held.at?.x ?? x,
      held.at?.y ?? y,
      held.at?.width ?? 300,
      held.at?.height ?? 200,
      held.scale,
    ),
  );

interface Journal {
  children: string[];
  prepared: number;
  collected: CollectArgument[];
}

function readerOf(doc: Doc, journal: Journal): FrameReader {
  const wait = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, doc.delay ?? 0));
  return {
    async child(steps) {
      journal.children.push(steps.join(" >>> "));
      const found = Object.entries(doc.frames ?? {}).find(([name]) => name === steps.join(" >>> "));
      if (found === undefined) return null;
      const [, inner] = found;
      if (inner.failIn === "child") throw inner.failWith ?? new Error("frame was detached");
      await new Promise((resolve) => setTimeout(resolve, inner.delay ?? 0));
      return readerOf(inner, journal);
    },
    async prepare() {
      journal.prepared += 1;
      if (doc.failIn === "prepare") throw doc.failWith ?? new Error("Target closed");
      await wait();
    },
    async collect(argument) {
      journal.collected.push(argument);
      if (doc.failIn === "collect")
        throw doc.failWith ?? new Error("Execution context was destroyed");
      if (doc.result !== undefined) return doc.result;
      return {
        elements: (doc.elements ?? []).map((element, index) => ({
          domIndex: index,
          kind: "interactive",
          selector: element.selector,
          tag: "button",
          role: "button",
          name: null,
          box: { x: element.x, y: element.y, width: 30, height: 12 },
        })),
        title: "",
        pageWidth: 0,
        pageHeight: 0,
        reachedMax: doc.reachedMax ?? false,
        visited: doc.visited ?? (doc.elements ?? []).length,
        frames: listFrames(doc),
        framesTotal: doc.total ?? Object.keys(doc.frames ?? {}).length,
      };
    },
  };
}

function topOf(doc: Doc, options: { rawCount?: number; visited?: number } = {}) {
  const journal: Journal = { children: [], prepared: 0, collected: [] };
  const frames = listFrames(doc, 55, 105);
  return {
    journal,
    top: {
      reader: readerOf(doc, journal),
      frames,
      total: doc.total ?? frames.length,
      visited: options.visited ?? 10,
      rawCount: options.rawCount ?? 10,
      cut: { width: 1440, height: 5000 },
    },
  };
}

const run = (
  built: ReturnType<typeof topOf>,
  extra: {
    limits?: Parameters<typeof readFrames>[1]["limits"];
    now?: () => number;
    signal?: AbortSignal;
  } = {},
) =>
  readFrames(built.top, {
    url: "https://example.com/",
    signal: extra.signal ?? new AbortController().signal,
    ...(extra.limits === undefined ? {} : { limits: extra.limits }),
    ...(extra.now === undefined ? {} : { now: extra.now }),
  });

const inner: Doc = { elements: [{ selector: "#inner", x: 40, y: 30 }] };

describe("readFrames: one iframe", () => {
  it("reads it, puts its selector in front, and moves the boxes to where its document is in the page", async () => {
    const built = topOf({ frames: { "#frame": inner } });
    const read = await run(built);
    expect(read.read).toBe(1);
    expect(read.found).toBe(1);
    expect(read.scanStopped).toBe(false);
    expect(read.elements).toHaveLength(1);
    expect(read.elements[0]).toMatchObject({
      selector: "#frame |> #inner",
      box: { x: 95, y: 135, width: 30, height: 12 },
    });
  });

  it("asks the page of the iframe to be still before it reads it, and gives it the rest of the budget", async () => {
    const built = topOf({ frames: { "#frame": inner } }, { rawCount: 40, visited: 90 });
    await run(built);
    expect(built.journal.prepared).toBe(1);
    expect(built.journal.collected).toHaveLength(1);
    expect(built.journal.collected[0]).toMatchObject({
      max: 5000 - 40,
      visitMax: VISIT_TOTAL_MAX - 90,
    });
    expect(built.journal.collected[0]?.selectorMax).toBe(2000 - "#frame |> ".length);
  });

  it("puts the order of its elements after the elements that were looked at before it", async () => {
    const built = topOf(
      { frames: { "#frame": { elements: [{ selector: "#a", x: 1, y: 1 }] } } },
      { visited: 90 },
    );
    const read = await run(built);
    expect(read.elements[0]?.domIndex).toBe(90);
  });

  it("opens an iframe that is behind a shadow host by the whole chain, and names it by the chain", async () => {
    const built = topOf({ frames: { "#h >>> #f": inner } });
    const read = await run(built);
    expect(built.journal.children).toEqual(["#h >>> #f"]);
    expect(read.elements[0]?.selector).toBe("#h >>> #f |> #inner");
  });

  it("does not ask for anything when the page has no iframe", async () => {
    const built = topOf({});
    const read = await run(built);
    expect(read).toEqual({ elements: [], found: 0, read: 0, scanStopped: false });
    expect(built.journal.children).toEqual([]);
    expect(built.journal.prepared).toBe(0);
  });
});

describe("readFrames: iframes in iframes", () => {
  const nested: Doc = {
    frames: {
      "#frame": {
        elements: [{ selector: "#inner", x: 40, y: 30 }],
        frames: { "#deeper": { elements: [{ selector: "#deepest", x: 7, y: 5 }] } },
      },
    },
  };

  it("names an element by every iframe on the way, and adds the offsets of all of them", async () => {
    const read = await run(topOf(nested));
    expect(read.read).toBe(2);
    expect(read.found).toBe(2);
    expect(read.elements.map((element) => element.selector)).toEqual([
      "#frame |> #inner",
      "#frame |> #deeper |> #deepest",
    ]);
    expect(read.elements[1]?.box).toMatchObject({ x: 55 + 0 + 7, y: 105 + 0 + 5 });
  });

  it("keeps the order of the document across documents, with no two elements sharing a position", async () => {
    const read = await run(topOf(nested, { visited: 10 }));
    const indexes = read.elements.map((element) => element.domIndex);
    expect(new Set(indexes).size).toBe(indexes.length);
    expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
  });

  it("goes down no more levels than the limit, and says that it saw the ones it did not open", async () => {
    const chain = (depth: number): Doc =>
      depth === 0
        ? { elements: [{ selector: "#leaf", x: 1, y: 1 }] }
        : {
            elements: [{ selector: `#e${String(depth)}`, x: 1, y: 1 }],
            frames: { "#f": chain(depth - 1) },
          };
    const read = await run(topOf({ frames: { "#f": chain(4) } }));
    expect(read.read).toBe(FRAME_DEPTH_MAX);
    expect(read.found).toBe(FRAME_DEPTH_MAX + 1);
    expect(read.elements).toHaveLength(FRAME_DEPTH_MAX);
  });
});

describe("readFrames: an iframe that is drawn at another size", () => {
  it("scales what is in it, and what is in an iframe in it by the two scales together", async () => {
    const half = { x: 0.5, y: 0.5 };
    const built = topOf({
      frames: {
        "#f": {
          scale: half,
          elements: [{ selector: "#a", x: 40, y: 30 }],
          frames: {
            "#g": {
              at: { x: 0, y: 0, width: 300, height: 200 },
              scale: half,
              elements: [{ selector: "#b", x: 40, y: 40 }],
            },
          },
        },
      },
    });
    const read = await run(built);
    expect(read.read).toBe(2);
    const [a, b] = read.elements;
    expect(a?.box).toEqual({ x: 75, y: 120, width: 15, height: 6 });
    expect(b?.box).toEqual({ x: 65, y: 115, width: 7.5, height: 3 });
  });
});

describe("readFrames: the limits", () => {
  it("reads no more iframes than the limit and counts the others as seen", async () => {
    const many: Record<string, Doc> = {};
    for (let index = 0; index < FRAMES_MAX + 5; index += 1) many[`#f${String(index)}`] = inner;
    const read = await run(topOf({ frames: many }));
    expect(read.read).toBe(FRAMES_MAX);
    expect(read.found).toBe(FRAMES_MAX + 5);
  });

  it("counts an iframe that the document saw and could not list or open as seen, not read", async () => {
    const built = topOf({ frames: { "#f": inner }, total: 3 });
    const read = await run(built);
    expect(read.found).toBe(3);
    expect(read.read).toBe(1);
  });

  it("skips an iframe that does not answer in time, and reads the ones next to it", async () => {
    const built = topOf({
      frames: { "#slow": { ...inner, delay: 400 }, "#fast": inner },
    });
    const read = await run(built, { limits: { frameMs: 50 } });
    expect(read.read).toBe(1);
    expect(read.found).toBe(2);
    expect(read.elements.map((element) => element.selector)).toEqual(["#fast |> #inner"]);
  });

  it("stops opening iframes when the time for all of them is spent", async () => {
    let clock = 0;
    const built = topOf({ frames: { "#a": inner, "#b": inner, "#c": inner } });
    const read = await run(built, {
      limits: { totalMs: 1000 },
      now: () => {
        clock += 600;
        return clock;
      },
    });
    expect(read.read).toBeLessThan(3);
    expect(read.found).toBe(3);
    // Once the time is spent the iframes are not even asked for.
    expect(built.journal.children).toHaveLength(read.read);
  });

  it("has the limits that were decided", () => {
    expect([FRAMES_MAX, FRAME_DEPTH_MAX, FRAME_MS, FRAMES_TOTAL_MS]).toEqual([20, 3, 5000, 20000]);
  });
});

describe("readFrames: the budget that all the documents share", () => {
  it("gives the next iframe only what the ones before it left", async () => {
    const eight: Doc = {
      elements: Array.from({ length: 8 }, (_, index) => ({
        selector: `#e${String(index)}`,
        x: 1,
        y: 1,
      })),
    };
    const built = topOf({ frames: { "#a": eight, "#b": eight } }, { rawCount: 4990 });
    const read = await run(built);
    expect(built.journal.collected.map((call) => call.max)).toEqual([10, 2]);
    expect(read.read).toBe(2);
  });

  it("gives the next iframe only the part of the scan that the ones before it left", async () => {
    const looked: Doc = { elements: [{ selector: "#e", x: 1, y: 1 }], visited: 30 };
    const built = topOf({ frames: { "#a": looked, "#b": looked } }, { visited: 10 });
    await run(built);
    expect(built.journal.collected.map((call) => call.visitMax)).toEqual([
      VISIT_TOTAL_MAX - 10,
      VISIT_TOTAL_MAX - 40,
    ]);
  });

  it("does not read an iframe when no room is left, and says the scan stopped", async () => {
    const built = topOf({ frames: { "#a": inner } }, { rawCount: 5000 });
    const read = await run(built);
    expect(read.read).toBe(0);
    expect(read.found).toBe(1);
    expect(read.scanStopped).toBe(true);
    expect(built.journal.children).toEqual([]);
  });

  it("does not read an iframe when the whole budget of the scan is spent", async () => {
    const built = topOf({ frames: { "#a": inner } }, { visited: VISIT_TOTAL_MAX });
    const read = await run(built);
    expect(read.read).toBe(0);
    expect(read.scanStopped).toBe(true);
  });

  it("says that the scan stopped when an iframe stopped at its limit", async () => {
    const read = await run(topOf({ frames: { "#a": { ...inner, reachedMax: true } } }));
    expect(read.scanStopped).toBe(true);
  });
});

describe("readFrames: what is out of the picture", () => {
  it("does not open an iframe that the picture does not show, and does not count it", async () => {
    const built = topOf({ frames: { "#a": inner } });
    built.top.frames = [frameAt("#a", 100, 6000)];
    const read = await run(built);
    expect(read.read).toBe(0);
    expect(read.found).toBe(0);
    expect(built.journal.children).toEqual([]);
  });

  it("does not open an iframe in an iframe that its parent does not show", async () => {
    // The parent shows 50 x 50 pixels of its document; the iframe in it starts far below that.
    const built = topOf({
      frames: {
        "#a": {
          at: { x: 0, y: 0, width: 50, height: 50 },
          elements: [{ selector: "#in", x: 5, y: 5 }],
          frames: { "#b": { ...inner, at: { x: 0, y: 400, width: 100, height: 100 } } },
        },
      },
    });
    const read = await run(built);
    expect(read.read).toBe(1);
    expect(read.found).toBe(1);
    expect(built.journal.children).toEqual(["#a"]);
  });
});

describe("readFrames: what goes wrong in an iframe is not the failure of the capture", () => {
  it.each([
    ["it is gone when it is looked for", { failIn: "child" as const }],
    ["it is closed while it is made still", { failIn: "prepare" as const }],
    ["its page is replaced while it is read", { failIn: "collect" as const }],
    ["it answers with something that is not a result", { result: "nope" }],
    ["it answers with a result that has no list of elements", { result: { title: "" } }],
  ])("skips an iframe when %s, and reads the one after it", async (_why, bad) => {
    const built = topOf({ frames: { "#bad": { ...inner, ...bad }, "#good": inner } });
    const read = await run(built);
    expect(read.read).toBe(1);
    expect(read.found).toBe(2);
    expect(read.elements.map((element) => element.selector)).toEqual(["#good |> #inner"]);
  });

  it("skips an iframe that fails with a FlawDotError that is not a cancellation", async () => {
    const built = topOf({
      frames: {
        "#bad": { ...inner, failIn: "collect", failWith: new FlawDotError("TIMEOUT", "no") },
        "#good": inner,
      },
    });
    expect((await run(built)).read).toBe(1);
  });

  it("stops with the cancellation when the capture is cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const built = topOf({ frames: { "#a": inner } });
    await expect(run(built, { signal: controller.signal })).rejects.toMatchObject({
      code: "CANCELLED",
    });
  });

  it("stops with the cancellation when the capture is cancelled while an iframe is read", async () => {
    const controller = new AbortController();
    const built = topOf({ frames: { "#a": { ...inner, delay: 300 } } });
    const pending = run(built, { signal: controller.signal });
    setTimeout(() => controller.abort(), 30);
    await expect(pending).rejects.toMatchObject({ code: "CANCELLED" });
  });
});

describe("untilStill: do it again when an iframe changed while it was done", () => {
  it("does it once when no iframe changed", async () => {
    let runs = 0;
    const result = await untilStill(
      async () => {
        runs += 1;
        return "first";
      },
      () => 0,
    );
    expect(runs).toBe(1);
    expect(result).toBe("first");
  });

  it("does it again, and gives the second result, when an iframe changed during the first", async () => {
    let runs = 0;
    let changes = 0;
    const result = await untilStill(
      async () => {
        runs += 1;
        if (runs === 1) changes += 1;
        return `run ${String(runs)}`;
      },
      () => changes,
    );
    expect(runs).toBe(2);
    expect(result).toBe("run 2");
  });

  it("stops after the rounds that are allowed, and gives the last result, when it never stays still", async () => {
    let runs = 0;
    let changes = 0;
    const result = await untilStill(
      async () => {
        runs += 1;
        changes += 1;
        return runs;
      },
      () => changes,
    );
    expect(runs).toBe(FRAME_READ_ROUNDS);
    expect(result).toBe(FRAME_READ_ROUNDS);
  });

  it("does not do it again for a change that came before it started", async () => {
    let runs = 0;
    await untilStill(
      async () => {
        runs += 1;
      },
      () => 5,
    );
    expect(runs).toBe(1);
  });

  it("passes on what stops it", async () => {
    await expect(
      untilStill(
        () => Promise.reject(new FlawDotError("CANCELLED", "no")),
        () => 0,
      ),
    ).rejects.toMatchObject({ code: "CANCELLED" });
  });

  it("allows three rounds", () => {
    expect(FRAME_READ_ROUNDS).toBe(3);
  });
});
