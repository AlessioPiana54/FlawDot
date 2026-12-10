import { FlawDotError, parseAiResponse, type AiAnalysisResponse } from "@flawdot/core-model";
import { runId, sampleAiRequest } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { createRequestQueue } from "../src/request-queue.js";

const R1 = runId(1);
const R2 = runId(2);

const finding = (mark: number | null) => ({
  mark,
  severity: "medium",
  ruleKey: "weak-affordance",
  title: "A problem",
  explanation: "Why.",
  fix: "How.",
  evidence: null,
  principle: { code: null, label: "A principle" },
  confidence: 0.8,
});
const answer = (...marks: (number | null)[]): AiAnalysisResponse =>
  parseAiResponse({ findings: marks.map(finding) });

const request = (requestId: string, run = R1) => sampleAiRequest({ requestId, runId: run });
const never = new AbortController().signal;

/** What a promise settled with, once it has: it lets a test see that a promise is still waiting. */
async function settled<T>(promise: Promise<T>) {
  const box: { state: "pending" | "resolved" | "rejected"; value?: T; error?: unknown } = {
    state: "pending",
  };
  promise.then(
    (value) => {
      box.state = "resolved";
      box.value = value;
    },
    (error: unknown) => {
      box.state = "rejected";
      box.error = error;
    },
  );
  await new Promise<void>((resolve) => setImmediate(resolve));
  return box;
}

describe("peek", () => {
  it("is the oldest request of the run that nobody answered, and it does not take it away", () => {
    const queue = createRequestQueue();
    void queue.submit(request("a"), never).catch(() => undefined);
    void queue.submit(request("b"), never).catch(() => undefined);

    expect(queue.peek(R1)?.requestId).toBe("a");
    expect(queue.peek(R1)?.requestId).toBe("a");
  });

  it("sees only the requests of its own run", () => {
    const queue = createRequestQueue();
    void queue.submit(request("other", R2), never).catch(() => undefined);

    expect(queue.peek(R1)).toBeUndefined();
    expect(queue.peek(R2)?.requestId).toBe("other");
  });

  it("goes to the next request once the first is answered", async () => {
    const queue = createRequestQueue();
    const first = queue.submit(request("a"), never);
    void queue.submit(request("b"), never).catch(() => undefined);

    queue.record("a", answer(1));
    await first;

    expect(queue.peek(R1)?.requestId).toBe("b");
  });
});

describe("record", () => {
  it("settles the submit with the answer, and says how many findings it had", async () => {
    const queue = createRequestQueue();
    const waiting = queue.submit(request("a"), never);

    const outcome = queue.record("a", answer(1, null));

    expect(outcome).toEqual({ ok: true, recorded: 2 });
    await expect(waiting).resolves.toEqual(answer(1, null));
  });

  it("refuses a mark that is not in the tile, names it with the marks that are, and keeps the request", async () => {
    const queue = createRequestQueue();
    const waiting = queue.submit(request("a"), never);

    const outcome = queue.record("a", answer(1, 7, 9));

    expect(outcome).toEqual({
      ok: false,
      reason: "unknown_marks",
      marks: [7, 9],
      validMarks: [1],
    });
    expect((await settled(waiting)).state).toBe("pending");
    expect(queue.peek(R1)?.requestId).toBe("a");
    expect(queue.record("a", answer(1))).toEqual({ ok: true, recorded: 1 });
  });

  it("says which findings of the answer will not count, and why, without refusing the answer", () => {
    const queue = createRequestQueue();
    void queue.submit(request("a"), never);
    const unsure = { ...finding(1), title: "Unsure", confidence: 0.1 };
    const twice = { ...finding(1), title: "Twice" };

    const outcome = queue.record("a", parseAiResponse({ findings: [unsure, twice, twice] }));

    expect(outcome).toEqual({
      ok: true,
      recorded: 3,
      ignored: [
        { index: 0, mark: 1, reason: "low_confidence" },
        { index: 2, mark: 1, reason: "duplicate" },
      ],
    });
  });

  it("accepts a problem of the whole page, which has no mark", () => {
    const queue = createRequestQueue();
    void queue.submit(request("a"), never);

    expect(queue.record("a", answer(null))).toEqual({ ok: true, recorded: 1 });
  });

  it("accepts an answer with no finding: a tile that has no problem", () => {
    const queue = createRequestQueue();
    void queue.submit(request("a"), never);

    expect(queue.record("a", answer())).toEqual({ ok: true, recorded: 0 });
  });

  it("says that a request is unknown when nobody asked it", () => {
    expect(createRequestQueue().record("nope", answer(1))).toEqual({
      ok: false,
      reason: "unknown_request",
    });
  });

  it("says that a request was already answered, and does not settle it twice", async () => {
    const queue = createRequestQueue();
    const waiting = queue.submit(request("a"), never);
    queue.record("a", answer(1));
    await waiting;

    expect(queue.record("a", answer(1))).toEqual({ ok: false, reason: "already_recorded" });
  });

  it("says that a request expired when the one that waited for it gave up, and then rejects the submit", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    const waiting = queue.submit(request("a"), controller.signal);

    controller.abort();

    await expect(waiting).rejects.toMatchObject({ code: "CANCELLED" });
    expect(queue.peek(R1)).toBeUndefined();
    expect(queue.record("a", answer(1))).toEqual({ ok: false, reason: "expired" });
  });

  it("forgets the oldest closed requests, so that the record of them stays small", async () => {
    const queue = createRequestQueue();
    for (let index = 0; index < 250; index += 1) {
      const waiting = queue.submit(request(`r${String(index)}`), never);
      queue.record(`r${String(index)}`, answer());
      await waiting;
    }

    expect(queue.record("r249", answer())).toEqual({ ok: false, reason: "already_recorded" });
    expect(queue.record("r0", answer())).toEqual({ ok: false, reason: "unknown_request" });
  });
});

