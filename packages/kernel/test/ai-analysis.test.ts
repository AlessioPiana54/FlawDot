import {
  FlawDotError,
  parseAiResponse,
  type AiAnalysisRequest,
  type AiAnalyzer,
  type AiFulfillment,
  type AbortSignalLike,
  type FindingDraft,
} from "@flawdot/core-model";
import { sampleAiRequest, sampleCapture, sampleTiledCapture } from "@flawdot/test-support";
import { describe, expect, it } from "vitest";
import { analyzeWithAi, draftsOfTiles, isNotApplicable } from "../src/ai-analysis.js";

const signal = new AbortController().signal;

const finding = (mark: number | null, confidence: number, title: string) => ({
  mark,
  severity: "medium",
  ruleKey: "weak-affordance",
  title,
  explanation: "Why.",
  fix: "How.",
  evidence: null,
  principle: { code: null, label: "P" },
  confidence,
});
const fulfillment = (...findings: ReturnType<typeof finding>[]): AiFulfillment => ({
  response: parseAiResponse({ findings }),
  model: "claude-code",
});

/** An answer that says whether the check applies to the tile, with the findings it made (none by default). */
const verdict = (
  applicable: boolean | undefined,
  ...findings: ReturnType<typeof finding>[]
): AiFulfillment => ({
  response: parseAiResponse({ findings, ...(applicable === undefined ? {} : { applicable }) }),
  model: "claude-code",
});

/** An AI analyzer that asks one question for each tile, and whose merge keeps what it is given in tile order. */
function analyzer(overrides: Partial<AiAnalyzer> = {}): AiAnalyzer {
  return {
    kind: "ai",
    id: "ux-usability",
    category: "ux",
    ruleKeys: new Set(["weak-affordance"]),
    buildRequests: (capture) =>
      (capture.tiles ?? [{ index: 0 }]).map((tile) =>
        sampleAiRequest({
          tile: tile.index,
          analyzer: "ux-usability",
          promptVersion: "ux-usability@1",
        }),
      ),
    mergeTileDrafts: (perTile) => perTile.flat(),
    ...overrides,
  };
}

type Ask = (request: AiAnalysisRequest) => Promise<AiFulfillment | "not_analyzed">;
const session = (ask: Ask) => ({
  ask: (request: AiAnalysisRequest) => ask(request),
});

describe("draftsOfTiles", () => {
  it("makes the drafts of each answer with the model and category of the analyzer, and joins the tiles", () => {
    const joined: number[] = [];
    const subject = analyzer({
      mergeTileDrafts: (perTile) => {
        joined.push(perTile.length);
        return perTile.flat();
      },
    });

    const drafts = draftsOfTiles(subject, sampleTiledCapture(), [
      fulfillment(finding(1, 0.9, "one")),
      fulfillment(finding(3, 0.9, "three")),
    ]);

    expect(joined).toEqual([2]);
    expect(drafts.map((one: FindingDraft) => one.title)).toEqual(["one", "three"]);
    expect(drafts.every((one) => one.category === "ux")).toBe(true);
    expect(
      drafts.every((one) => one.source.kind === "ai" && one.source.model === "claude-code"),
    ).toBe(true);
  });

  it("drops what toDrafts drops: an element that is not there, and a confidence that is too low", () => {
    const drafts = draftsOfTiles(analyzer(), sampleTiledCapture(), [
      fulfillment(
        finding(99, 0.9, "no such element"),
        finding(1, 0.1, "unsure"),
        finding(2, 0.9, "kept"),
      ),
    ]);

    expect(drafts.map((one) => one.title)).toEqual(["kept"]);
  });
});

describe("isNotApplicable: when a category does not apply to a page", () => {
  const draft = (title: string) =>
    draftsOfTiles(analyzer(), sampleTiledCapture(), [fulfillment(finding(1, 0.9, title))]);

  it("is true when every tile says that the check does not apply and there is no draft", () => {
    expect(isNotApplicable([verdict(false), verdict(false)], [])).toBe(true);
    expect(isNotApplicable([verdict(false)], [])).toBe(true);
  });

  it("is false when a tile does not say it: it is silent, and silence means that the check applies", () => {
    expect(isNotApplicable([verdict(false), verdict(undefined)], [])).toBe(false);
    expect(isNotApplicable([verdict(undefined)], [])).toBe(false);
  });

  it("is false when a tile says that the check applies", () => {
    expect(isNotApplicable([verdict(false), verdict(true)], [])).toBe(false);
    expect(isNotApplicable([verdict(true)], [])).toBe(false);
  });

  it("is false when there is a draft, even if every tile says no: the problem that was seen wins over the flag", () => {
    expect(isNotApplicable([verdict(false), verdict(false)], draft("seen"))).toBe(false);
  });

  it("is false when nothing was answered: a page that nobody looked at is not a page where the check does not apply", () => {
    expect(isNotApplicable([], [])).toBe(false);
  });
});

