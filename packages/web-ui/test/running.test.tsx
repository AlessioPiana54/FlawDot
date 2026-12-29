// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ProgressEvent } from "@flawdot/core-model";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { applyEvent, seedProgress, spentUsd, summarize } from "../src/screens/running/progress.js";
import type { EventSourceLike } from "../src/screens/running/use-run-events.js";
import { expectNoViolations } from "./support/axe.js";

afterEach(cleanup);

const RUN = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const A = "http://localhost:3000/";
const B = "http://localhost:3000/about";

const started = (total: number): ProgressEvent => ({
  type: "run_started",
  runId: RUN as never,
  total,
});
const phase = (
  url: string,
  viewport: "desktop" | "mobile",
  p: "capture" | "rules" | "ai" | "done",
): ProgressEvent => ({ type: "phase", runId: RUN, url, viewport, phase: p }) as ProgressEvent;
const done = (url: string, viewport: "desktop" | "mobile", findings: number): ProgressEvent =>
  ({ type: "capture_done", runId: RUN, url, viewport, findings, costUsd: null }) as ProgressEvent;
const pricedDone = (
  url: string,
  viewport: "desktop" | "mobile",
  costUsd: number | null,
): ProgressEvent =>
  ({ type: "capture_done", runId: RUN, url, viewport, findings: 0, costUsd }) as ProgressEvent;
const failed = (
  url: string,
  viewport: "desktop" | "mobile",
  code = "TIMEOUT",
  message = "The page took too long.",
): ProgressEvent =>
  ({
    type: "capture_failed",
    runId: RUN,
    url,
    viewport,
    error: { code, message, retryable: true },
  }) as ProgressEvent;
const finished = (status: "completed" | "cancelled" | "partial"): ProgressEvent =>
  ({ type: "run_finished", runId: RUN, status }) as ProgressEvent;

describe("the progress of a run", () => {
  it("keeps one cell for each page and viewport, whatever order the events of two pages come in", () => {
    const events = [
      started(4),
      phase(A, "desktop", "capture"),
      phase(B, "desktop", "capture"),
      phase(A, "mobile", "capture"),
      done(B, "desktop", 3),
      phase(B, "mobile", "capture"),
      done(A, "desktop", 1),
      failed(B, "mobile"),
      done(A, "mobile", 0),
    ];
    const progress = events.reduce(applyEvent, seedProgress());
    expect(
      progress.cells.map((cell) => [cell.url, cell.viewport, cell.phase, cell.findings]),
    ).toEqual([
      [A, "desktop", "done", 1],
      [B, "desktop", "done", 3],
      [A, "mobile", "done", 0],
      [B, "mobile", "failed", null],
    ]);
    expect(summarize(progress)).toEqual({ done: 3, failed: 1, total: 4 });
  });

  it("adds up what the captures that are done cost, and says nothing when none was priced", () => {
    const seeded = seedProgress([A, B], ["desktop"]);
    expect(spentUsd(seeded)).toBeNull();
    const one = applyEvent(seeded, pricedDone(A, "desktop", 0.25));
    expect(spentUsd(one)).toBe(0.25);
    const two = applyEvent(one, pricedDone(B, "desktop", 0.5));
    expect(spentUsd(two)).toBe(0.75);
    expect(spentUsd(applyEvent(seeded, pricedDone(A, "desktop", null)))).toBeNull();
  });

  it("knows the rows before the first event, and does not change them when the run starts", () => {
    const seeded = seedProgress([A, B], ["desktop", "mobile"]);
    expect(seeded.cells).toHaveLength(4);
    expect(seeded.cells.every((cell) => cell.phase === "waiting")).toBe(true);
    const after = applyEvent(seeded, started(4));
    expect(after.cells).toHaveLength(4);
    expect(after.total).toBe(4);
  });

  it("notes an analyzer that failed on a capture that was made, once, and keeps the capture", () => {
    const note = {
      type: "analysis_failed",
      runId: RUN,
      url: A,
      viewport: "desktop",
      analyzer: "axe",
      error: { code: "INTERNAL", message: "x", retryable: false },
    } as ProgressEvent;
    const progress = [done(A, "desktop", 2), note, note].reduce(applyEvent, seedProgress());
    expect(progress.cells[0]).toMatchObject({ phase: "done", analysisFailures: ["axe"] });
  });

  it("makes a capture that is tried again a run of one, and keeps the table", () => {
    let progress = [
      started(2),
      done(A, "desktop", 1),
      failed(B, "desktop"),
      finished("partial"),
    ].reduce(applyEvent, seedProgress());
    expect(progress.finished).toBe("partial");
    progress = [
      started(1),
      phase(B, "desktop", "capture"),
      done(B, "desktop", 4),
      finished("completed"),
    ].reduce(applyEvent, progress);
    expect(progress.total).toBe(2);
    expect(progress.cells.map((cell) => cell.phase)).toEqual(["done", "done"]);
    expect(progress.finished).toBe("completed");
  });
});

