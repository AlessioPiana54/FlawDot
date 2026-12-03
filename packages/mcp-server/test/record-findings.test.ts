import { afterEach, describe, expect, it } from "vitest";
import { sampleAiRequest } from "@flawdot/test-support";
import { connect, textOf, R1, type Connected } from "./support/connect.js";

const finding = (overrides: Record<string, unknown> = {}) => ({
  mark: 1,
  severity: "medium",
  ruleKey: "weak-affordance",
  title: "A problem",
  explanation: "Why.",
  fix: "How.",
  evidence: null,
  principle: { code: null, label: "A principle" },
  confidence: 0.8,
  ...overrides,
});

let c: Connected | undefined;
afterEach(async () => {
  await c?.close();
  c = undefined;
});

/** A request that waits in the queue, as the kernel would have put it. Its promise is returned to see it settle. */
function ask(connected: Connected, requestId = "req-1") {
  const controller = new AbortController();
  const answered = connected.queue.submit(
    sampleAiRequest({ requestId, runId: R1 }),
    controller.signal,
  );
  answered.catch(() => undefined);
  return { answered, controller };
}

const record = (connected: Connected, args: Record<string, unknown>) =>
  connected.client.callTool({ name: "flawdot_record_findings", arguments: args });

describe("flawdot_record_findings", () => {
  it("is listed, with the answer it takes in its schema", async () => {
    c = await connect({ ai: { kind: "subscription" } });

    const { tools } = await c.client.listTools();

    const tool = tools.find((one) => one.name === "flawdot_record_findings");
    expect(tool?.inputSchema.properties).toHaveProperty("requestId");
    expect(tool?.inputSchema.properties).toHaveProperty("findings");
    expect(tool?.inputSchema.properties).toHaveProperty("applicable");
    expect(tool?.inputSchema.required).not.toContain("applicable");
    expect(tool?.annotations).toMatchObject({ readOnlyHint: false, idempotentHint: false });
  });

  it.each([
    { kind: "none" },
    { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" },
  ] as const)(
    "is not offered when Claude Code is not the one that answers the AI (%j)",
    async (ai) => {
      c = await connect({ ai });

      const { tools } = await c.client.listTools();

      expect(tools.map((tool) => tool.name)).not.toContain("flawdot_record_findings");
    },
  );

  it("tells Claude Code which of its findings will not be in the report, and why, with numbers only", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    const result = await record(c, {
      requestId: "req-1",
      findings: [
        finding({ title: "Fine" }),
        finding({ title: "Unsure", mark: 1, confidence: 0.1 }),
        finding({ title: "Fine" }),
      ],
    });

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("Recorded 3 findings");
    expect(text).toContain("2 will not be in the report");
    expect(text).toContain("finding 2 (mark 1): confidence under 0.3");
    expect(text).toContain("finding 3 (mark 1): the same mark, rule and title as a better finding");
    await expect(answered).resolves.toBeDefined();
  });

  it("says nothing about dropped findings when all of them count", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    ask(c);

    const result = await record(c, { requestId: "req-1", findings: [finding()] });

    expect(textOf(result)).not.toContain("will not be in the report");
  });

  it("gives the answer to the request that waits, and says how many findings it took", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    const result = await record(c, { requestId: "req-1", findings: [finding(), finding()] });

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("Recorded 2 findings");
    expect(textOf(result)).toContain("flawdot_next");
    await expect(answered).resolves.toMatchObject({ findings: [{ mark: 1 }, { mark: 1 }] });
  });

  it("takes an answer with no finding, a tile with no problem", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    const result = await record(c, { requestId: "req-1", findings: [] });

    expect(textOf(result)).toContain("Recorded 0 findings");
    await expect(answered).resolves.toEqual({ findings: [] });
  });

  it("hands over `applicable: false` with the answer, for a tile where the check does not apply", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    const result = await record(c, { requestId: "req-1", findings: [], applicable: false });

    expect(result.isError).toBeFalsy();
    await expect(answered).resolves.toEqual({ findings: [], applicable: false });
  });

  it("hands over nothing about it when the answer does not say: the check applies", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    await record(c, { requestId: "req-1", findings: [finding()] });

    await expect(answered).resolves.not.toHaveProperty("applicable");
  });

  it("refuses an `applicable` that is not a boolean, and the request keeps waiting", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    ask(c);

    const refused = await record(c, { requestId: "req-1", findings: [], applicable: "no" });
    const retried = await record(c, { requestId: "req-1", findings: [], applicable: false });

    expect(refused.isError).toBe(true);
    expect(retried.isError).toBeFalsy();
  });

  it("says that a request is unknown, and where to find the current one", async () => {
    c = await connect({ ai: { kind: "subscription" } });

    const result = await record(c, { requestId: "nope", findings: [] });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/unknown/i);
    expect(textOf(result)).toContain("flawdot_next");
  });

  it("says that a request was already answered", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    ask(c);
    await record(c, { requestId: "req-1", findings: [] });

    const result = await record(c, { requestId: "req-1", findings: [] });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/already/i);
  });

  it("says that a request expired when nobody waits for it any more", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { controller } = ask(c);
    controller.abort();

    const result = await record(c, { requestId: "req-1", findings: [] });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/expired|no longer/i);
  });

  it("refuses a mark that is not in the tile, names it and the ones that are, and keeps the request", async () => {
    c = await connect({ ai: { kind: "subscription" } });
    const { answered } = ask(c);

    const result = await record(c, {
      requestId: "req-1",
      findings: [finding({ mark: 1 }), finding({ mark: 42 })],
    });

    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("42");
    expect(text).toMatch(/marks? (in this tile|of this tile)/i);
    expect(text).toContain("1");
    expect(text).toMatch(/same requestId|try again/i);
    expect(c.queue.peek(R1)?.requestId).toBe("req-1");
    // the same request can still be answered, and then it settles
    await record(c, { requestId: "req-1", findings: [finding({ mark: 1 })] });
    await expect(answered).resolves.toMatchObject({ findings: [{ mark: 1 }] });
  });

  describe("a call that is not valid", () => {
    it.each([
      ["a key that was not asked for", { requestId: "req-1", findings: [], extra: 1 }],
      [
        "a text that is too long",
        { requestId: "req-1", findings: [finding({ title: "x".repeat(5000) })] },
      ],
      ["a confidence above 1", { requestId: "req-1", findings: [finding({ confidence: 2 })] }],
      [
        "a finding with a key that was not asked for",
        { requestId: "req-1", findings: [{ ...finding(), position: 3 }] },
      ],
      ["no request id", { findings: [] }],
    ])("is an error with %s, and the request is not used", async (_label, args) => {
      c = await connect({ ai: { kind: "subscription" } });
      ask(c);

      const result = await record(c, args);

      expect(result.isError).toBe(true);
      expect(c.queue.peek(R1)?.requestId).toBe("req-1");
    });

    it("is an error, with a short text, when there are far too many findings", async () => {
      c = await connect({ ai: { kind: "subscription" } });
      ask(c);

      const result = await record(c, {
        requestId: "req-1",
        findings: Array.from({ length: 5000 }, () => ({})),
      });

      expect(result.isError).toBe(true);
      expect(textOf(result).length).toBeLessThan(2000);
      expect(c.queue.peek(R1)?.requestId).toBe("req-1");
    });
  });
});
