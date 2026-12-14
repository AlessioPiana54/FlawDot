import { describe, expect, it, vi } from "vitest";
import { createConfirm, type ElicitRequest, type ElicitResponse } from "../src/confirm.js";

const ask = (
  respond: (request: ElicitRequest) => Promise<ElicitResponse>,
  overrides: {
    capabilities?: Parameters<typeof createConfirm>[0]["capabilities"];
    signal?: AbortSignal;
  } = {},
) => {
  const log = vi.fn();
  const elicit = vi.fn(respond);
  const confirm = createConfirm({
    capabilities: { elicitation: {} },
    elicit,
    signal: new AbortController().signal,
    log,
    ...overrides,
  });
  return { confirm, elicit, log };
};

describe("whether the client can be asked", () => {
  it("can not when the client did not say it can elicit", () => {
    const { confirm } = ask(() => Promise.resolve({ action: "accept" }), { capabilities: {} });
    expect(confirm).toBeUndefined();
  });

  it("can not when the client did not tell its capabilities at all", () => {
    const { confirm } = ask(() => Promise.resolve({ action: "accept" }), {
      capabilities: undefined,
    });
    expect(confirm).toBeUndefined();
  });

  it("can when it says it can with nothing more: that means a form", () => {
    expect(ask(() => Promise.resolve({ action: "accept" })).confirm).toBeDefined();
  });

  it("can when it says it can do forms", () => {
    const { confirm } = ask(() => Promise.resolve({ action: "accept" }), {
      capabilities: { elicitation: { form: {} } },
    });
    expect(confirm).toBeDefined();
  });

  it("can not when it can only open an address, because a yes or no is a form", () => {
    const { confirm } = ask(() => Promise.resolve({ action: "accept" }), {
      capabilities: { elicitation: { url: {} } },
    });
    expect(confirm).toBeUndefined();
  });
});

describe("the question", () => {
  it("is the message with a form of one box to tick", async () => {
    const { confirm, elicit } = ask(() =>
      Promise.resolve({ action: "accept", content: { confirm: true } }),
    );

    await confirm?.("6 captures, about 1 minute. Start?");

    expect(elicit).toHaveBeenCalledOnce();
    expect(elicit.mock.calls[0]?.[0]).toEqual({
      mode: "form",
      message: "6 captures, about 1 minute. Start?",
      requestedSchema: {
        type: "object",
        properties: { confirm: { type: "boolean", title: "Start the analysis" } },
        required: ["confirm"],
      },
    });
  });

  it("is a yes when the box is ticked", async () => {
    const { confirm } = ask(() =>
      Promise.resolve({ action: "accept", content: { confirm: true } }),
    );
    expect(await confirm?.("Start?")).toBe(true);
  });

  it.each([
    ["the box is left empty", { action: "accept", content: { confirm: false } }],
    ["the form comes back with nothing in it", { action: "accept" }],
    ["the answer is not a boolean", { action: "accept", content: { confirm: "yes" } }],
    ["the user declines", { action: "decline" }],
    ["the user dismisses the question", { action: "cancel" }],
  ] as const)("is a no when %s", async (_label, response) => {
    const { confirm } = ask(() => Promise.resolve(response));
    expect(await confirm?.("Start?")).toBe(false);
  });
});

describe("a client that fails to ask", () => {
  it("is not a no: the question could not be asked, and the detail goes to the log", async () => {
    const { confirm, log } = ask(() => Promise.reject(new Error("the form did not open")));

    expect(await confirm?.("Start?")).toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
    expect(String(log.mock.calls[0]?.[0])).toContain("the form did not open");
  });

  it("goes on as a cancel when the call itself was cancelled", async () => {
    const controller = new AbortController();
    const { confirm } = ask(
      () => {
        controller.abort();
        return Promise.reject(new Error("aborted"));
      },
      { signal: controller.signal },
    );

    await expect(confirm?.("Start?")).rejects.toThrow("aborted");
  });
});