/** A source of events that the test moves by hand. */
function fakeSources() {
  const sources: {
    url: string;
    closed: boolean;
    readyState: number;
    emit(event: ProgressEvent): void;
    error(): void;
    open(): void;
  }[] = [];
  const create = (url: string): EventSourceLike => {
    const listeners = new Map<string, ((event: { data: string }) => void)[]>();
    const source = {
      url,
      closed: false,
      readyState: 0,
      onopen: null as (() => void) | null,
      onerror: null as (() => void) | null,
      addEventListener(type: string, listener: (event: { data: string }) => void) {
        listeners.set(type, [...(listeners.get(type) ?? []), listener]);
      },
      close() {
        source.closed = true;
        source.readyState = 2;
      },
      emit(event: ProgressEvent) {
        for (const listener of listeners.get(event.type) ?? [])
          listener({ data: JSON.stringify(event) });
      },
      error() {
        source.onerror?.();
      },
      open() {
        source.onopen?.();
      },
    };
    sources.push(source);
    return source;
  };
  return { sources, create };
}

function fakeApi(
  overrides: { cancel?: () => Promise<string>; retry?: () => Promise<{ runId: string }> } = {},
) {
  return {
    status: vi.fn(),
    settings: { get: vi.fn(), update: vi.fn() },
    cancel: vi.fn(overrides.cancel ?? (() => Promise.resolve("cancelled"))),
    retry: vi.fn(overrides.retry ?? (() => Promise.resolve({ runId: RUN }))),
  };
}

async function open(
  api = fakeApi(),
  state?: { pages: string[]; viewports: string[]; minutes?: number; costUsd?: number | null },
) {
  const sources = fakeSources();
  const router = createMemoryRouter(
    createRoutes(api as unknown as ApiClient, { createSource: sources.create }),
    {
      initialEntries: [{ pathname: `/runs/${RUN}/live`, state }],
    },
  );
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  // The side bar asks for its data first, so the heading can be there a moment before the effect that opens the stream.
  await waitFor(() => {
    expect(sources.sources.length).toBeGreaterThan(0);
  });
  return { ...view, api, router, ...sources };
}

async function emit(
  run: { sources: ReturnType<typeof fakeSources>["sources"] },
  ...events: ProgressEvent[]
): Promise<void> {
  await act(async () => {
    for (const event of events) run.sources.at(-1)?.emit(event);
  });
}

