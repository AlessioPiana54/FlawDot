import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFakeProvider } from "@flawdot/ai-provider";
import type { AiFulfillment, AiProvider } from "@flawdot/core-model";
import { sampleAiRequest, sampleAiResponse } from "@flawdot/test-support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runRecording } from "../record/run-record.js";

let out: string;
beforeEach(async () => {
  out = await mkdtemp(join(tmpdir(), "flawdot-record-test-"));
});
afterEach(async () => {
  await rm(out, { recursive: true, force: true });
});

const ANSWER: AiFulfillment = { response: sampleAiResponse(), model: "claude-sonnet-5-5" };

/** A provider that says it is the real one, counts its calls and costs a known amount. */
function realLooking() {
  const run = vi.fn<AiProvider["run"]>(() => Promise.resolve(ANSWER));
  const estimate = vi.fn<AiProvider["estimate"]>((requests) =>
    Promise.resolve({
      inputTokens: 1000 * requests.length,
      outputTokens: 800 * requests.length,
      usd: 0.0333 * requests.length,
    }),
  );
  const provider: AiProvider = { id: "claude", estimate, run };
  return { provider, run, estimate };
}

const lines = () => {
  const said: string[] = [];
  return { said, log: (line: string) => said.push(line) };
};

describe("the recorder of the fixtures", () => {
  it("says what it would cost and spends nothing without the confirmation", async () => {
    const { provider, run } = realLooking();
    const { said, log } = lines();
    const outcome = await runRecording({
      requests: [sampleAiRequest(), sampleAiRequest({ tile: 1 })],
      provider,
      tier: "accurate",
      outDir: out,
      confirm: false,
      log,
      signal: new AbortController().signal,
    });
    expect(outcome.spent).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(await readdir(out)).toEqual([]);
    expect(said[0]).toBe(
      "2 requests for the accurate level: about 2000 tokens in, 1600 out, ~$0.07 of Anthropic API cost.",
    );
    expect(said[1]).toContain("Dry run: nothing was spent");
  });

  it("records the answers when it is confirmed, and the fake provider can replay them", async () => {
    const { provider, run } = realLooking();
    const { said, log } = lines();
    const outcome = await runRecording({
      requests: [sampleAiRequest()],
      provider,
      tier: "economy",
      outDir: out,
      confirm: true,
      log,
      signal: new AbortController().signal,
    });
    expect(outcome.spent).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run.mock.calls[0]?.[1]).toBe("economy");
    expect((await readdir(out)).filter((name) => name.endsWith(".json"))).toHaveLength(1);
    expect(said.at(-1)).toBe(`Saved 1 answers in ${out}; 0 were already there.`);
    const replay = await createFakeProvider({ fixturesDir: out }).run(
      sampleAiRequest(),
      "accurate",
      new AbortController().signal,
    );
    expect(replay.response).toEqual(sampleAiResponse());
  });

  it("does not ask again for a request that already has its answer", async () => {
    const { provider, run } = realLooking();
    const base = {
      requests: [sampleAiRequest()],
      provider,
      tier: "accurate",
      outDir: out,
      confirm: true,
      log: () => undefined,
      signal: new AbortController().signal,
    } as const;
    await runRecording(base);
    const again = await runRecording(base);
    expect(run).toHaveBeenCalledTimes(1);
    expect(again.result?.skipped).toBe(1);
  });

  it("says less than a cent for a small cost, and refuses the fake provider, which has nothing to record", async () => {
    const small = realLooking();
    small.estimate.mockResolvedValueOnce({ inputTokens: 10, outputTokens: 10, usd: 0.001 });
    const { said, log } = lines();
    await runRecording({
      requests: [sampleAiRequest()],
      provider: small.provider,
      tier: "economy",
      outDir: out,
      confirm: false,
      log,
      signal: new AbortController().signal,
    });
    expect(said[0]).toContain("less than $0.01");
    const fake = createFakeProvider({ fixturesDir: out });
    await expect(
      runRecording({
        requests: [sampleAiRequest()],
        provider: fake,
        tier: "accurate",
        outDir: out,
        confirm: true,
        log: () => undefined,
        signal: new AbortController().signal,
      }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});
