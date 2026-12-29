// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";

afterEach(cleanup);

const rule = finding(1, "critical", { seed: 1, title: "Low contrast", category: "accessibility" });
const ai = finding(2, "medium", { seed: 2, title: "Vague headline", category: "ui", ai: 0.7 });
const ignoredOne = finding(3, "low", { seed: 3, title: "Tiny note", category: "ui" });

const fixedOne = finding(4, "medium", { seed: 4, title: "Gone since", category: "ux" });

const previous = {
  previousRunId: "01HZZZZZZZZZZZZZZZZZZZZZZY",
  previousStartedAt: "2026-12-01T10:00:00.000Z",
  new: 1,
  stillOpen: 1,
  fixed: 0,
};

function build(withComparison: boolean) {
  return reportOf(
    [
      page(
        [
          item(rule, withComparison ? { comparison: "still_open" } : {}),
          item(ai, withComparison ? { comparison: "new" } : {}),
          item(ignoredOne, { ignored: true }),
        ],
        withComparison ? { fixed: [fixedOne] } : {},
      ),
    ],
    withComparison ? { comparedWith: previous as never } : {},
  );
}

async function open(search: string, withComparison = false) {
  const data = build(withComparison);
  const api = {
    status: vi.fn(),
    settings: { get: vi.fn(), update: vi.fn() },
    report: vi.fn(() => Promise.resolve(data)),
    setFindingState: vi.fn(() => Promise.resolve()),
  };
  const router = createMemoryRouter(createRoutes(api as unknown as ApiClient), {
    initialEntries: [`/runs/${data.run.id}${search}`],
  });
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1, name: /Report for/ });
  return { api, router };
}

describe("the filters by source and by comparison", () => {
  it("shows only what a rule verified, or only what the AI suggested, and keeps it in the address", async () => {
    const { router } = await open("?src=ai");
    expect(screen.getByText("Vague headline")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
    await act(async () => {
      fireEvent.change(screen.getByLabelText("Source"), { target: { value: "rule" } });
    });
    expect(screen.getByText("Low contrast")).toBeTruthy();
    expect(screen.queryByText("Vague headline")).toBeNull();
    expect(router.state.location.search).toContain("src=rule");
  });

  it("offers the comparison only when there is an earlier analysis, and filters by it", async () => {
    await open("");
    expect(screen.queryByLabelText("Since the last analysis")).toBeNull();
    cleanup();
    await open("?cmp=new", true);
    expect(screen.getByText("Vague headline")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
  });
});

describe("the pills of the comparison", () => {
  const pill = (name: string) =>
    within(screen.getByRole("group", { name: "Since the last analysis" })).getByRole("button", {
      name,
    });

  it("has a pill for each answer, with All chosen, and says which one is chosen", async () => {
    await open("", true);
    const group = screen.getByRole("group", { name: "Since the last analysis" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual(["All", "Still open", "New", "Fixed"]);
    expect(pill("All").getAttribute("aria-pressed")).toBe("true");
    expect(pill("New").getAttribute("aria-pressed")).toBe("false");
  });

  it("shows only the new ones with New, and puts it in the address", async () => {
    const { router } = await open("", true);
    await act(async () => {
      fireEvent.click(pill("New"));
    });
    expect(router.state.location.search).toContain("cmp=new");
    expect(pill("New").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Vague headline")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
    expect(screen.queryByText("Gone since")).toBeNull();
  });

  it("shows only the ones fixed since the last analysis with Fixed, and everything again with All", async () => {
    const { router } = await open("", true);
    expect(screen.getByText("Gone since")).toBeTruthy();
    await act(async () => {
      fireEvent.click(pill("Fixed"));
    });
    expect(router.state.location.search).toContain("cmp=fixed");
    expect(screen.getByText("Gone since")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
    expect(screen.queryByText("Vague headline")).toBeNull();
    await act(async () => {
      fireEvent.click(pill("All"));
    });
    expect(router.state.location.search).not.toContain("cmp=");
    expect(screen.getByText("Low contrast")).toBeTruthy();
    expect(screen.getByText("Gone since")).toBeTruthy();
  });
});

describe("ignoring and bringing back", () => {
  it("ignores with the reason that was chosen", async () => {
    const { api } = await open("");
    await act(async () => {
      fireEvent.change(screen.getByLabelText("When I ignore a problem"), {
        target: { value: "not_a_problem" },
      });
    });
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /Ignore/ })[0] as HTMLElement);
    });
    expect(api.setFindingState).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      kind: "ignored",
      reason: "not_a_problem",
    });
  });

  it("brings an ignored problem back with the same button", async () => {
    const { api } = await open("");
    const restore = screen.getByRole("button", { name: /Restore/ });
    await act(async () => {
      fireEvent.click(restore);
    });
    expect(api.setFindingState).toHaveBeenCalledWith(expect.anything(), ignoredOne.fingerprint, {
      kind: "open",
    });
    expect(screen.getByText("Problem brought back.")).toBeTruthy();
  });
});