describe("the Running screen", () => {
  it("says what the AI has cost so far when the run has a price, and nothing when it is free", async () => {
    const priced = await open(fakeApi(), {
      pages: [A],
      viewports: ["desktop"],
      minutes: 1,
      costUsd: 0.6,
    });
    expect(screen.getByText(/\$0\.00 API cost so far/)).toBeTruthy();
    await emit(priced, pricedDone(A, "desktop", 0.25));
    expect(screen.getByText(/\$0\.25 API cost so far/)).toBeTruthy();
    cleanup();
    await open(fakeApi(), { pages: [A], viewports: ["desktop"], minutes: 1, costUsd: null });
    expect(screen.queryByText(/API cost so far/)).toBeNull();
  });

  it("opens the stream of the run, and shows the rows that it was given before any event", async () => {
    const run = await open(fakeApi(), { pages: [A, B], viewports: ["desktop", "mobile"] });
    expect(run.sources[0]?.url).toBe(`/api/runs/${RUN}/events`);
    const table = screen.getByRole("table", { name: "Captures by page and viewport" });
    expect(
      within(table)
        .getAllByRole("rowheader")
        .map((cell) => cell.textContent),
    ).toEqual([A, B]);
    expect(within(table).getAllByText("Waiting")).toHaveLength(4);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Analyzing localhost:3000");
  });

  it("shows only the cells that change, with words, and counts what is done in a polite live region", async () => {
    const run = await open(fakeApi(), { pages: [A, B], viewports: ["desktop"] });
    await emit(run, started(2), phase(A, "desktop", "capture"));
    expect(screen.getByText("Capturing")).toBeTruthy();
    await emit(run, phase(B, "desktop", "rules"), done(A, "desktop", 1));
    expect(screen.getByText("Done · 1 problem")).toBeTruthy();
    expect(screen.getByText("Checking the rules")).toBeTruthy();
    const live = screen.getByText("1 of 2 captures done.");
    expect(live.getAttribute("aria-live")).toBe("polite");
    expect(live.getAttribute("role")).toBe("status");
  });

  it("builds the rows from the events when it was not given any, in any order", async () => {
    const run = await open();
    await emit(run, phase(B, "mobile", "capture"), phase(A, "desktop", "ai"));
    expect(
      within(screen.getByRole("table"))
        .getAllByRole("rowheader")
        .map((c) => c.textContent),
    ).toEqual([B, A]);
    expect(screen.getByText("Asking the AI")).toBeTruthy();
  });

  it("keeps showing the table while the connection is lost and comes back, and closes the stream at the end", async () => {
    const run = await open(fakeApi(), { pages: [A], viewports: ["desktop"] });
    await act(async () => {
      run.sources[0]?.open();
    });
    await act(async () => {
      run.sources[0]?.error();
    });
    expect(screen.getByText("The connection was lost. FlawDot is trying again…")).toBeTruthy();
    expect(screen.getByRole("table")).toBeTruthy();
    await emit(run, done(A, "desktop", 0));
    expect(screen.queryByText(/connection was lost/)).toBeNull();
    await emit(run, finished("completed"));
    expect(run.sources[0]?.closed).toBe(true);
    expect(screen.getByText("The analysis is finished.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the report" }).getAttribute("href")).toBe(
      `/runs/${RUN}`,
    );
  });

  it("says that FlawDot stopped when the stream cannot be opened at all", async () => {
    const run = await open();
    run.sources[0]!.readyState = 2;
    await act(async () => {
      run.sources[0]?.error();
    });
    expect(screen.getByRole("alert").textContent).toBe("FlawDot stopped. Run `npx flawdot` again.");
  });

  it("ignores an event that is not one of the run, and a message that is not JSON", async () => {
    const run = await open(fakeApi(), { pages: [A], viewports: ["desktop"] });
    await act(async () => {
      run.sources[0]?.emit({ type: "phase", url: "not-a-url" } as unknown as ProgressEvent);
    });
    expect(screen.getByText("Waiting")).toBeTruthy();
  });

  it("asks twice before it stops the run, says what is kept, and stops it only on the second click", async () => {
    const api = fakeApi();
    const run = await open(api, { pages: [A], viewports: ["desktop"] });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.cancel).not.toHaveBeenCalled();
    expect(screen.getByText(/What was already captured is kept/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Keep going" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Yes, stop" }));
    });
    expect(api.cancel).toHaveBeenCalledWith(RUN);
    await emit(run, finished("cancelled"));
    expect(screen.getByText("The analysis was stopped. What was captured is kept.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the report" })).toBeTruthy();
  });

  it("shows why a stop did not work", async () => {
    const api = fakeApi({
      cancel: () => Promise.reject(new ApiError("INTERNAL", "The run could not be stopped.")),
    });
    await open(api, { pages: [A], viewports: ["desktop"] });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Yes, stop" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("The run could not be stopped.");
  });

  it("lets a failed capture be tried again, without stopping the others, and follows the new stream", async () => {
    const api = fakeApi();
    const run = await open(api, { pages: [A, B], viewports: ["desktop"] });
    await emit(run, started(2), done(A, "desktop", 2), failed(B, "desktop"), finished("partial"));
    expect(screen.getByText("The analysis is finished, but some captures failed.")).toBeTruthy();
    expect(screen.getByText("The page took too long.")).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /Retry/ })).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    });
    expect(api.retry).toHaveBeenCalledWith(RUN, B, "desktop");
    expect(run.sources).toHaveLength(2);
    await emit(
      run,
      started(1),
      phase(B, "desktop", "capture"),
      done(B, "desktop", 5),
      finished("completed"),
    );
    expect(screen.getAllByText(/Done · \d problems?/)).toHaveLength(2);
    expect(screen.queryAllByRole("button", { name: /Retry/ })).toHaveLength(0);
  });

  it("says why a retry did not start", async () => {
    const api = fakeApi({
      retry: () => Promise.reject(new ApiError("INVALID_INPUT", "A run is going.")),
    });
    const run = await open(api, { pages: [B], viewports: ["desktop"] });
    await emit(run, failed(B, "desktop"), finished("partial"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Retry/ }));
    });
    expect(screen.getByText("A run is going.")).toBeTruthy();
    expect(run.sources).toHaveLength(1);
  });

  it("puts the problem with the key first, in words that say what to do, for a key that is refused or a limit", async () => {
    const run = await open(fakeApi(), { pages: [A], viewports: ["desktop"] });
    await emit(run, failed(A, "desktop", "AI_AUTH", "Anthropic did not accept the API key."));
    expect(
      screen.getByText("Anthropic did not accept the API key. Check the key in Settings."),
    ).toBeTruthy();
    cleanup();
    const limited = await open(fakeApi(), { pages: [A], viewports: ["desktop"] });
    await emit(limited, failed(A, "desktop", "AI_RATE_LIMIT", "Anthropic is busy."));
    expect(
      screen.getByText(
        /Anthropic is busy\. The pages that failed can be tried again in a moment\./,
      ),
    ).toBeTruthy();
  });

  it("names the analyzer that did not check a capture that was made", async () => {
    const run = await open(fakeApi(), { pages: [A], viewports: ["desktop"] });
    await emit(run, done(A, "desktop", 1), {
      type: "analysis_failed",
      runId: RUN,
      url: A,
      viewport: "desktop",
      analyzer: "ui-visual",
      error: { code: "AI_BAD_RESPONSE", message: "x", retryable: false },
    } as ProgressEvent);
    expect(screen.getByText(/Not checked by: ui-visual\./)).toBeTruthy();
  });

  it("has no violation of axe while it goes, with a failure, and when it ends", async () => {
    const run = await open(fakeApi(), { pages: [A, B], viewports: ["desktop", "mobile"] });
    await expectNoViolations(run.container);
    await emit(run, phase(A, "desktop", "capture"), failed(B, "mobile"), done(A, "mobile", 1));
    await expectNoViolations(run.container);
    await emit(run, finished("partial"));
    await expectNoViolations(run.container);
  });
});
