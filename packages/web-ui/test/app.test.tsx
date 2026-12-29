// @vitest-environment jsdom
import { defaultSettings } from "@flawdot/core-model";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient, type Status } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { expectNoViolations } from "./support/axe.js";
import { page, reportOf } from "./support/fixtures.js";

afterEach(cleanup);

const STATUS: Status = { version: "1.2.3", hasKey: false, node: "24.0.0", browserInstalled: true };

function fakeApi(
  overrides: { status?: () => Promise<Status>; settings?: () => Promise<unknown> } = {},
) {
  return {
    status: vi.fn(overrides.status ?? (() => Promise.resolve(STATUS))),
    projects: vi.fn(() => Promise.resolve([])),
    runs: vi.fn(() => Promise.resolve({ runs: [], page: 1, hasMore: false })),
    settings: {
      get: vi.fn(overrides.settings ?? (() => Promise.resolve(defaultSettings()))),
      update: vi.fn(),
    },
  } as unknown as ApiClient;
}

async function open(path: string, api: ApiClient = fakeApi()) {
  const router = createMemoryRouter(createRoutes(api), { initialEntries: [path] });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  return { ...view, router };
}

describe("the side bar", () => {
  const RUN_A = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
  const RUN_B = "01ARZ3NDEKTSV4RRFFQ69G5FAW";
  const summary = (runId: string, score: number | null) => ({
    runId,
    projectId: "example.com",
    status: "completed",
    entry: "web",
    startedAt: "2026-12-16T14:32:00.000Z",
    finishedAt: "2026-12-16T14:40:00.000Z",
    captures: { total: 2, done: 2, failed: 0, notRun: 0 },
    findings: 3,
    score,
    band: null,
    needsReview: 0,
  });
  const withRuns = () =>
    ({
      ...(fakeApi() as unknown as Record<string, unknown>),
      projects: vi.fn(() =>
        Promise.resolve([
          {
            id: "example.com",
            origin: "https://example.com",
            createdAt: "2026-12-01T10:00:00.000Z",
          },
        ]),
      ),
      runs: vi.fn(() =>
        Promise.resolve({
          runs: [summary(RUN_A, 72), summary(RUN_B, null)],
          page: 1,
          hasMore: false,
        }),
      ),
      report: vi.fn(() => Promise.resolve(reportOf([page([])]))),
    }) as unknown as ApiClient;

  it("shows the site of the last analysis, a place for its report and its latest analyses with their scores", async () => {
    await open("/", withRuns());
    expect(screen.getByLabelText("Site").textContent).toContain("example.com");
    const nav = screen.getByRole("navigation", { name: "Main" });
    const report = within(nav).getByRole("link", { name: "Report" });
    expect(report.getAttribute("href")).toBe(`/runs/${RUN_A}`);
    const runs = within(screen.getByRole("navigation", { name: "Latest analyses" })).getAllByRole(
      "link",
    );
    expect(runs.map((link) => link.getAttribute("href"))).toEqual([
      `/runs/${RUN_A}`,
      `/runs/${RUN_B}`,
    ]);
    expect(runs[0]?.textContent).toContain("72");
    expect(runs[1]?.textContent).toContain("—");
  });

  it("is a menu of the sites when there are several, and goes to the history of the one that is chosen", async () => {
    const two = {
      ...(withRuns() as unknown as Record<string, unknown>),
      projects: vi.fn(() =>
        Promise.resolve([
          {
            id: "example.com",
            origin: "https://example.com",
            createdAt: "2026-12-01T10:00:00.000Z",
          },
          { id: "other.org", origin: "https://other.org", createdAt: "2026-12-02T10:00:00.000Z" },
        ]),
      ),
    } as unknown as ApiClient;
    const { router } = await open("/", two);
    const menu = screen.getByRole("combobox", { name: "Site" });
    expect(
      within(menu)
        .getAllByRole("option")
        .map((option) => option.textContent),
    ).toEqual(["example.com", "other.org"]);
    await act(async () => {
      fireEvent.change(menu, { target: { value: "other.org" } });
    });
    expect(router.state.location.pathname).toBe("/history");
    expect(router.state.location.search).toBe("?project=other.org");
  });

  it("has nothing but the places when there is no analysis yet, and when it cannot ask", async () => {
    await open("/");
    expect(screen.queryByRole("navigation", { name: "Latest analyses" })).toBeNull();
    expect(screen.queryByLabelText("Site")).toBeNull();
    cleanup();
    const failing = {
      ...(fakeApi() as unknown as Record<string, unknown>),
      projects: vi.fn(() => Promise.reject(new Error("no"))),
    } as unknown as ApiClient;
    await open("/", failing);
    expect(screen.getByRole("heading", { level: 1, name: "New analysis" })).toBeTruthy();
    expect(screen.queryByRole("navigation", { name: "Latest analyses" })).toBeNull();
  });

  it("marks the report that is open with aria-current in the list of analyses", async () => {
    await open(`/runs/${RUN_A}`, withRuns());
    const current = within(screen.getByRole("navigation", { name: "Latest analyses" }))
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.getAttribute("href"))).toEqual([`/runs/${RUN_A}`]);
  });
});

