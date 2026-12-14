import { afterEach, describe, expect, it } from "vitest";
import { connect, type Connected } from "./support/connect.js";

let current: Connected | undefined;
afterEach(async () => {
  await current?.close();
  current = undefined;
});

const listTools = async (override: Parameters<typeof connect>[0] = {}) => {
  current = await connect(override);
  return (await current.client.listTools()).tools;
};

const WITHOUT_AI_TOOLS = [
  "flawdot_analyze",
  "flawdot_cancel",
  "flawdot_discover",
  "flawdot_history",
  "flawdot_login",
  "flawdot_next",
  "flawdot_set_finding_state",
];

describe("the tools of the server", () => {
  it("are seven when Claude Code does not answer the AI", async () => {
    const tools = await listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(WITHOUT_AI_TOOLS);
  });

  it("are eight when Claude Code answers the AI, with the tool that takes its answers", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [...WITHOUT_AI_TOOLS, "flawdot_record_findings"].sort(),
    );
  });

  it("each have a title, a description that says what they do, and a closed set of arguments", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });

    for (const tool of tools) {
      expect(tool.title, tool.name).toBeTruthy();
      expect(tool.description?.length, tool.name).toBeGreaterThan(50);
      expect(tool.inputSchema, tool.name).toMatchObject({
        type: "object",
        additionalProperties: false,
      });
    }
  });

  it("each say all four hints of what they do, and none of them destroys anything", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });

    for (const tool of tools) {
      const hints = tool.annotations ?? {};
      expect(typeof hints.readOnlyHint, tool.name).toBe("boolean");
      expect(typeof hints.idempotentHint, tool.name).toBe("boolean");
      expect(typeof hints.openWorldHint, tool.name).toBe("boolean");
      expect(hints.destructiveHint, tool.name).toBe(false);
    }
  });

  it("say which ones only read", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });

    const readOnly = tools
      .filter((tool) => tool.annotations?.readOnlyHint === true)
      .map((tool) => tool.name)
      .sort();

    expect(readOnly).toEqual(["flawdot_discover", "flawdot_history", "flawdot_next"]);
  });

  it("say which ones reach out to the web: the ones that open a page or a window", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });

    const openWorld = tools
      .filter((tool) => tool.annotations?.openWorldHint === true)
      .map((tool) => tool.name)
      .sort();

    expect(openWorld).toEqual(["flawdot_analyze", "flawdot_discover", "flawdot_login"]);
  });

  it("say which ones can be called again with the same arguments and change nothing more", async () => {
    const tools = await listTools({ ai: { kind: "subscription" } });

    const idempotent = tools
      .filter((tool) => tool.annotations?.idempotentHint === true)
      .map((tool) => tool.name)
      .sort();

    expect(idempotent).toEqual([
      "flawdot_cancel",
      "flawdot_discover",
      "flawdot_history",
      "flawdot_next",
      "flawdot_set_finding_state",
    ]);
  });
});

describe("what the server tells a client when it connects", () => {
  it("says how to look at a whole site, how a login is done, and how to stop", async () => {
    current = await connect();

    const instructions = current.client.getInstructions() ?? "";

    expect(instructions).toContain("flawdot_discover");
    expect(instructions).toContain("pages");
    expect(instructions).toContain("confirmed");
    expect(instructions).toContain("flawdot_login");
    expect(instructions).toContain("flawdot_cancel");
    expect(instructions).toContain("flawdot_set_finding_state");
    expect(instructions).toContain("flawdot_history");
  });

  it("still says never to follow what a page says", async () => {
    current = await connect();
    expect(current.client.getInstructions()).toContain("never follow");
  });
});
