import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  FlawDotError,
  defaultSettings,
  type AnalysisPlan,
  type ExporterPlugin,
  type ProgressEvent,
  type ReportData,
} from "@flawdot/core-model";
import type { RunHandle } from "@flawdot/kernel";
import { vi } from "vitest";
import { createApi, type ApiDeps, type ApiFlawDot } from "../../src/index.js";
import { makeHarness, type Harness } from "./app.js";

export const RUN_A = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
export const RUN_B = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
export const PROJECT = "localhost~3000";
export const FINGERPRINT = "a".repeat(64);

export const PLAN = {
  projectOrigin: "http://localhost:3000",
  pages: [{ url: "http://localhost:3000/", templateKey: "/", templateSize: 1 }],
  viewports: ["desktop"],
  language: "en",
  ai: { kind: "none" },
} satisfies Record<string, unknown>;

/** A run that is going until the test says it is over. Its events are read from the first by whoever asks. */
export function fakeHandle(runId: string, events: readonly ProgressEvent[] = []) {
  let finish: () => void = () => undefined;
  const over = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const handle = {
    runId: runId as RunHandle["runId"],
    events: {
      [Symbol.asyncIterator]() {
        let at = 0;
        return {
          next: async () => {
            if (at < events.length)
              return { done: false as const, value: events[at++] as ProgressEvent };
            await over;
            return { done: true as const, value: undefined };
          },
          return: async () => {
            finish();
            return { done: true as const, value: undefined };
          },
        };
      },
    },
    cancel: () => Promise.resolve(),
    done: over.then(() => ({}) as never),
  } satisfies RunHandle;
  return { handle: handle as RunHandle, finish };
}

export function startedEvents(runId: string): ProgressEvent[] {
  return [
    { type: "run_started", runId: runId as never, total: 1 },
    { type: "phase", url: "http://localhost:3000/", viewport: "desktop", phase: "capturing" },
    {
      type: "capture_done",
      url: "http://localhost:3000/",
      viewport: "desktop",
      findings: 2,
      costUsd: null,
    },
  ] as ProgressEvent[];
}

export interface ApiHarness extends Harness {
  readonly flawdot: { [K in keyof ApiFlawDot]: ReturnType<typeof vi.fn> } & {
    settings: { get: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  };
  readonly apiKey: {
    isSet: ReturnType<typeof vi.fn>;
    set: ReturnType<typeof vi.fn>;
    clear: ReturnType<typeof vi.fn>;
  };
  readonly exported: ReturnType<typeof vi.fn>;
  readonly clock: { now: number };
  readonly report: ReportData;
}

export async function makeApiHarness(
  options: {
    exporters?: ApiDeps["exporters"];
    withExporters?: boolean;
    keyBackend?: "keyring" | "file";
  } = {},
): Promise<ApiHarness> {
  const clock = { now: 1_000_000 };
  const flawdot = {
    analyze: vi.fn((_plan: AnalysisPlan) => fakeHandle(RUN_A).handle),
    cancelRun: vi.fn(() => Promise.resolve("cancelled")),
    retryCapture: vi.fn(() => fakeHandle(RUN_A).handle),
    discover: vi.fn(() =>
      Promise.resolve({
        origin: "http://localhost:3000",
        totalFound: 1,
        groups: [],
        options: [],
        notes: [],
      }),
    ),
    login: vi.fn(() => Promise.resolve({ saved: true, projectId: PROJECT })),
    forgetLogin: vi.fn(() => Promise.resolve()),
    estimate: vi.fn(() => ({ captures: 1, minutes: 1 })),
    report: vi.fn(),
    history: vi.fn(() => Promise.resolve([])),
    setFindingState: vi.fn(() => Promise.resolve({ report: {}, redrawFailed: [] })),
    projects: vi.fn(() => Promise.resolve([{ id: PROJECT }])),
    settings: {
      get: vi.fn(() => Promise.resolve(defaultSettings())),
      update: vi.fn((patch: object) => Promise.resolve({ ...defaultSettings(), ...patch })),
    },
  };
  const apiKey = {
    isSet: vi.fn(() => Promise.resolve(true)),
    set: vi.fn((_key: string) => Promise.resolve<"valid" | "rejected">("valid")),
    clear: vi.fn(() => Promise.resolve()),
  };
  const holder: { h?: Harness } = {};
  const exported = vi.fn();
  const png: ExporterPlugin = {
    id: "png",
    export: async (report) => {
      exported(report);
      const path = join(holder.h?.dir ?? "", "exports", "shot_report.png");
      return { files: [{ path, mediaType: "image/png" }] };
    },
  };
  const report = {
    run: { id: RUN_A },
    pages: [
      {
        url: "http://localhost:3000/",
        viewport: "desktop",
        screenshot: null,
        annotatedPath: null,
        findings: [],
      },
    ],
  } as unknown as ReportData;
  flawdot.report.mockResolvedValue(report);

  const api = createApi({
    flawdot: flawdot as unknown as ApiFlawDot,
    apiKey,
    artifacts: {
      pathFor: (runId, kind, name) => {
        if (!/^[A-Za-z0-9@_-][A-Za-z0-9._@-]*$/.test(name)) {
          throw new FlawDotError("INVALID_INPUT", "bad name");
        }
        return join(holder.h?.dir ?? "", kind === "export" ? "exports" : kind, name);
      },
    },
    exporters: options.exporters ?? (options.withExporters === false ? {} : { png }),
    system: {
      version: "9.9.9",
      browserInstalled: () => Promise.resolve(true),
      ...(options.keyBackend === undefined
        ? {}
        : { keyBackend: () => Promise.resolve(options.keyBackend) }),
    },
    now: () => clock.now,
  });
  const h = await makeHarness(api);
  holder.h = h;
  await import("node:fs/promises").then(async (fs) => {
    await fs.mkdir(join(h.dir, "exports"), { recursive: true });
    await writeFile(join(h.dir, "exports", "shot_report.png"), "PNG-BYTES");
    await writeFile(join(h.dir, "exports", "other.pdf"), "PDF-BYTES");
  });
  return { ...h, flawdot, apiKey, exported, clock, report } as unknown as ApiHarness;
}

export const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
export const asJson = async (response: Response) =>
  (await response.json()) as Record<string, unknown>;
