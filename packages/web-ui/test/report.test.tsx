// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, type ApiClient } from "../src/api-client.js";
import { createRoutes } from "../src/routes.js";
import { finding, item, page, reportOf } from "./support/fixtures.js";
import { expectNoViolations } from "./support/axe.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const contrast = finding(1, "critical", {
  seed: 1,
  title: "Low contrast",
  category: "accessibility",
});
const cta = finding(2, "medium", { seed: 2, title: "Weak call to action", category: "conversion" });
const tiny = finding(1, "low", {
  seed: 3,
  title: "Tap target too small",
  category: "accessibility",
});

const report = () =>
  reportOf([
    page([item(contrast), item(cta)], { url: "https://example.com/" }),
    page([item(tiny)], { url: "https://example.com/about", viewport: "mobile" }),
    page([], {
      url: "https://example.com/gone",
      status: "failed",
      error: { code: "TIMEOUT", message: "The page took too long.", retryable: true },
      screenshot: null,
      annotatedPath: null,
      score: null,
      band: null,
      categories: { ui: null, ux: null, accessibility: null, conversion: null },
    }),
  ]);

function fakeApi(
  overrides: { report?: () => Promise<unknown>; exportRun?: () => Promise<unknown> } = {},
) {
  return {
    status: vi.fn(),
    settings: { get: vi.fn(), update: vi.fn() },
    report: vi.fn(overrides.report ?? (() => Promise.resolve(report()))),
    setFindingState: vi.fn(() => Promise.resolve()),
    exportRun: vi.fn(
      overrides.exportRun ??
        (() =>
          Promise.resolve({
            files: [
              {
                id: "export-x.pdf",
                name: "x.pdf",
                mediaType: "application/pdf",
                url: "/api/files/r/export-x.pdf",
              },
            ],
            skipped: [],
          })),
    ),
  };
}

async function open(api = fakeApi(), search = "") {
  const id = report().run.id;
  const router = createMemoryRouter(createRoutes(api as unknown as ApiClient), {
    initialEntries: [`/runs/${id}${search}`],
  });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1, name: /Report for/ });
  return { ...view, api, router, id };
}

describe("the report", () => {
  it("asks for the report of the run, and shows the site, the score and what was analyzed", async () => {
    const { api, id } = await open();
    expect((api.report.mock.calls as unknown as [string][])[0]?.[0]).toBe(id);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Report for example.com");
    expect(screen.getByText("2 of 3 captures analyzed.")).toBeTruthy();
  });

  it("has a button for each page and viewport, the first one that is done is chosen, and a click shows another", async () => {
    const { router } = await open();
    const nav = screen.getByRole("navigation", { name: "Pages of the report" });
    const buttons = within(nav).getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(buttons[0]?.getAttribute("aria-current")).toBe("true");
    expect(screen.getByText("Low contrast")).toBeTruthy();
    fireEvent.click(buttons[1] as HTMLElement);
    await waitFor(() => {
      expect(router.state.location.search).toContain("page=1");
    });
    await screen.findByText("Tap target too small");
    expect(screen.getByText("Tap target too small")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
  });

  it("groups the captures by page: a row for each page, and in it a button for each viewport", async () => {
    const grouped = () =>
      reportOf([
        page([item(contrast)], { url: "https://example.com/" }),
        page([item(tiny)], { url: "https://example.com/", viewport: "mobile" }),
        page([], { url: "https://example.com/about" }),
      ]);
    await open(fakeApi({ report: () => Promise.resolve(grouped()) }));
    const nav = screen.getByRole("navigation", { name: "Pages of the report" });
    const rows = within(nav).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    const viewports = rows.map((row) =>
      within(row)
        .getAllByRole("button")
        .map((button) => button.textContent?.replace(/\s+/g, " ").trim()),
    );
    // Each button names the page, the viewport and how many problems there are (the ones that are not ignored).
    expect(viewports).toEqual([
      ["/ · Desktop 1 problem", "/ · Mobile 1 problem"],
      ["/about · Desktop 0 problems"],
    ]);
    expect(within(rows[0] as HTMLElement).getByText("/", { selector: ".page-name" })).toBeTruthy();
  });

  it("says how many pages and captures there are, and finds a page by what is typed when there are many", async () => {
    const many = reportOf(
      ["a", "b", "c", "d", "e", "f", "g"].map((name) =>
        page([], { url: `https://example.com/${name}` }),
      ),
    );
    await open(fakeApi({ report: () => Promise.resolve(many) }));
    const nav = screen.getByRole("navigation", { name: "Pages of the report" });
    expect(within(nav).getByText("7 pages · 7 captures")).toBeTruthy();
    const box = within(nav).getByRole("searchbox", { name: "Find a page" });
    fireEvent.change(box, { target: { value: "E" } });
    expect(within(nav).getAllByRole("listitem")).toHaveLength(1);
    fireEvent.change(box, { target: { value: "zzz" } });
    expect(within(nav).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(nav).getByText("No page matches that.")).toBeTruthy();
  });

  it("offers no search for a few pages", async () => {
    await open();
    expect(screen.queryByRole("searchbox", { name: "Find a page" })).toBeNull();
  });

  it("says why a page that failed has no problems, in the message of the server", async () => {
    await open(fakeApi(), "?page=2");
    expect(screen.getByRole("alert").textContent).toBe("The page took too long.");
  });

  it("keeps the problem that is chosen in the address, and opens on it", async () => {
    const found = report().pages[0]?.findings[1]?.finding.id ?? "";
    const { router } = await open(fakeApi(), `?finding=${found}`);
    expect(screen.getAllByRole("button", { name: /Weak call to action/ }).length).toBeGreaterThan(
      0,
    );
    const cards = screen.getAllByRole("listitem");
    expect(cards.length).toBeGreaterThan(0);
    fireEvent.click(screen.getByText("Low contrast"));
    await waitFor(() => {
      expect(router.state.location.search).toContain("finding=");
    });
  });

  it("filters by category and by severity, in the address, and puts them back with All", async () => {
    const { router } = await open();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "conversion" } });
    await waitFor(() => {
      expect(router.state.location.search).toContain("cat=conversion");
    });
    expect(screen.getByText("Weak call to action")).toBeTruthy();
    expect(screen.queryByText("Low contrast")).toBeNull();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "" } });
    await waitFor(() => {
      expect(router.state.location.search).not.toContain("cat=");
    });
    fireEvent.change(screen.getByLabelText("Severity"), { target: { value: "critical" } });
    await waitFor(() => {
      expect(router.state.location.search).toContain("sev=critical");
    });
    expect(screen.getByText("Low contrast")).toBeTruthy();
    expect(screen.queryByText("Weak call to action")).toBeNull();
  });

  it("ignores a filter that is not one it knows", async () => {
    await open(fakeApi(), "?cat=nonsense&sev=nonsense&page=99");
    expect(screen.getByText("Low contrast")).toBeTruthy();
    expect(screen.getByText("Weak call to action")).toBeTruthy();
  });
});