describe("analyzeWithAi", () => {
  it("is not applicable when every tile says so and none has a problem, and it still tells the prompt version", async () => {
    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(async () => verdict(false)),
      signal,
    );

    expect(result).toEqual({ kind: "not_applicable", promptVersion: "ux-usability@1" });
  });

  it("is analyzed, with no drafts, when only some tiles say that the check does not apply", async () => {
    const ask: Ask = async (request) => verdict(request.tile === 0 ? false : undefined);

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result).toEqual({ kind: "analyzed", drafts: [], promptVersion: "ux-usability@1" });
  });

  it("keeps the problem of a tile that says that the check does not apply, and ignores the flag", async () => {
    const ask: Ask = async (request) =>
      request.tile === 0 ? verdict(false, finding(1, 0.9, "seen")) : verdict(false);

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result.kind).toBe("analyzed");
    if (result.kind === "analyzed") expect(result.drafts.map((one) => one.title)).toEqual(["seen"]);
  });

  it("is not applicable when every tile says so and the problems that came with it were all refused", async () => {
    const result = await analyzeWithAi(
      analyzer(),
      sampleCapture(),
      "en",
      session(async () => verdict(false, finding(99, 0.9, "no such element"))),
      signal,
    );

    expect(result.kind).toBe("not_applicable");
  });

  it("is not analyzed, not not-applicable, when a tile was not answered while the others say that the check does not apply", async () => {
    const ask: Ask = async (request) => (request.tile === 1 ? "not_analyzed" : verdict(false));

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result).toEqual({ kind: "not_analyzed" });
  });

  it("gives the drafts of all the tiles and the version of the prompt", async () => {
    const answers = [fulfillment(finding(1, 0.9, "a")), fulfillment(finding(3, 0.8, "b"))];
    const ask: Ask = async (request) => answers[request.tile] as AiFulfillment;

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result.kind).toBe("analyzed");
    if (result.kind === "analyzed") {
      expect(result.drafts.map((one) => one.title)).toEqual(["a", "b"]);
      expect(result.promptVersion).toBe("ux-usability@1");
    }
  });

  it("is analyzed, with no drafts, when the AI finds nothing", async () => {
    const result = await analyzeWithAi(
      analyzer(),
      sampleCapture(),
      "en",
      session(async () => fulfillment()),
      signal,
    );

    expect(result).toEqual({ kind: "analyzed", drafts: [], promptVersion: "ux-usability@1" });
  });

  it("is not analyzed when nobody answers, whichever tile it is", async () => {
    const ask: Ask = async (request) => (request.tile === 1 ? "not_analyzed" : fulfillment());

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result).toEqual({ kind: "not_analyzed" });
  });

  it("is not analyzed when the analyzer asks nothing", async () => {
    const result = await analyzeWithAi(
      analyzer({ buildRequests: () => [] }),
      sampleCapture(),
      "en",
      session(async () => fulfillment()),
      signal,
    );

    expect(result).toEqual({ kind: "not_analyzed" });
  });

  it("has nothing when one tile fails, even if the others were answered", async () => {
    const ask: Ask = async (request) => {
      if (request.tile === 1) throw new FlawDotError("TIMEOUT", "Too slow.");
      return fulfillment(finding(1, 0.9, "kept?"));
    };

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result).toEqual({
      kind: "failed",
      error: { code: "TIMEOUT", message: "Too slow.", retryable: true },
      report: true,
    });
  });

  it("keeps the error of the first tile in tile order, not of the one that failed first", async () => {
    const ask: Ask = async (request) => {
      if (request.tile === 0) {
        await new Promise<void>((resolve) => setImmediate(resolve));
        throw new FlawDotError("AI_BAD_RESPONSE", "Not valid.");
      }
      throw new FlawDotError("TIMEOUT", "Too slow.");
    };

    const result = await analyzeWithAi(
      analyzer(),
      sampleTiledCapture(),
      "en",
      session(ask),
      signal,
    );

    expect(result.kind === "failed" && result.error.code).toBe("AI_BAD_RESPONSE");
  });

  describe("when a tile times out", () => {
    /** A request that waits until its signal aborts, as a request in the queue of Claude Code does. */
    const waitsForAbort = (given: AbortSignalLike): Promise<never> =>
      new Promise((_resolve, reject) => {
        const stop = () => reject(new FlawDotError("CANCELLED", "The request was given up."));
        if (given.aborted) stop();
        else given.addEventListener("abort", stop, { once: true });
      });
    const twoTiles = (): {
      subject: AiAnalyzer;
      capture: ReturnType<typeof sampleTiledCapture>;
    } => ({
      subject: analyzer(),
      capture: sampleTiledCapture(),
    });

    it("stops the other tiles of the page: the analyzer is lost on this page already, and they would wait their own time", async () => {
      const { subject, capture } = twoTiles();
      const seen: AbortSignalLike[] = [];
      const ask = (request: AiAnalysisRequest, given: AbortSignalLike) => {
        seen.push(given);
        if (request.tile === 1) return Promise.reject(new FlawDotError("TIMEOUT", "Too slow."));
        return waitsForAbort(given);
      };

      const result = await analyzeWithAi(subject, capture, "en", { ask }, signal);

      // The error is the timeout, not the "given up" of the tile that was stopped, though that tile comes first.
      expect(result).toEqual({
        kind: "failed",
        error: { code: "TIMEOUT", message: "Too slow.", retryable: true },
        report: true,
      });
      expect(seen.every((one) => one.aborted)).toBe(true);
    });

    it("does not stop the other tiles for a failure that is not a timeout", async () => {
      const { subject, capture } = twoTiles();
      const seen: AbortSignalLike[] = [];
      const ask = async (request: AiAnalysisRequest, given: AbortSignalLike) => {
        seen.push(given);
        if (request.tile === 1) throw new FlawDotError("AI_BAD_RESPONSE", "Not valid.");
        await new Promise<void>((resolve) => setImmediate(resolve));
        return fulfillment();
      };

      const result = await analyzeWithAi(subject, capture, "en", { ask }, signal);

      expect(result.kind === "failed" && result.error.code).toBe("AI_BAD_RESPONSE");
      expect(seen.some((one) => one.aborted)).toBe(false);
    });

    it("still stops every tile when the run is cancelled, and says nothing about a failure", async () => {
      const { subject, capture } = twoTiles();
      const controller = new AbortController();
      const ask = (_request: AiAnalysisRequest, given: AbortSignalLike) => waitsForAbort(given);

      const pending = analyzeWithAi(subject, capture, "en", { ask }, controller.signal);
      controller.abort();

      expect(await pending).toMatchObject({ kind: "failed", report: false });
    });

    it("leaves no listener on the signal of the run when it is done", async () => {
      const { subject, capture } = twoTiles();
      let listeners = 0;
      const counting: AbortSignalLike = {
        aborted: false,
        addEventListener: () => {
          listeners += 1;
        },
        removeEventListener: () => {
          listeners -= 1;
        },
      };
      const ask = (request: AiAnalysisRequest) =>
        request.tile === 1
          ? Promise.reject(new FlawDotError("TIMEOUT", "Too slow."))
          : Promise.resolve(fulfillment());

      await analyzeWithAi(subject, capture, "en", { ask }, counting);

      expect(listeners).toBe(0);
    });
  });

  it("tells a refused key as any other failure: whether it is the first time is decided when the page is done", async () => {
    const ask: Ask = async () => {
      throw new FlawDotError("AI_AUTH", "Refused.");
    };

    const result = await analyzeWithAi(analyzer(), sampleCapture(), "en", session(ask), signal);

    expect(result).toMatchObject({ kind: "failed", report: true });
  });

  it("never throws: an analyzer that cannot build its requests is a failure, and its text is not leaked", async () => {
    const subject = analyzer({
      buildRequests: () => {
        throw new Error("secret path C:/Users/someone");
      },
    });

    const result = await analyzeWithAi(
      subject,
      sampleCapture(),
      "en",
      session(async () => fulfillment()),
      signal,
    );

    expect(result).toEqual({
      kind: "failed",
      error: {
        code: "INTERNAL",
        message: "The ux-usability analyzer failed unexpectedly on https://example.com.",
        retryable: false,
      },
      report: true,
    });
  });

  it("is a failure when a draft is not valid, as the answer cannot be trusted", async () => {
    const subject = analyzer({
      mergeTileDrafts: () => {
        throw new Error("bad");
      },
    });

    const result = await analyzeWithAi(
      subject,
      sampleCapture(),
      "en",
      session(async () => fulfillment()),
      signal,
    );

    expect(result.kind).toBe("failed");
  });

  it("does not tell a failure that comes with a cancel", async () => {
    const controller = new AbortController();
    const ask: Ask = async () => {
      controller.abort();
      throw new FlawDotError("CANCELLED", "The analysis was cancelled.");
    };

    const result = await analyzeWithAi(
      analyzer(),
      sampleCapture(),
      "en",
      session(ask),
      controller.signal,
    );

    expect(result).toMatchObject({ kind: "failed", report: false });
  });
});
