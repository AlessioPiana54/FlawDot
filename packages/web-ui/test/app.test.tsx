// @vitest-environment jsdom
import { defaultSettings } from "@flawdot/core-model";
import { cleanup, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient, type Status } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { expectNoViolations } from "./support/axe.js";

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
