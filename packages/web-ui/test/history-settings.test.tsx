// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { defaultSettings } from "@flawdot/core-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { expectNoViolations } from "./support/axe.js";

afterEach(cleanup);

const PROJECTS = [
  { id: "example.com", origin: "https://example.com", createdAt: "2026-12-01T10:00:00.000Z" },
  { id: "localhost~3000", origin: "http://localhost:3000", createdAt: "2026-12-02T10:00:00.000Z" },
];
const run = (id: string, extra: Record<string, unknown> = {}) => ({
  runId: id,
  projectId: "example.com",
  status: "completed",
  entry: "web",
  startedAt: "2026-12-20T09:30:00.000Z",
  finishedAt: "2026-12-20T09:31:00.000Z",
  captures: { total: 2, done: 2, failed: 0, notRun: 0 },
  findings: 7,
  score: 81,
  band: "good",
  needsReview: 0,
  ...extra,
});

function fakeApi(overrides: Record<string, unknown> = {}) {
  return {
    status: vi.fn(() =>
      Promise.resolve({ version: "1", hasKey: true, node: "26", browserInstalled: true }),
    ),
    settings: {
      get: vi.fn(() => Promise.resolve(defaultSettings())),
      update: vi.fn((patch: unknown) => Promise.resolve(patch)),
    },
    key: { set: vi.fn(() => Promise.resolve("valid")), clear: vi.fn(() => Promise.resolve()) },
    projects: vi.fn(() => Promise.resolve(PROJECTS)),
    runs: vi.fn(() =>
      Promise.resolve({
        runs: [
          run("01HZZZZZZZZZZZZZZZZZZZZZZ1"),
          run("01HZZZZZZZZZZZZZZZZZZZZZZ2", { entry: "mcp", score: null, band: null }),
        ],
        page: 1,
        pageSize: 20,
        hasMore: true,
      }),
    ),
    ...overrides,
  } as unknown as ApiClient & Record<string, ReturnType<typeof vi.fn>>;
}

async function open(path: string, api = fakeApi()) {
  const router = createMemoryRouter(createRoutes(api), { initialEntries: [path] });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1 });
  return { api, router, view };
}

describe("History", () => {
  it("lists the analyses of the first site, newest first, each one a link to its report", async () => {
    const { api, view } = await open("/history");
    expect(api.runs).toHaveBeenCalledWith("example.com", 1, expect.anything());
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(3);
    const first = within(rows[1] as HTMLElement);
    expect(first.getByText("81 · Good")).toBeTruthy();
    expect(first.getByText("2 of 2")).toBeTruthy();
    expect(first.getByText("FlawDot app")).toBeTruthy();
    expect(first.getByRole("link").getAttribute("href")).toBe("/runs/01HZZZZZZZZZZZZZZZZZZZZZZ1");
    const second = within(rows[2] as HTMLElement);
    expect(second.getByText("Claude Code")).toBeTruthy();
    expect(second.getByText("—")).toBeTruthy();
    await expectNoViolations(view.container);
  });

  it("asks for the site and the page that the address says, and moves between pages", async () => {
    const { api, router } = await open("/history?project=localhost~3000&page=2");
    expect(api.runs).toHaveBeenCalledWith("localhost~3000", 2, expect.anything());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Older" }));
    });
    await waitFor(() => {
      expect(router.state.location.search).toContain("page=3");
    });
    expect(router.state.location.search).toContain("project=localhost%7E3000");
  });

  it("does not offer a page before the first, and says when there is nothing", async () => {
    await open("/history", fakeApi({ projects: vi.fn(() => Promise.resolve([])) }));
    expect(screen.getByText(/No site was analyzed yet/)).toBeTruthy();
    cleanup();
    await open(
      "/history",
      fakeApi({
        runs: vi.fn(() => Promise.resolve({ runs: [], page: 1, pageSize: 20, hasMore: false })),
      }),
    );
    expect(screen.getByText("This site has no finished analysis yet.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Newer" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Older" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("says why it could not read the history", async () => {
    await open(
      "/history",
      fakeApi({
        projects: vi.fn(() => Promise.reject(new ApiError("INTERNAL", "The database is busy."))),
      }),
    );
    expect(screen.getByRole("alert").textContent).toContain("The database is busy.");
  });
});

