import { mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { listenOnSafePort } from "@flawdot/test-support";
import { chromium, type Browser } from "playwright-core";
import type {
  AiAnalysisRequest,
  AiFulfiller,
  AiFulfillment,
  KeyVault,
  SecretStore,
} from "@flawdot/core-model";
import { createNoAiFulfiller } from "@flawdot/kernel";
import { composeCore } from "../src/compose-core.js";
import { composeWeb } from "../src/compose-web.js";

// The whole of FlawDot in one process, as `npx flawdot` puts it together: the real web server, the real built interface,
// Chromium, SQLite and the kernel. Only the three things that cost money or touch the system are replaced: the AI (a
// fulfiller that answers from the marks of the request), the check of the key, and the keyring.

export const UI_DIR = fileURLToPath(new URL("../../web-ui/ui-dist", import.meta.url));

/** The site under test: two pages, with problems that axe can see. `fixed` is set to show the same site after a repair. */
export interface FixtureSite {
  readonly origin: string;
  /** From now on the pages are served without their problems. */
  repair(): void;
  /** From now on every page answers after this many milliseconds, so a run can be looked at while it goes on. */
  slow(ms: number): void;
  close(): Promise<void>;
}

const page = (title: string, body: string, repaired: boolean): string =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body><main><h1>${title}</h1>${body}
<p><a href="/">Home</a> · <a href="/about">About us</a></p>
${repaired ? "" : `<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="240" height="120">`}
<button type="button" style="${repaired ? "" : "color:#bbb;background:#fff"}">Sign up now</button>
</main></body></html>`;

export async function startFixtureSite(): Promise<FixtureSite> {
  let repaired = false;
  let delayMs = 0;
  const server: Server = createServer((request, response) => {
    setTimeout(() => answer(request, response), delayMs);
  });
  const answer = (request: IncomingMessage, response: ServerResponse): void => {
    const path = new URL(request.url ?? "/", "http://x").pathname;
    if (path === "/robots.txt" || path === "/sitemap.xml") {
      response.statusCode = 404;
      response.end();
      return;
    }
    response.setHeader("content-type", "text/html");
    response.end(
      path === "/about"
        ? page("About us", "<p>We make small things.</p>", repaired)
        : page("Home", "<p>Welcome to the fixture site.</p>", repaired),
    );
  };
  await listenOnSafePort(server);
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return {
    origin: `http://127.0.0.1:${String(port)}`,
    repair: () => {
      repaired = true;
    },
    slow: (ms) => {
      delayMs = ms;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

/** The AI of the tests: one suggestion on the first element of every tile, so the report has problems of both kinds. */
export function fakeAi(calls: AiAnalysisRequest[]): AiFulfiller {
  return {
    mode: "byok",
    fulfill(request): Promise<AiFulfillment | "not_analyzed"> {
      calls.push(request);
      const mark = request.elements[0]?.mark;
      return Promise.resolve({
        model: "claude-sonnet-5-5",
        response: {
          findings:
            mark === undefined || request.tile !== 0
              ? []
              : [
                  {
                    mark,
                    severity: "medium",
                    ruleKey: "weak-affordance",
                    title: "The picture does not say what it is for",
                    explanation: "A visitor cannot tell what the picture is.",
                    fix: "Say in words what the picture shows.",
                    evidence: null,
                    principle: { code: null, label: "Recognition rather than recall" },
                    confidence: 0.8,
                  },
                ],
        },
      });
    },
  };
}

const memoryVault = (): KeyVault => {
  const key = new Uint8Array(32).fill(7);
  return {
    get: () => Promise.resolve(key),
    getOrCreate: () => Promise.resolve(key),
    clear: () => Promise.resolve(),
  };
};

const memorySecrets = (): SecretStore => {
  let apiKey: string | null = null;
  return {
    getApiKey: () => Promise.resolve(apiKey),
    setApiKey: (value) => {
      apiKey = value;
      return Promise.resolve();
    },
    clearApiKey: () => {
      apiKey = null;
      return Promise.resolve();
    },
  };
};

export interface Harness {
  /** The address that opens FlawDot in the browser, with the token and the secret of the page. */
  readonly url: string;
  readonly site: FixtureSite;
  readonly aiCalls: AiAnalysisRequest[];
  readonly browser: Browser;
  close(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const home = mkdtempSync(join(tmpdir(), "flawdot-ui-e2e-"));
  const site = await startFixtureSite();
  const aiCalls: AiAnalysisRequest[] = [];
  const core = composeCore({ home, keyVault: memoryVault() });
  const server = composeWeb(
    {
      ...core,
      createKernel: (entry) =>
        core.createKernel(entry, {
          ai: (mode) => (mode.kind === "byok" ? fakeAi(aiCalls) : createNoAiFulfiller()),
        }),
    },
    {
      version: "0.0.0",
      home,
      uiDir: UI_DIR,
      log: () => undefined,
      secrets: memorySecrets(),
      probeKey: (key) => Promise.resolve(key.includes("refused") ? "rejected" : "valid"),
    },
  );
  const started = await server.start();
  const browser = await chromium.launch();
  return {
    url: `${started.url}#p=${started.pageSecret}`,
    site,
    aiCalls,
    browser,
    async close() {
      await browser.close();
      await server.stop();
      await core.close();
      await site.close();
      rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
    },
  };
}
