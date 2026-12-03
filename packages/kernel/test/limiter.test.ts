import { FlawDotError } from "@flawdot/core-model";
import { describe, expect, it } from "vitest";
import { createLimiter } from "../src/limiter.js";

/** A job that stays open until the test lets it end, and tells how many are open at the same time. */
function gate() {
  let open = 0;
  let peak = 0;
  const finishers: (() => void)[] = [];
  const started: string[] = [];
  const job = (name: string) => async () => {
    started.push(name);
    open += 1;
    peak = Math.max(peak, open);
    await new Promise<void>((resolve) => finishers.push(resolve));
    open -= 1;
    return name;
  };
  const finishOne = () => finishers.shift()?.();
  return { job, finishOne, started, peak: () => peak };
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("createLimiter", () => {
  it("never runs more jobs at the same time than it was given", async () => {
    const limit = createLimiter(2);
    const g = gate();

    const all = Promise.all(["a", "b", "c", "d", "e"].map((name) => limit(g.job(name))));
    await flush();
    expect(g.started).toEqual(["a", "b"]);
    for (let i = 0; i < 5; i += 1) {
      g.finishOne();
      await flush();
    }

    await expect(all).resolves.toEqual(["a", "b", "c", "d", "e"]);
    expect(g.peak()).toBe(2);
  });

  it("starts the waiting jobs in the order in which they came", async () => {
    const limit = createLimiter(1);
    const g = gate();

    const all = Promise.all(["a", "b", "c"].map((name) => limit(g.job(name))));
    for (let i = 0; i < 3; i += 1) {
      await flush();
      g.finishOne();
    }
    await all;

    expect(g.started).toEqual(["a", "b", "c"]);
  });

  it("gives the place back when a job fails, and passes the failure on", async () => {
    const limit = createLimiter(1);

    await expect(limit(() => Promise.reject(new Error("boom")))).rejects.toThrow("boom");

    await expect(limit(() => Promise.resolve("next"))).resolves.toBe("next");
  });

  it("gives the place back when a job throws before it awaits anything", async () => {
    const limit = createLimiter(1);

    await expect(
      limit(() => {
        throw new Error("at once");
      }),
    ).rejects.toThrow("at once");

    await expect(limit(() => Promise.resolve(1))).resolves.toBe(1);
  });

  it.each([0, -1, 1.5, Number.NaN, Infinity])("refuses a limit of %s", (max) => {
    expect(() => createLimiter(max)).toThrow(FlawDotError);
  });
});
