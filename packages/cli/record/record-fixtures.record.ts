import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { aiAnalyzers } from "@flawdot/analyzer-ai";
import { createAnthropicTransport, createClaudeProvider } from "@flawdot/ai-provider";
import { createChromiumProvider, createUrlCapture } from "@flawdot/capture";
import {
  DEFAULT_VIEWPORTS,
  defaultSettings,
  originOf,
  type AiTier,
  type ViewportName,
} from "@flawdot/core-model";
import { createDirectoryArtifactStore, createMemoryKeyVault } from "@flawdot/storage";
import { expect, test } from "vitest";
import { createIdGenerator, systemClock } from "../src/system.js";
import { runRecording } from "./run-record.js";

// The recorder of the fixtures of the model. MANUAL: it captures one page, builds the requests that the AI analyzers make for
// it and records the answers of the real model, so that the tests can replay them for free. Run it with
//   pnpm --filter @flawdot/cli record-fixtures
// and these variables:
//   ANTHROPIC_API_KEY        the key (it is read here and goes to nobody but Anthropic)
//   FLAWDOT_RECORD_URL       the page to capture
//   FLAWDOT_RECORD_OUT       the folder of the answers (default ./recorded-fixtures)
//   FLAWDOT_RECORD_TIER      accurate (default) or economy
//   FLAWDOT_RECORD_VIEWPORT  desktop (default), tablet or mobile
//   FLAWDOT_RECORD_CONFIRM   "yes" to spend. Without it only the estimate is made (it costs nothing).
// It is never part of a test run: nothing here runs unless the address and the key are given.
const env = process.env;
const url = env["FLAWDOT_RECORD_URL"];
const apiKey = env["ANTHROPIC_API_KEY"];

test.skipIf(url === undefined || apiKey === undefined)(
  "records the answers of the model for one page",
  async () => {
    const tier = (env["FLAWDOT_RECORD_TIER"] ?? "accurate") as AiTier;
    const viewport = (env["FLAWDOT_RECORD_VIEWPORT"] ?? "desktop") as ViewportName;
    const outDir = resolve(env["FLAWDOT_RECORD_OUT"] ?? "recorded-fixtures");
    expect(["accurate", "economy"]).toContain(tier);
    expect(Object.keys(DEFAULT_VIEWPORTS)).toContain(viewport);

    const work = await mkdtemp(join(tmpdir(), "flawdot-record-"));
    const browser = createChromiumProvider();
    try {
      const ids = createIdGenerator(systemClock);
      const artifacts = createDirectoryArtifactStore(join(work, "artifacts"), {
        keys: createMemoryKeyVault(),
      });
      const input = createUrlCapture({ browser, artifacts, clock: systemClock });
      const signal = new AbortController().signal;
      const capture = await input.capture(
        { url: url as string, templateKey: "/", templateSize: 1 },
        DEFAULT_VIEWPORTS[viewport],
        {
          runId: ids.runId(),
          projectId: originOf(url as string) as never,
          limits: defaultSettings().captureLimits,
        },
        signal,
      );
      const requests = aiAnalyzers.flatMap((analyzer) => analyzer.buildRequests(capture, "en"));
      await runRecording({
        requests,
        provider: createClaudeProvider({
          transport: createAnthropicTransport({ apiKey: apiKey as string }),
        }),
        tier,
        outDir,
        confirm: env["FLAWDOT_RECORD_CONFIRM"] === "yes",
        log: (line) => {
          process.stdout.write(`${line}\n`);
        },
        signal,
      });
    } finally {
      await browser.close();
      await rm(work, { recursive: true, force: true });
    }
  },
  600_000,
);
