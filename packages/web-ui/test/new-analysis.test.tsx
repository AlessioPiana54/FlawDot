// @vitest-environment jsdom
import { defaultSettings } from "@flawdot/core-model";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  type ApiClient,
  type Discovery,
  type DiscoveryRequest,
  type Status,
} from "../src/api-client.js";
import { costText } from "../src/cost.js";
import { createRoutes } from "../src/routes.js";
import { expectNoViolations } from "./support/axe.js";

afterEach(cleanup);

const STATUS: Status = { version: "1.2.3", hasKey: false, node: "24.0.0", browserInstalled: true };
const PAGE = { url: "http://localhost:3000/", templateKey: "/", templateSize: 1 };
const DISCOVERY: Discovery = {
  origin: "http://localhost:3000",
  totalFound: 12,
  notes: [],
  groups: [],
  options: [
    {
      id: "recommended",
      isRecommended: true,
      pages: [PAGE],
      captures: 2,
      minutes: 1,
      costUsd: null,
    },
    {
      id: "all",
      isRecommended: false,
      pages: [PAGE, PAGE],
      captures: 4,
      minutes: 1,
      costUsd: null,
    },
  ],
};

function fakeApi(
  overrides: {
    status?: Partial<Status>;
    discover?: () => Promise<Discovery>;
    keySet?: () => Promise<"valid" | "rejected">;
    login?: () => Promise<{ saved: boolean; projectId: string }>;
  } = {},
) {
  const api = {
    status: vi.fn(() => Promise.resolve({ ...STATUS, ...overrides.status })),
    settings: { get: vi.fn(() => Promise.resolve(defaultSettings())), update: vi.fn() },
    discover: vi.fn((_request: DiscoveryRequest, _signal?: AbortSignal) =>
      (overrides.discover ?? (() => Promise.resolve(DISCOVERY)))(),
    ),
    startRun: vi.fn(() => Promise.resolve({ runId: "01ARZ3NDEKTSV4RRFFQ69G5FAV" })),
    key: {
      set: vi.fn(overrides.keySet ?? (() => Promise.resolve("valid" as const))),
      clear: vi.fn(),
    },
    login: vi.fn(overrides.login ?? (() => Promise.resolve({ saved: true, projectId: "p" }))),
  };
  return api;
}

async function open(api: ReturnType<typeof fakeApi>) {
  const router = createMemoryRouter(createRoutes(api as unknown as ApiClient), {
    initialEntries: ["/"],
  });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { level: 1, name: "New analysis" });
  return { ...view, router };
}

const type = (label: string | RegExp, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};
async function find(address = "http://localhost:3000") {
  type("Page URL", address);
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Find pages" }));
  });
}

describe("the words for the cost", () => {
  it("says the cost of Anthropic on the key of the person, or that there is none", () => {
    expect(costText(null)).toBe("Free · rules only, no AI");
    expect(costText(0.6)).toBe("~$0.60 Anthropic API cost, billed to your key · FlawDot is free");
    expect(costText(0.004)).toBe(
      "less than $0.01 Anthropic API cost, billed to your key · FlawDot is free",
    );
  });
});