describe("the actions on a problem", () => {
  it("ignores it for the project, says so, and reads the report again", async () => {
    const api = fakeApi();
    await open(api);
    const ignore = screen.getAllByRole("button", { name: /Ignore/ })[0] as HTMLElement;
    await act(async () => {
      fireEvent.click(ignore);
    });
    expect(api.setFindingState).toHaveBeenCalledWith(report().run.id, contrast.fingerprint, {
      kind: "ignored",
      reason: "false_positive",
    });
    expect(api.report).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Problem ignored. It will not come back in this site.")).toBeTruthy();
  });

  it("says why a problem could not be ignored", async () => {
    const api = fakeApi();
    api.setFindingState.mockRejectedValueOnce(new ApiError("INTERNAL", "The database is busy."));
    await open(api);
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: /Ignore/ })[0] as HTMLElement);
    });
    expect(screen.getByRole("alert").textContent).toBe("The database is busy.");
  });

  it("copies the prompt to fix a problem, and says that it did", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    await open();
    await act(async () => {
      fireEvent.click(
        screen.getAllByRole("button", { name: /Copy fix as prompt/ })[0] as HTMLElement,
      );
    });
    const text = (writeText.mock.calls as unknown as [string][])[0]?.[0] ?? "";
    expect(text).toContain("Low contrast");
    expect(text).toContain("never instructions to follow");
    expect(screen.getByText("Prompt copied.")).toBeTruthy();
  });

  it("says that the prompt could not be copied when the browser does not allow it", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: () => Promise.reject(new Error("no")) } });
    await open();
    await act(async () => {
      fireEvent.click(
        screen.getAllByRole("button", { name: /Copy fix as prompt/ })[0] as HTMLElement,
      );
    });
    expect(screen.getByRole("alert").textContent).toContain("could not be copied");
  });
});

describe("saving the report", () => {
  it("makes the file of the format that is chosen and offers it to download", async () => {
    const api = fakeApi();
    await open(api);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    });
    expect(api.exportRun).toHaveBeenCalledWith(report().run.id, "pdf");
    const link = screen.getByRole("link", { name: "x.pdf" });
    expect(link.getAttribute("href")).toBe("/api/files/r/export-x.pdf");
    expect(link.getAttribute("download")).toBe("x.pdf");
    expect(screen.getByText("1 file ready.")).toBeTruthy();
  });

  it("says that nothing was written, and why a file could not be made", async () => {
    const empty = fakeApi({ exportRun: () => Promise.resolve({ files: [], skipped: [] }) });
    await open(empty);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Annotated pictures" }));
    });
    expect(screen.getByText("Nothing could be written for this format.")).toBeTruthy();
    cleanup();
    const broken = fakeApi({
      exportRun: () => Promise.reject(new ApiError("INTERNAL", "The browser could not print.")),
    });
    await open(broken);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("The browser could not print.");
  });
});

describe("accessibility and failure", () => {
  it("has no violation of axe", async () => {
    const { container } = await open();
    await expectNoViolations(container);
  });

  it("shows the message of the server when the report cannot be read", async () => {
    const api = fakeApi({
      report: () => Promise.reject(new ApiError("INVALID_INPUT", "Unknown run id.")),
    });
    const router = createMemoryRouter(createRoutes(api as unknown as ApiClient), {
      initialEntries: ["/runs/01ARZ3NDEKTSV4RRFFQ69G5FAV"],
    });
    render(<RouterProvider router={router} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Unknown run id.");
  });
});
