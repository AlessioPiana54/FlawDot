import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisPlan, DiscoveryResult } from "@flawdot/core-model";
import { R1, connect, textOf, type ConnectOptions, type Connected } from "./support/connect.js";
import { SITE, makeDiscovery } from "./support/discovery-result.js";

let current: Connected | undefined;
const start = async (
  options: ConnectOptions = {},
  override: Parameters<typeof connect>[0] = {},
): Promise<Connected> => {
  const estimate = vi.fn((plan: AnalysisPlan) => {
    const captures = plan.pages.length * plan.viewports.length;
    return {
      captures,
      minutes: Math.max(1, Math.round(captures * 0.22)),
      costUsd: null,
      aiTasks: plan.ai.kind === "subscription" ? captures * 4 : null,
    };
  });
  const discover = vi.fn((_input: string) => Promise.resolve(makeDiscovery()));
  current = await connect(override, {
    ...options,
    kernel: { estimate, discover, ...options.kernel },
  });
  return current;
};
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const HOME = `${SITE}/`;
const SHOES = `${SITE}/products/shoes`;

/** The search of the site, so that the server knows its pages. */
const search = (c: Connected, url = HOME) =>
  c.client.callTool({ name: "flawdot_discover", arguments: { url } });
const analyze = (c: Connected, arguments_: Record<string, unknown>) =>
  c.client.callTool({ name: "flawdot_analyze", arguments: arguments_ });
const site = (extra: Record<string, unknown> = {}) => ({
  url: HOME,
  pages: [HOME, SHOES],
  ...extra,
});

const yes = () => ({ action: "accept" as const, content: { confirm: true } });

describe("flawdot_analyze, for the pages that were chosen", () => {
  it("analyzes the pages with the templates that the search gave them", async () => {
    const c = await start({ elicitation: { respond: yes } });
    await search(c);

    const result = await analyze(c, site());

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain(R1);
    expect(c.analyze).toHaveBeenCalledOnce();
    expect(c.analyze.mock.calls[0]?.[0]).toEqual({
      projectOrigin: SITE,
      pages: [
        { url: HOME, templateKey: "/", templateSize: 1 },
        { url: SHOES, templateKey: "/products/:slug", templateSize: 12 },
      ],
      viewports: ["desktop", "mobile"],
      language: "en",
      ai: { kind: "none" },
    });
  });

  it("takes the screen sizes and the language of the call", async () => {
    const c = await start({ elicitation: { respond: yes } });
    await search(c);

    await analyze(c, site({ viewports: ["tablet"], language: "it" }));

    expect(c.analyze.mock.calls[0]?.[0]).toMatchObject({ viewports: ["tablet"], language: "it" });
  });

  it("starts a single page that was chosen without asking, because there is little to confirm", async () => {
    const respond = vi.fn(yes);
    const c = await start({ elicitation: { respond } });
    await search(c);

    const result = await analyze(c, { url: HOME, pages: [HOME] });

    expect(result.isError).toBeFalsy();
    expect(respond).not.toHaveBeenCalled();
    expect(c.analyze).toHaveBeenCalledOnce();
  });
});