describe("submit", () => {
  it("rejects at once, and keeps nothing, when the signal is already aborted", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    controller.abort();

    const outcome = await settled(queue.submit(request("a"), controller.signal));

    expect(outcome.state).toBe("rejected");
    expect(outcome.error).toBeInstanceOf(FlawDotError);
    expect(queue.peek(R1)).toBeUndefined();
  });

  it("leaves no listener on the signal once the request is answered", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    let listeners = 0;
    const signal = {
      get aborted() {
        return controller.signal.aborted;
      },
      addEventListener: (_type: "abort", listener: () => void) => {
        listeners += 1;
        controller.signal.addEventListener("abort", listener);
      },
      removeEventListener: (_type: "abort", listener: () => void) => {
        listeners -= 1;
        controller.signal.removeEventListener("abort", listener);
      },
    };
    const waiting = queue.submit(request("a"), signal);
    queue.record("a", answer());
    await waiting;

    expect(listeners).toBe(0);
  });
});

describe("whenPending", () => {
  it("is ready at once when a request is already there", async () => {
    const queue = createRequestQueue();
    void queue.submit(request("a"), never).catch(() => undefined);

    expect((await settled(queue.whenPending(R1, never))).state).toBe("resolved");
  });

  it("waits for the next request of the run, and wakes when it comes", async () => {
    const queue = createRequestQueue();
    const waiting = queue.whenPending(R1, never);
    expect((await settled(waiting)).state).toBe("pending");

    void queue.submit(request("a"), never).catch(() => undefined);

    expect((await settled(waiting)).state).toBe("resolved");
  });

  it("is not woken by a request of another run", async () => {
    const queue = createRequestQueue();
    const waiting = queue.whenPending(R1, never);

    void queue.submit(request("other", R2), never).catch(() => undefined);

    expect((await settled(waiting)).state).toBe("pending");
  });

  it("is ready, and does not reject, when its own signal aborts, and leaves nothing waiting", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    const waiting = queue.whenPending(R1, controller.signal);

    controller.abort();

    expect((await settled(waiting)).state).toBe("resolved");
    // a waiter that was left behind would take the next submit: it must not throw or hold the request
    void queue.submit(request("a"), never).catch(() => undefined);
    expect(queue.peek(R1)?.requestId).toBe("a");
  });

  it("is ready at once when its signal is already aborted", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    controller.abort();

    expect((await settled(queue.whenPending(R1, controller.signal))).state).toBe("resolved");
  });
});

describe("a request id that is already waiting", () => {
  it("is refused with INTERNAL, and the request that was waiting is untouched", async () => {
    const queue = createRequestQueue();
    const first = queue.submit(request("a"), never);
    const second = queue.submit(request("a"), never);

    const refused = await settled(second);
    expect(refused.state).toBe("rejected");
    expect(refused.error).toMatchObject({ code: "INTERNAL" });
    expect((await settled(first)).state).toBe("pending");
    expect(queue.peek(R1)?.requestId).toBe("a");

    expect(queue.record("a", answer(null))).toMatchObject({ ok: true });
    expect((await settled(first)).state).toBe("resolved");
  });

  it("does not take the place of the request that was waiting when the one that was refused is aborted", async () => {
    const queue = createRequestQueue();
    const first = queue.submit(request("a"), never);
    const controller = new AbortController();
    const second = queue.submit(request("a"), controller.signal);
    await settled(second);

    controller.abort();

    expect((await settled(first)).state).toBe("pending");
    expect(queue.record("a", answer(null))).toMatchObject({ ok: true });
  });

  it("can be used again once its request was answered: a capture that is made again asks the same questions", async () => {
    const queue = createRequestQueue();
    const first = queue.submit(request("a"), never);
    queue.record("a", answer(null));
    await first;

    const again = queue.submit(request("a"), never);

    expect(queue.peek(R1)?.requestId).toBe("a");
    expect(queue.record("a", answer(null))).toMatchObject({ ok: true });
    await again;
  });

  it("can be used again once its request expired", async () => {
    const queue = createRequestQueue();
    const controller = new AbortController();
    const first = queue.submit(request("a"), controller.signal);
    controller.abort();
    await expect(first).rejects.toMatchObject({ code: "CANCELLED" });
    expect(queue.record("a", answer(null))).toMatchObject({ ok: false, reason: "expired" });

    const again = queue.submit(request("a"), never);

    expect(queue.record("a", answer(null))).toMatchObject({ ok: true });
    await again;
  });
});
