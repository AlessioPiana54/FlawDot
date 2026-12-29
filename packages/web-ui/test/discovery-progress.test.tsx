// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { defaultSettings } from "@flawdot/core-model";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiClient, DiscoveryProgress } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";

afterEach(cleanup);

const DISCOVERY = {
  origin: "http://localhost:3000",
  totalFound: 1,
  notes: [],
  groups: [],
  options: [],
};

async function search(progress: () => Promise<DiscoveryProgress | null>) {
  let finish: () => void = () => undefined;
  const api = {
    status: vi.fn(() =>
      Promise.resolve({ version: "1", hasKey: false, node: "26", browserInstalled: true }),
    ),
    settings: { get: vi.fn(() => Promise.resolve(defaultSettings())), update: vi.fn() },
    discover: vi.fn(
      () =>
        new Promise((resolve) => {
          finish = () => resolve(DISCOVERY);
        }),
    ),
    discoveryProgress: vi.fn(progress),
  } as unknown as ApiClient & { discoveryProgress: ReturnType<typeof vi.fn> };
  const router = createMemoryRouter(createRoutes(api), { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
  await screen.findByLabelText(/page url/i);
  fireEvent.change(screen.getByLabelText(/page url/i), {
    target: { value: "http://localhost:3000" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Find pages" }));
  return { api, finish: () => finish() };
}

describe("the progress of the search for pages", () => {
  it("says where the search is, in the browser with the count, and stops asking when it ends", async () => {
    const { api, finish } = await search(() =>
      Promise.resolve({ step: "browser", done: 3, total: 40 }),
    );
    expect(screen.getByText(/Looking at the address, the sitemaps and the links/)).toBeTruthy();
    await waitFor(
      () => {
        expect(screen.getByText(/Reading page 3 of up to 40 in the browser/)).toBeTruthy();
      },
      { timeout: 3000 },
    );
    finish();
    await waitFor(() => {
      expect(screen.queryByText(/Reading page 3/)).toBeNull();
    });
    const asked = api.discoveryProgress.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 1600));
    expect(api.discoveryProgress.mock.calls.length).toBe(asked);
  });

  it("says that the pages are being grouped", async () => {
    const { finish } = await search(() => Promise.resolve({ step: "templates" }));
    await waitFor(
      () => {
        expect(screen.getByText("Grouping the pages by their structure…")).toBeTruthy();
      },
      { timeout: 3000 },
    );
    finish();
  });

  it("goes on when the server cannot say where it is", async () => {
    const { finish } = await search(() => Promise.reject(new Error("offline")));
    await new Promise((resolve) => setTimeout(resolve, 1000));
    expect(screen.getByText(/Looking at the address/)).toBeTruthy();
    finish();
  });
});