describe("flawdot_analyze, asking the user to confirm", () => {
  it("asks with the estimate of the pages that were chosen, not of the ones the search found", async () => {
    const asked: string[] = [];
    const c = await start({
      elicitation: {
        respond: ({ message }) => {
          asked.push(message);
          return yes();
        },
      },
    });
    await search(c);

    await analyze(c, site());

    expect(asked).toHaveLength(1);
    const message = asked[0] ?? "";
    expect(message).toContain("2 pages");
    expect(message).toContain("4 captures");
    expect(message).toContain("1 minute");
    expect(message).not.toContain("28 captures");
    expect(message).not.toContain("$");
  });

  it("asks the kernel for the estimate of the plan of those pages", async () => {
    const estimate = vi.fn((plan: AnalysisPlan) => ({
      captures: plan.pages.length * plan.viewports.length,
      minutes: 9,
      costUsd: null,
      aiTasks: null,
    }));
    const asked: string[] = [];
    const c = await start({
      kernel: { estimate },
      elicitation: {
        respond: ({ message }) => {
          asked.push(message);
          return yes();
        },
      },
    });
    await search(c);

    await analyze(c, site());

    expect(estimate).toHaveBeenCalledOnce();
    expect(estimate.mock.calls[0]?.[0].pages).toHaveLength(2);
    expect(asked[0]).toContain("9 minutes");
  });

  it("says how many tasks of the AI to expect when Claude Code answers the AI", async () => {
    const asked: string[] = [];
    const c = await start(
      {
        elicitation: {
          respond: ({ message }) => {
            asked.push(message);
            return yes();
          },
        },
      },
      { ai: { kind: "subscription" } },
    );
    await search(c);

    await analyze(c, site());

    expect(asked[0]).toContain("16 tasks");
  });

  it.each([
    ["declines", { action: "decline" as const }],
    ["dismisses the question", { action: "cancel" as const }],
    ["leaves the box empty", { action: "accept" as const, content: { confirm: false } }],
  ])("starts nothing when the user %s", async (_label, answer) => {
    const c = await start({ elicitation: { respond: () => answer } });
    await search(c);

    const result = await analyze(c, site());

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("Not started");
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("does not ask again when the call says that the user confirmed", async () => {
    const respond = vi.fn(yes);
    const c = await start({ elicitation: { respond } });
    await search(c);

    const result = await analyze(c, site({ confirmed: true }));

    expect(result.isError).toBeFalsy();
    expect(respond).not.toHaveBeenCalled();
    expect(c.analyze).toHaveBeenCalledOnce();
  });

  it("falls back on the estimate and `confirmed` when the client fails to show the question", async () => {
    const c = await start({
      elicitation: {
        respond: () => {
          throw new Error("the form did not open");
        },
      },
    });
    await search(c);

    const result = await analyze(c, site());

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("confirmed: true");
    expect(c.analyze).not.toHaveBeenCalled();
    expect(c.logs.join("\n")).toContain("the form did not open");
  });

  it("falls back on the estimate and `confirmed` when the client can only open an address", async () => {
    const respond = vi.fn(yes);
    const c = await start({ elicitation: { capability: { url: {} }, respond } });
    await search(c);

    const result = await analyze(c, site());

    expect(textOf(result)).toContain("confirmed: true");
    expect(respond).not.toHaveBeenCalled();
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("does not ask while another analysis is going: it says which one", async () => {
    const respond = vi.fn(yes);
    const c = await start({ elicitation: { respond } });
    await search(c);
    await analyze(c, { url: HOME });

    const result = await analyze(c, site());

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(R1);
    expect(respond).not.toHaveBeenCalled();
  });
});

describe("flawdot_analyze, for a client that cannot be asked", () => {
  it("gives the estimate, starts nothing, and says to ask the user and call again with `confirmed: true`", async () => {
    const c = await start();
    await search(c);

    const result = await analyze(c, site());

    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("4 captures");
    expect(text).toContain("Nothing was started");
    expect(text).toContain("Ask the user");
    expect(text).toContain("confirmed: true");
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("starts the analysis when it is called again with `confirmed: true`", async () => {
    const c = await start();
    await search(c);
    await analyze(c, site());

    const result = await analyze(c, site({ confirmed: true }));

    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain(R1);
    expect(c.analyze).toHaveBeenCalledOnce();
  });
});

describe("flawdot_analyze, for pages that cannot be analyzed", () => {
  it("refuses a page that the search did not find, and says to search first", async () => {
    const c = await start({ elicitation: { respond: yes } });
    await search(c);

    const result = await analyze(c, site({ pages: [HOME, `${SITE}/secret`] }));

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("flawdot_discover");
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("refuses pages before any search, and does not repeat the address", async () => {
    const c = await start({ elicitation: { respond: yes } });

    const result = await analyze(c, site({ pages: [`${SITE}/?token=SECRET-WORD`] }));

    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain("SECRET-WORD");
  });

  it("refuses pages of another site than the address, because a run is one site", async () => {
    const other: DiscoveryResult = makeDiscovery({
      origin: "http://other.example",
      groups: [],
      options: [
        {
          id: "single",
          isRecommended: true,
          pages: [{ url: "http://other.example/", templateKey: "/", templateSize: 1 }],
          captures: 2,
          minutes: 1,
          costUsd: null,
        },
      ],
    });
    const c = await start({
      kernel: {
        discover: (input: string) =>
          Promise.resolve(input.includes("other") ? other : makeDiscovery()),
      },
      elicitation: { respond: yes },
    });
    await search(c);
    await search(c, "http://other.example/");

    const result = await analyze(c, { url: HOME, pages: [HOME, "http://other.example/"] });

    expect(result.isError).toBe(true);
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("refuses pages that are all on another site than the address, which is the site that was asked for", async () => {
    const other = makeDiscovery({
      origin: "http://other.example",
      groups: [],
      options: [
        {
          id: "single",
          isRecommended: true,
          pages: [{ url: "http://other.example/", templateKey: "/", templateSize: 1 }],
          captures: 2,
          minutes: 1,
          costUsd: null,
        },
      ],
    });
    const c = await start({ kernel: { discover: () => Promise.resolve(other) } });
    await search(c, "http://other.example/");

    const result = await analyze(c, { url: HOME, pages: ["http://other.example/"] });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(SITE);
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("refuses a page that is chosen twice, whatever its spelling", async () => {
    const c = await start({ elicitation: { respond: yes } });
    await search(c);

    const result = await analyze(c, site({ pages: [HOME, "HTTP://Shop.example/#top"] }));

    expect(result.isError).toBe(true);
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it("says INVALID_INPUT for an address of the site that is not an address", async () => {
    const c = await start({ elicitation: { respond: yes } });
    await search(c);

    const result = await analyze(c, site({ url: "not a url" }));

    expect(result.isError).toBe(true);
    expect(c.analyze).not.toHaveBeenCalled();
  });

  it.each([
    ["no page", { url: HOME, pages: [] }],
    ["more than 100 pages", { url: HOME, pages: Array.from({ length: 101 }, () => HOME) }],
    ["`confirmed` that is not true or false", { url: HOME, pages: [HOME], confirmed: "yes" }],
  ])("refuses %s before it reaches the tool", async (_label, arguments_) => {
    const c = await start({ elicitation: { respond: yes } });

    const result = await analyze(c, arguments_);

    expect(result.isError).toBe(true);
    expect(c.analyze).not.toHaveBeenCalled();
  });
});
