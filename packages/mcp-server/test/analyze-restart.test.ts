import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisPlan, PageTarget } from "@flawdot/core-model";
import type { DiscoveryStore } from "../src/ports.js";
import { connect, textOf, type Connected } from "./support/connect.js";
import { SITE, makeDiscovery } from "./support/discovery-result.js";

// A server that is started again knows the pages that an earlier one found, when the two share a store.

const connected: Connected[] = [];
afterEach(async () => {
  for (const each of connected.splice(0)) await each.close();
});

function sharedStore(failures: { save?: boolean; load?: boolean } = {}) {
  const files = new Map<string, readonly PageTarget[]>();
  const store: DiscoveryStore = {
    save: (origin, pages) =>
      failures.save === true
        ? Promise.reject(new Error("disk full"))
        : (files.set(origin, pages), Promise.resolve()),
    load: (origin) =>
      failures.load === true
        ? Promise.reject(new Error("unreadable"))
        : Promise.resolve(files.get(origin)),
  };
  return { store, files };
}

const server = async (store: DiscoveryStore): Promise<Connected> => {
  const estimate = vi.fn((plan: AnalysisPlan) => ({
    captures: plan.pages.length * plan.viewports.length,
    minutes: 1,
    costUsd: null,
    aiTasks: null,
  }));
  const discover = vi.fn((_input: string) => Promise.resolve(makeDiscovery()));
  const c = await connect(
    { discoveryStore: store },
    {
      elicitation: { respond: () => ({ action: "accept" as const, content: { confirm: true } }) },
      kernel: { estimate, discover },
    },
  );
  connected.push(c);
  return c;
};

const HOME = `${SITE}/`;
const SHOES = `${SITE}/products/shoes`;
const analyze = (c: Connected) =>
  c.client.callTool({
    name: "flawdot_analyze",
    arguments: { url: HOME, pages: [HOME, SHOES] },
  });

describe("flawdot_analyze after the server was started again", () => {
  it("analyzes the pages that an earlier server found, with the same templates", async () => {
    const { store } = sharedStore();
    const first = await server(store);
    await first.client.callTool({ name: "flawdot_discover", arguments: { url: HOME } });
    await analyze(first);
    const planBefore = first.analyze.mock.calls[0]?.[0];
    await first.close();

    const second = await server(store);
    const result = await analyze(second);

    expect(result.isError).toBeFalsy();
    expect(second.analyze).toHaveBeenCalledOnce();
    expect(second.analyze.mock.calls[0]?.[0]).toEqual(planBefore);
  });

  it("says to search again, and not why, when the server has no record of the site", async () => {
    const { store } = sharedStore();
    const second = await server(store);
    const result = await analyze(second);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("flawdot_discover");
    expect(second.analyze).not.toHaveBeenCalled();
  });

  it("still searches when the store cannot write, and says to search again when it cannot read", async () => {
    const broken = sharedStore({ save: true, load: true });
    const first = await server(broken.store);
    const searched = await first.client.callTool({
      name: "flawdot_discover",
      arguments: { url: HOME },
    });
    expect(searched.isError).toBeFalsy();
    const analyzed = await analyze(first);
    expect(analyzed.isError).toBeFalsy();
    await first.close();

    const second = await server(broken.store);
    const result = await analyze(second);
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("flawdot_discover");
    expect(textOf(result)).not.toContain("unreadable");
    expect(textOf(result)).not.toContain("disk full");
  });
});
