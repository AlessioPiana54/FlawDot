import { join } from "node:path";
import { aiAnalyzers } from "@flawdot/analyzer-ai";
import { createAxeAnalyzer, defaultCatalog, WCAG_CRITERIA } from "@flawdot/analyzer-rules";
import { createSharpAnnotator } from "@flawdot/annotation";
import {
  createChromiumProvider,
  createLoginSession,
  createRenderedLinks,
  createUrlCapture,
  launchVisibleChromium,
  loginForSite,
  type BrowserProvider,
  type LoginSessionDeps,
} from "@flawdot/capture";
import type { AiFulfiller, AiMode, Clock, SettingsRepository } from "@flawdot/core-model";
import { createFetchHttpClient, createUrlDiscovery } from "@flawdot/discovery";
import { createFlawDot, createNoAiFulfiller, type FlawDot } from "@flawdot/kernel";
import { createDirectoryArtifactStore, createInMemoryStorage } from "@flawdot/storage";
import { createIdGenerator, systemClock } from "./system.js";

export interface KernelOptions {
  readonly ai?: (mode: AiMode) => AiFulfiller;
}

export interface CoreOptions {
  /** Where the screenshots are written, under `artifacts/`. */
  readonly home: string;
  /** For a test: the browser to use instead of Chromium. Whoever gives it still gets it closed by `close()`. */
  readonly browser?: BrowserProvider;
  readonly clock?: Clock;
  /** For a test: how the browser of the login starts, instead of a Chromium with a window. */
  readonly loginLaunch?: LoginSessionDeps["launch"];
}

/**
 * What both ways of starting FlawDot share: the adapters, built once. `createKernel` puts them together for the way it
 * is started (the web app at Task 38 asks for "web"). Only the root of composition knows the adapters by name.
 */
export interface CoreGraph {
  readonly settings: Pick<SettingsRepository, "get">;
  /**
   * `ai` says who answers the AI for the mode of a plan. By default nobody does, and then the step of the AI does not
   * run: the AI analyzers are in the kernel all the time, and a plan without AI never asks them.
   */
  createKernel(entry: "web" | "mcp", options?: KernelOptions): FlawDot;
  /** Closes the browser. What was captured stays on disk. */
  close(): Promise<void>;
}

export function composeCore(options: CoreOptions): CoreGraph {
  const clock = options.clock ?? systemClock;
  const ids = createIdGenerator(clock);
  // The runs live in memory until the database comes (Task 23): the pictures stay on disk, the numbers are lost at exit.
  const storage = createInMemoryStorage({ clock });
  const artifacts = createDirectoryArtifactStore(join(options.home, "artifacts"));
  const browser = options.browser ?? createChromiumProvider();
  const input = { id: "url" as const, ...createUrlCapture({ browser, artifacts, clock }) };
  // The discovery reads the pages that a script builds in the same browser as the captures: one Chromium, which `close()` closes.
  const discovery = createUrlDiscovery({
    http: createFetchHttpClient(),
    rendered: createRenderedLinks({
      browser,
      // The pages of a site that needs a login are read as the user who logged in sees them.
      loginFor: async (origin) =>
        loginForSite(artifacts, (await storage.projects.getOrCreate(origin)).id, origin),
    }),
  });
  // The window of the login is a browser of its own: the shared one has no window, and closes when FlawDot does.
  const login = createLoginSession({
    launch: options.loginLaunch ?? launchVisibleChromium,
    artifacts,
  });
  const analyzer = createAxeAnalyzer({ catalog: defaultCatalog, wcag: WCAG_CRITERIA });
  const annotator = createSharpAnnotator({ artifacts });

  return {
    settings: storage.settings,
    createKernel: (entry, kernelOptions) =>
      createFlawDot({
        entry,
        inputs: [input],
        discovery,
        login,
        analyzers: [analyzer, ...aiAnalyzers],
        repos: storage,
        annotator,
        clock,
        ids,
        // The key of the web app (Task 35) is connected here; Claude Code is connected by `composeMcp`.
        ai: kernelOptions?.ai ?? (() => createNoAiFulfiller()),
      }),
    close: () => browser.close(),
  };
}