describe("the shell", () => {
  it("has a skip link, the main places in a labelled navigation, and the screen in main", async () => {
    await open("/");
    expect(screen.getByRole("link", { name: "Skip to the content" })).toHaveProperty(
      "hash",
      "#main",
    );
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["New analysis", "History", "Settings"]);
    expect(screen.getByRole("main")).toHaveProperty("id", "main");
  });

  it.each([
    ["/", "New analysis"],
    ["/history", "History"],
    ["/settings", "Settings"],
  ])("says where you are on %s with aria-current, and not only with color", async (path, label) => {
    await open(path);
    const nav = screen.getByRole("navigation", { name: "Main" });
    const current = within(nav)
      .getAllByRole("link")
      .filter((link) => link.getAttribute("aria-current") === "page");
    expect(current.map((link) => link.textContent)).toEqual([label]);
  });

  it("has no violation of axe on any screen", async () => {
    for (const path of ["/", "/history", "/settings", "/nowhere"]) {
      const { container, unmount } = await open(path);
      await expectNoViolations(container);
      unmount();
    }
  });
});

describe("the screens", () => {
  it("says that the AI is off without a key, and that Claude is connected with one", async () => {
    await open("/");
    expect(screen.getByText(/Free · rules only, no AI/)).toBeTruthy();
    cleanup();
    await open("/", fakeApi({ status: () => Promise.resolve({ ...STATUS, hasKey: true }) }));
    expect(screen.getByText(/Claude is connected/)).toBeTruthy();
  });

  it("tells how to install Chromium when it is missing", async () => {
    await open(
      "/",
      fakeApi({ status: () => Promise.resolve({ ...STATUS, browserInstalled: false }) }),
    );
    expect(screen.getByRole("alert").textContent).toContain("npx playwright-core install chromium");
  });

  it("shows the settings that the server has", async () => {
    await open("/settings");
    expect(screen.getByText("English")).toBeTruthy();
    expect(screen.getByText("Accurate")).toBeTruthy();
    expect(screen.getByText("desktop, mobile")).toBeTruthy();
  });

  it("says that the page does not exist, inside the shell", async () => {
    await open("/nowhere");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("This page does not exist");
    expect(screen.getByRole("navigation", { name: "Main" })).toBeTruthy();
  });
});

describe("when the server does not answer", () => {
  it("says that FlawDot is not running, with how to start it, as an alert", async () => {
    const offline = () =>
      Promise.reject(new ApiError("OFFLINE", "FlawDot stopped. Run `npx flawdot` again."));
    await open("/", fakeApi({ status: offline }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("FlawDot is not running");
    expect(screen.getByRole("alert").textContent).toBe("FlawDot stopped. Run `npx flawdot` again.");
  });

  it("shows the message of the server for another failure, and never a stack", async () => {
    const failing = () =>
      Promise.reject(new ApiError("INTERNAL", "The database could not be opened."));
    await open("/settings", fakeApi({ settings: failing }));
    expect(screen.getByRole("alert").textContent).toBe("The database could not be opened.");
    expect(document.body.textContent).not.toMatch(/\bat \S+\.(js|ts|tsx):\d+/);
  });

  it("gives a plain message for an error that is not one of the API", async () => {
    const odd = () => Promise.reject(new Error("TypeError: x is not a function at foo.js:1"));
    await open("/settings", fakeApi({ settings: odd }));
    expect(screen.getByRole("alert").textContent).toBe(
      "Something went wrong. Reload the page to try again.",
    );
  });
});