describe("the key panel", () => {
  it("is there without a key, and can be skipped: the page then goes on with rules only", async () => {
    await open(fakeApi());
    expect(screen.getByRole("heading", { level: 2, name: "Connect Claude" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Skip, use rules only" }));
    expect(screen.queryByRole("heading", { name: "Connect Claude" })).toBeNull();
    expect(screen.getByRole("button", { name: "Find pages" })).toBeTruthy();
  });

  it("is not there when there is a key", async () => {
    await open(fakeApi({ status: { hasKey: true } }));
    expect(screen.queryByRole("heading", { name: "Connect Claude" })).toBeNull();
    expect(screen.getByText(/Claude is connected/)).toBeTruthy();
  });

  it("says that a key the service refuses was refused, keeps the panel, and does not show the key", async () => {
    const api = fakeApi({ keySet: () => Promise.resolve("rejected") });
    await open(api);
    type("API key", "typed-key-value");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("did not accept this key");
    expect(screen.getByRole("heading", { name: "Connect Claude" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("typed-key-value");
  });

  it("keeps a key that is accepted, says so, and turns the AI checks on", async () => {
    const api = fakeApi();
    await open(api);
    type("API key", "typed-key-value");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    });
    expect(api.key.set).toHaveBeenCalledWith("typed-key-value");
    expect(screen.getByRole("status").textContent).toBe("Key saved");
    expect(screen.getByLabelText("Use the AI checks")).toBeTruthy();
  });

  it("asks for a key before testing one, and shows the message of the server when the test fails", async () => {
    const api = fakeApi({
      keySet: () =>
        Promise.reject(new ApiError("AI_RATE_LIMIT", "Too many attempts.", { retryable: true })),
    });
    await open(api);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Paste your API key first.");
    expect(api.key.set).not.toHaveBeenCalled();
    type("API key", "k");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save and test" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("Too many attempts.");
  });
});

describe("finding the pages", () => {
  it("asks the server with what was chosen, and shows the options with the recommended one chosen and its cost", async () => {
    const api = fakeApi();
    await open(api);
    fireEvent.click(screen.getByLabelText("Whole site"));
    fireEvent.click(screen.getByLabelText("Tablet"));
    fireEvent.change(screen.getByLabelText("Report language"), { target: { value: "it" } });
    await find();
    expect(api.discover).toHaveBeenCalledWith(
      {
        url: "http://localhost:3000",
        coverage: "site",
        viewports: ["desktop", "mobile", "tablet"],
        ai: { kind: "none" },
      },
      expect.any(AbortSignal),
    );
    const options = screen.getAllByRole("radio", { name: /pages|recommended|page only/i });
    expect(options.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/2 captures/)).toBeTruthy();
    expect(screen.getAllByText(/about 1 min/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Free · rules only, no AI").length).toBeGreaterThan(0);
    expect(screen.getByText(/12 pages/)).toBeTruthy();
  });

  it("lists the pages of each option behind a button that says how many there are", async () => {
    await open(fakeApi());
    await find();
    const buttons = screen.getAllByText(/^Show pages \(\d+\)$/);
    expect(buttons.map((button) => button.textContent)).toEqual([
      "Show pages (1)",
      "Show pages (2)",
    ]);
    expect(screen.getAllByText("http://localhost:3000/").length).toBe(3);
  });

  it("asks for the AI of the level that is set when there is a key, and says what it costs", async () => {
    const api = fakeApi({
      status: { hasKey: true },
      discover: () =>
        Promise.resolve({
          ...DISCOVERY,
          options: [{ ...DISCOVERY.options[0]!, costUsd: 0.6 }],
        }),
    });
    await open(api);
    await find();
    expect(api.discover.mock.calls[0]?.[0]).toMatchObject({
      ai: { kind: "byok", model: "claude-sonnet-5-5", tier: "accurate" },
    });
    expect(
      screen.getByText("~$0.60 Anthropic API cost, billed to your key · FlawDot is free"),
    ).toBeTruthy();
  });

  it("does not use the AI when the person turns it off", async () => {
    const api = fakeApi({ status: { hasKey: true } });
    await open(api);
    fireEvent.click(screen.getByLabelText("Use the AI checks"));
    await find();
    expect(api.discover.mock.calls[0]?.[0]).toMatchObject({ ai: { kind: "none" } });
  });

  it("asks for an address and a viewport before it asks the server", async () => {
    const api = fakeApi();
    await open(api);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Find pages" }));
    });
    expect(screen.getByRole("alert").textContent).toContain("Type the address");
    for (const label of ["Desktop", "Mobile"]) fireEvent.click(screen.getByLabelText(label));
    await find();
    expect(screen.getByRole("alert").textContent).toBe("Choose at least one viewport.");
    expect(api.discover).not.toHaveBeenCalled();
  });

  it("shows the message of the server when the address cannot be looked at, and never a stack", async () => {
    const api = fakeApi({
      discover: () =>
        Promise.reject(new ApiError("UNREACHABLE", "FlawDot could not reach that site.")),
    });
    await open(api);
    await find();
    expect(screen.getByRole("alert").textContent).toBe("FlawDot could not reach that site.");
  });

  it("offers to try again at the new address when the site sends the entry somewhere else", async () => {
    const api = fakeApi({
      discover: () =>
        Promise.reject(
          new ApiError(
            "INVALID_INPUT",
            "The site moved to https://new.example.com. Try that address.",
          ),
        ),
    });
    await open(api);
    await find("http://old.example.com");
    fireEvent.click(screen.getByRole("button", { name: "Try again with https://new.example.com" }));
    expect((screen.getByLabelText("Page URL") as HTMLInputElement).value).toBe(
      "https://new.example.com",
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tells the notes, and asks whether to respect robots.txt, looking again with it only if the person says so", async () => {
    const withNote: Discovery = {
      ...DISCOVERY,
      notes: [{ code: "robots_disallow", message: "The robots.txt disallows 3 pages.", count: 3 }],
    };
    const api = fakeApi({ discover: () => Promise.resolve(withNote) });
    await open(api);
    await find();
    expect(screen.getByText("The robots.txt disallows 3 pages.")).toBeTruthy();
    expect(api.discover.mock.calls[0]?.[0]).not.toHaveProperty("respectRobots");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Respect robots.txt and look again" }));
    });
    expect(api.discover).toHaveBeenCalledTimes(2);
    expect(api.discover.mock.calls[1]?.[0]).toMatchObject({ respectRobots: true });
    expect(screen.queryByRole("button", { name: "Respect robots.txt and look again" })).toBeNull();
  });
});

describe("starting", () => {
  it("starts the option that is chosen, with the plan that the server takes, and goes to the live screen", async () => {
    const api = fakeApi();
    const { router } = await open(api);
    fireEvent.change(screen.getByLabelText("Report language"), { target: { value: "it" } });
    await find();
    fireEvent.click(screen.getByRole("radio", { name: /All pages/ }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start analysis" }));
    });
    expect(api.startRun).toHaveBeenCalledWith({
      projectOrigin: "http://localhost:3000",
      pages: [PAGE, PAGE],
      viewports: ["desktop", "mobile"],
      language: "it",
      ai: { kind: "none" },
    });
    expect(router.state.location.pathname).toBe("/runs/01ARZ3NDEKTSV4RRFFQ69G5FAV/live");
    expect(await screen.findByRole("heading", { name: /^Analyzing/ })).toBeTruthy();
  });

  it("shows why it did not start, and stays on the screen", async () => {
    const api = fakeApi();
    api.startRun.mockRejectedValueOnce(
      new ApiError("INVALID_INPUT", "An analysis is already running.", { status: 409 }),
    );
    const { router } = await open(api);
    await find();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start analysis" }));
    });
    expect(screen.getByRole("alert").textContent).toBe("An analysis is already running.");
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("the login", () => {
  it("opens the window of the site, and says whether something was saved", async () => {
    const api = fakeApi();
    await open(api);
    type("Page URL", "http://localhost:3000");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Log in in a browser window" }));
    });
    expect(api.login).toHaveBeenCalledWith("http://localhost:3000");
    expect(screen.getByText("Login saved for this site.")).toBeTruthy();
  });

  it("needs an address first", async () => {
    await open(fakeApi());
    expect(
      (screen.getByRole("button", { name: "Log in in a browser window" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });
});

describe("accessibility", () => {
  it("has no violation of axe with the panel, with the results and with an error", async () => {
    const api = fakeApi({
      discover: () =>
        Promise.resolve({
          ...DISCOVERY,
          notes: [{ code: "robots_disallow", message: "The robots.txt disallows 3 pages." }],
        }),
    });
    const { container } = await open(api);
    await expectNoViolations(container);
    await find();
    await expectNoViolations(container);
    api.discover.mockRejectedValueOnce(new ApiError("TIMEOUT", "The site took too long."));
    await find();
    await expectNoViolations(container);
    expect(within(container).getByRole("alert").textContent).toBe("The site took too long.");
  });
});
