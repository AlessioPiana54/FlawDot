import type { ArtifactStore, ExporterPlugin } from "@flawdot/core-model";
import type { FlawDot } from "@flawdot/kernel";

/** What the routes use of the Facade: the functions, so that a test gives the ones that the route under test calls. */
export type ApiFlawDot = Pick<
  FlawDot,
  | "analyze"
  | "cancelRun"
  | "retryCapture"
  | "discover"
  | "login"
  | "forgetLogin"
  | "estimate"
  | "report"
  | "history"
  | "setFindingState"
  | "projects"
  | "settings"
>;

/** The key of the AI service, as the routes see it: they can say it is there, set it, test it and clear it, never read it. */
export interface ApiKeyPort {
  isSet(): Promise<boolean>;
  /** Tests the key with the service and, if it is accepted, keeps it. `rejected` keeps nothing. */
  set(apiKey: string): Promise<"valid" | "rejected">;
  clear(): Promise<void>;
}

export interface ApiDeps {
  readonly flawdot: ApiFlawDot;
  readonly apiKey: ApiKeyPort;
  /** Where the files of an export are: only `pathFor`, the names are checked there. */
  readonly artifacts: Pick<ArtifactStore, "pathFor">;
  /** The files that a report can become, by format. A format without one is not offered. */
  readonly exporters: Readonly<Partial<Record<ExporterPlugin["id"], ExporterPlugin>>>;
  readonly system: {
    readonly version: string;
    browserInstalled(): Promise<boolean>;
    /** Where the key is kept, for the Settings page: the keychain of the system, or a file that only the user can read. */
    keyBackend?(): Promise<"keyring" | "file" | undefined>;
  };
  /** For a test: the clock of the limit on the attempts with the key. */
  readonly now?: () => number;
}
