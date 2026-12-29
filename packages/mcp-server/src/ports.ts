import type { AiMode, ExporterPlugin, PageTarget, SettingsRepository } from "@flawdot/core-model";
import type { FlawDot } from "@flawdot/kernel";
import type { RequestInbox } from "./request-queue.js";
import type { Log } from "./result.js";

/** A picture ready to go in a result: PNG bytes as base64. */
export interface ToolImage {
  readonly data: string;
  readonly mimeType: "image/png";
}

/**
 * Reads the picture at a path and gives it in a size that fits in a message. The server does not touch the file system
 * or an image library: whoever builds it gives this.
 */
export type ImageReader = (path: string) => Promise<ToolImage>;

/**
 * Where what a discovery found is kept between two runs of the server. The server does not touch the file system:
 * whoever builds it gives this. `load` gives nothing for a site that was never saved, a file that cannot be read, or a
 * record that is too old; it never throws, and says nothing about why. `save` replaces what was kept of the site.
 */
export interface DiscoveryStore {
  save(origin: string, pages: readonly PageTarget[]): Promise<void>;
  load(origin: string): Promise<readonly PageTarget[] | undefined>;
}

export interface McpServerDeps {
  /** Only what the tools use of the kernel, so a test gives the functions that the tool under test calls. */
  readonly flawdot: Pick<
    FlawDot,
    | "analyze"
    | "report"
    | "estimate"
    | "discover"
    | "login"
    | "history"
    | "projects"
    | "setFindingState"
    | "cancelRun"
  >;
  /** Where the viewports and the language come from when a call does not say. */
  readonly settings: Pick<SettingsRepository, "get">;
  readonly images: ImageReader;
  /**
   * Who does the AI part of an analysis. The one that builds the server knows, because it is the one that chooses the
   * fulfiller: it is not for a tool to say.
   */
  readonly ai: AiMode;
  /**
   * The side of the queue of the AI that Claude Code uses: the tasks `flawdot_next` hands out and the answers that
   * `flawdot_record_findings` takes. The other side, `submit`, is for the kernel: the one that builds the server gives
   * the same object to both, so the server does not know the fulfiller.
   */
  readonly inbox: RequestInbox;
  readonly version: string;
  /** Where the detail of an unexpected error goes. The cli gives stderr. The server never writes to stdout. */
  readonly log: Log;
  /** How long `flawdot_next` waits for the end of a run before it tells how far it is. Default 20 s. */
  readonly nextWaitMs?: number;
  /** Keeps the pages that discovery found, so that a server started later can analyze them. With none, they last as long as the server runs. */
  readonly discoveryStore?: DiscoveryStore;
  /**
   * The exporters that write the report as a file, by format. `flawdot_export` is in the list of tools only when there are
   * some: the one that builds the server knows which files it can make (a PDF needs a browser).
   */
  readonly exporters?: Readonly<Partial<Record<ExporterPlugin["id"], ExporterPlugin>>>;
}
