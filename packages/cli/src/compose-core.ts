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
import {
  originOf,
  type AiFulfiller,
  type AiMode,
  type ArtifactStore,
  type Clock,
  type ExporterPlugin,
  type KeyVault,
  type SettingsRepository,
} from "@flawdot/core-model";
import { createFetchHttpClient, createUrlDiscovery } from "@flawdot/discovery";
import {
  createMarkdownExporter,
  createPdfExporter,
  createPlaywrightPdfRenderer,
  createPngExporter,
} from "@flawdot/exporters";
import { createFlawDot, createNoAiFulfiller, type FlawDot } from "@flawdot/kernel";
import type { DiscoveryStore } from "@flawdot/mcp-server";
import {
  createDirectoryArtifactStore,
  createKeyVault,
  createPrivateTextFiles,
  createSqliteStorage,
} from "@flawdot/storage";
import { createDiscoveryStore } from "./discovery-store.js";
import { createIdGenerator, systemClock } from "./system.js";

export interface KernelOptions {
  readonly ai?: (mode: AiMode) => AiFulfiller;
}

export interface CoreOptions {
  /** Where FlawDot keeps its data: the database `flawdot.db`, and the screenshots and logins under `artifacts/`. */
  readonly home: string;
  /** For a test: the browser to use instead of Chromium. Whoever gives it still gets it closed by `close()`. */
  readonly browser?: BrowserProvider;
  readonly clock?: Clock;
  /** For a test: how the browser of the login starts, instead of a Chromium with a window. */
  readonly loginLaunch?: LoginSessionDeps["launch"];
  /** For a test: the key that seals the saved logins, instead of the one in the keyring or the file of the home folder. */
  readonly keyVault?: KeyVault;
}

/**
 * What both ways of starting FlawDot share: the adapters, built once. `createKernel` puts them together for the way it
 * is started (the web app at Task 38 asks for "web"). Only the root of composition knows the adapters by name.
 */
export interface CoreGraph {
  readonly settings: Pick<SettingsRepository, "get">;
  /** Where the pages that a discovery found are kept, for the MCP server of a later start. */
  readonly discoveries: DiscoveryStore;
  /** Where the files of a run are: the web server serves the exports from here, by name checked there. */
  readonly artifacts: Pick<ArtifactStore, "pathFor">;
  /** The files that a report can become, by format. The PDF is printed by the shared browser. */
  readonly exporters: Readonly<Record<ExporterPlugin["id"], ExporterPlugin>>;
  /**
   * `ai` says who answers the AI for the mode of a plan. By default nobody does, and then the step of the AI does not
   * run: the AI analyzers are in the kernel all the time, and a plan without AI never asks them.
   */
  createKernel(entry: "web" | "mcp", options?: KernelOptions): FlawDot;
  /** Closes the browser and the database. What was captured and saved stays on disk. Safe to call twice. */
  close(): Promise<void>;
}

export function composeCore(options: CoreOptions): CoreGraph {
  const clock = options.clock ?? systemClock;
  const ids = createIdGenerator(clock);
  // The runs, the sites and the settings are in the database of the home folder: they outlive the process, and the web
  // app and the MCP server share them. It is opened here, so a folder that cannot hold it stops FlawDot at the start.
  const storage = createSqliteStorage({ home: options.home, clock });
  // The logins are sealed with a key of the keyring (or a file of the home folder). The key is not asked here: it is asked
  // the first time a login is saved or read, so a start that never uses a login never wakes a locked keychain.
  const artifacts = createDirectoryArtifactStore(join(options.home, "artifacts"), {
    keys: options.keyVault ?? createKeyVault({ home: options.home }),
  });
  const browser = options.browser ?? createChromiumProvider();
  const input = { id: "url" as const, ...createUrlCapture({ browser, artifacts, clock }) };
  // The discovery reads the pages that a script builds in the same browser as the captures: one Chromium, which `close()` closes.
  const discovery = createUrlDiscovery({
    http: createFetchHttpClient(),
    rendered: createRenderedLinks({
      browser,
      // The pages of a site that needs a login are read as the user who logged in sees them.
      // Looking at a site does not save it: a site that was never analyzed or logged in to has no project, so no login.
      loginFor: async (origin) => {
        const project = (await storage.projects.list()).find(
          (candidate) => originOf(candidate.origin) === originOf(origin),
        );
        return project === undefined ? undefined : loginForSite(artifacts, project.id, origin);
      },
    }),
  });
  // The window of the login is a browser of its own: the shared one has no window, and closes when FlawDot does.
  const login = createLoginSession({
    launch: options.loginLaunch ?? launchVisibleChromium,
    artifacts,
  });
  const analyzer = createAxeAnalyzer({ catalog: defaultCatalog, wcag: WCAG_CRITERIA });
  const annotator = createSharpAnnotator({ artifacts });

  // What a discovery found is kept next to the logins, in a folder of its own that only the user can open.
  const discoveries = createDiscoveryStore({
    files: createPrivateTextFiles({ root: join(options.home, "discoveries") }),
    clock,
  });

  return {
    settings: storage.settings,
    discoveries,
    artifacts,
    exporters: {
      png: createPngExporter({ artifacts }),
      markdown: createMarkdownExporter({ artifacts }),
      pdf: createPdfExporter({ artifacts, renderer: createPlaywrightPdfRenderer({ browser }) }),
    },
    createKernel: (entry, kernelOptions) =>
      createFlawDot({
        entry,
        inputs: [input],
        discovery,
        login,
        sessions: artifacts,
        analyzers: [analyzer, ...aiAnalyzers],
        repos: storage,
        annotator,
        clock,
        ids,
        // The key of the web app (Task 35) is connected here; Claude Code is connected by `composeMcp`.
        ai: kernelOptions?.ai ?? (() => createNoAiFulfiller()),
      }),
    async close() {
      // The database is closed whatever the browser does; a browser that fails to close is still told to the caller.
      try {
        await browser.close();
      } finally {
        storage.close();
      }
    },
  };
}
