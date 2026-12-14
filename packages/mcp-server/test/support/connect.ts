import { vi } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { defaultSettings, type AnalysisPlan, type ReportData } from "@flawdot/core-model";
import { runId } from "@flawdot/test-support";
import { createMcpServer, type McpServerDeps } from "../../src/index.js";
import { createRequestQueue, type RequestQueue } from "../../src/request-queue.js";
import { fakeHandle, type FakeHandle } from "./fake-handle.js";
import { makeReport } from "./report.js";
import { stubKernel } from "./stub-kernel.js";

// A 1x1 picture. The server does not look into it: it goes through as the reader gave it.
export const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const R1 = runId(1);
export const R2 = runId(2);

export interface Connected {
  readonly client: Client;
  readonly server: ReturnType<typeof createMcpServer>;
  /** The queue of the requests for Claude Code: a test puts requests in it, as the kernel would. */
  readonly queue: RequestQueue;
  /** The run that the next `analyze` hands out. Tests drive it by hand. */
  readonly handles: FakeHandle[];
  readonly analyze: ReturnType<typeof vi.fn<(plan: AnalysisPlan) => FakeHandle>>;
  readonly report: ReturnType<typeof vi.fn<(id: string) => Promise<ReportData>>>;
  readonly logs: string[];
  close(): Promise<void>;
}

/** What the user does with a question that the server asks through the client. */
export type ElicitAnswer =
  | { readonly action: "accept"; readonly content?: Record<string, string | number | boolean> }
  | { readonly action: "decline" | "cancel" };

export interface ConnectOptions {
  /** Kernel functions to script, over the ones that `connect` gives (`analyze` and `report`) and those that fail. */
  readonly kernel?: Partial<McpServerDeps["flawdot"]>;
  /**
   * Makes the client one that can be asked a question (it declares `elicitation`), and answers with `respond`. Without
   * it the client says nothing of the kind, as a client that cannot show a form. `respond` that throws makes the
   * question fail, as a client that says it can and then cannot.
   */
  readonly elicitation?: {
    /** What the client says it can show. Default: nothing more than that it can elicit, which means forms. */
    readonly capability?: { form?: Record<string, never>; url?: Record<string, never> };
    readonly respond: (request: { message: string }) => ElicitAnswer | Promise<ElicitAnswer>;
  };
}

/** A server wired to a client through memory, with a scripted kernel: no browser, no disk, no network. */
export async function connect(
  override: Partial<McpServerDeps> = {},
  options: ConnectOptions = {},
): Promise<Connected> {
  const ids = [R1, R2];
  const handles: FakeHandle[] = [];
  const analyze = vi.fn((_plan: AnalysisPlan): FakeHandle => {
    const handle = fakeHandle(ids[handles.length] ?? R2);
    handles.push(handle);
    return handle;
  });
  const report = vi.fn((_id: string): Promise<ReportData> => Promise.resolve(makeReport()));
  const logs: string[] = [];
  const queue = createRequestQueue();

  const server = createMcpServer({
    flawdot: { ...stubKernel(), analyze, report: (id) => report(id), ...options.kernel },
    settings: { get: () => Promise.resolve(defaultSettings()) },
    images: () => Promise.resolve({ data: PNG_BASE64, mimeType: "image/png" }),
    ai: { kind: "none" },
    inbox: queue,
    version: "1.2.3",
    log: (line) => logs.push(line),
    nextWaitMs: 30,
    ...override,
  });
  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await server.start(serverSide);
  const { elicitation } = options;
  const client = new Client(
    { name: "test", version: "0" },
    elicitation === undefined
      ? undefined
      : { capabilities: { elicitation: elicitation.capability ?? {} } },
  );
  if (elicitation !== undefined) {
    client.setRequestHandler("elicitation/create", async (request) =>
      elicitation.respond({ message: request.params.message }),
    );
  }
  await client.connect(clientSide);

  return {
    client,
    server,
    queue,
    handles,
    analyze,
    report,
    logs,
    close: async () => {
      await client.close();
      await server.stop();
    },
  };
}

type Block = { type: string; text?: string; data?: string; mimeType?: string };

/** The text blocks of a result, joined. */
export const textOf = (result: { content?: unknown }): string =>
  (result.content as Block[])
    .filter((block) => block.type === "text")
    .map((block) => block.text ?? "")
    .join("\n");

export const imagesOf = (result: { content?: unknown }): Block[] =>
  (result.content as Block[]).filter((block) => block.type === "image");