describe("Settings", () => {
  it("saves what was changed, weights as shares of one, and says that the past scores follow", async () => {
    const { api, view } = await open("/settings");
    await expectNoViolations(view.container);
    await act(async () => {
      fireEvent.change(screen.getByLabelText("UI"), { target: { value: "40" } });
      fireEvent.change(screen.getByLabelText("UX"), { target: { value: "10" } });
      fireEvent.change(screen.getByLabelText("Language of the report"), {
        target: { value: "it" },
      });
    });
    expect(screen.getByText("Total: 100%")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save the settings" }));
    });
    expect(api.settings.update).toHaveBeenCalledWith({
      weights: { ui: 0.4, ux: 0.1, accessibility: 0.25, conversion: 0.25 },
      defaultLanguage: "it",
      aiTier: "accurate",
      viewports: ["desktop", "mobile"],
      captureLimits: { maxElements: 300, maxHeight: 15000 },
    });
    expect(screen.getByRole("status").textContent).toContain("past analyses");
  });

  it("refuses weights that do not add up to 100, and a viewport-less choice, and sends nothing", async () => {
    const { api } = await open("/settings");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("UI"), { target: { value: "50" } });
      fireEvent.click(screen.getByRole("button", { name: "Save the settings" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("add up to 125%");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("UI"), { target: { value: "25" } });
      fireEvent.click(screen.getByLabelText("Desktop"));
      fireEvent.click(screen.getByLabelText("Mobile"));
      fireEvent.click(screen.getByRole("button", { name: "Save the settings" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("at least one viewport");
    expect(api.settings.update).not.toHaveBeenCalled();
  });

  it("refuses limits out of range", async () => {
    const { api } = await open("/settings");
    await act(async () => {
      fireEvent.change(screen.getByLabelText(/Elements per page/), { target: { value: "5" } });
      fireEvent.click(screen.getByRole("button", { name: "Save the settings" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("out of range");
    expect(api.settings.update).not.toHaveBeenCalled();
  });

  it("says that a key is there without showing it, and removes it", async () => {
    const { api } = await open("/settings");
    expect(screen.getByText("A key is saved. FlawDot never shows it again.")).toBeTruthy();
    expect(screen.queryByLabelText("API key")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove the key" }));
    });
    expect(api.key.clear).toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("removed");
  });

  it.each([
    ["keyring", "It is kept in the keychain of your system."],
    [
      "file",
      "It is kept in a file that only you can read, in the folder of FlawDot, because the keychain of this system could not be used.",
    ],
  ] as const)(
    "says where the key is kept when the server says it: %s",
    async (keyBackend, words) => {
      await open(
        "/settings",
        fakeApi({
          status: vi.fn(() =>
            Promise.resolve({
              version: "1",
              hasKey: true,
              node: "26",
              browserInstalled: true,
              keyBackend,
            }),
          ),
        }),
      );
      expect(screen.getByText(words)).toBeTruthy();
    },
  );

  it("does not guess a place for the key when the server does not say it", async () => {
    await open("/settings");
    expect(screen.queryByText(/It is kept in/)).toBeNull();
  });

  it("asks for a key when there is none, and for a new one when the user changes it", async () => {
    const none = fakeApi({
      status: vi.fn(() =>
        Promise.resolve({ version: "1", hasKey: false, node: "26", browserInstalled: true }),
      ),
    });
    await open("/settings", none);
    expect(screen.getByText(/No key is saved/)).toBeTruthy();
    expect(screen.getByLabelText("API key")).toBeTruthy();
    cleanup();
    await open("/settings");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Change the key" }));
    });
    expect(screen.getByLabelText("API key")).toBeTruthy();
  });

  it("says why the settings could not be saved", async () => {
    const api = fakeApi();
    api.settings.update = vi.fn(() =>
      Promise.reject(new ApiError("INTERNAL", "The disk is full.")),
    );
    await open("/settings", api);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save the settings" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("The disk is full.");
  });
});
