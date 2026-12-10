import { describe, expect, it } from "vitest";
import { createLimiter } from "../src/limiter.js";

const gate = () => {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
};

describe("a job that waits for a place, with a signal", () => {
  it("leaves the queue and rejects CANCELLED when the signal is aborted, and never runs", async () => {
    const limit = createLimiter(1);
    const hold = gate();
    const busy = limit(() => hold.promise);
    const controller = new AbortController();
    let ran = false;
    const waiting = limit(async () => {
      ran = true;
    }, controller.signal);

    controller.abort();

    await expect(waiting).rejects.toMatchObject({ code: "CANCELLED" });
    hold.open();
    await busy;
    expect(ran).toBe(false);
  });

  it("does not take the place of the one that comes after: the place goes on to the next waiter", async () => {
    const limit = createLimiter(1);
    const hold = gate();
    const busy = limit(() => hold.promise);
    const controller = new AbortController();
    const left = limit(async () => "left", controller.signal);
    const next = limit(async () => "next");
    controller.abort();
    await expect(left).rejects.toMatchObject({ code: "CANCELLED" });

    hold.open();

    await busy;
    expect(await next).toBe("next");
  });

  it("rejects at once when the signal was aborted before the job came and there is no place", async () => {
    const limit = createLimiter(1);
    const hold = gate();
    const busy = limit(() => hold.promise);
    const controller = new AbortController();
    controller.abort();

    await expect(limit(async () => 1, controller.signal)).rejects.toMatchObject({
      code: "CANCELLED",
    });
    hold.open();
    await busy;
  });

  it("runs a job that had a place whatever the signal does later: the job looks at the signal itself", async () => {
    const limit = createLimiter(1);
    const controller = new AbortController();
    const result = limit(async () => "done", controller.signal);
    controller.abort();
    expect(await result).toBe("done");
  });
});
