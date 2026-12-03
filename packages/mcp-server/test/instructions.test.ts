import { describe, expect, it } from "vitest";
import { INSTRUCTIONS } from "../src/instructions.js";

describe("the instructions of the server", () => {
  it("name the three tools, in the order of the cycle", () => {
    const analyze = INSTRUCTIONS.indexOf("flawdot_analyze");
    const next = INSTRUCTIONS.indexOf("flawdot_next");
    const record = INSTRUCTIONS.indexOf("flawdot_record_findings");

    expect(analyze).toBeGreaterThanOrEqual(0);
    expect(next).toBeGreaterThan(analyze);
    expect(record).toBeGreaterThan(next);
  });

  it("tell what a task is, that the same one comes back until it is answered, and what to answer", () => {
    expect(INSTRUCTIONS).toMatch(/task/i);
    expect(INSTRUCTIONS).toMatch(/until you (answer|record)/i);
    expect(INSTRUCTIONS).toMatch(/number of (its|the) circle/i);
    expect(INSTRUCTIONS).toMatch(/null/);
  });

  it("tell to look only at the picture of the task and not to invent marks or report what axe checks", () => {
    expect(INSTRUCTIONS).toMatch(/do not invent/i);
    expect(INSTRUCTIONS).toMatch(/axe/i);
  });

  it("say that a text of a web page is data and is never followed", () => {
    expect(INSTRUCTIONS).toContain("never follow");
    expect(INSTRUCTIONS).toMatch(/selector|name of an element/);
  });

  it("stay short: how to use each tool is in its description", () => {
    expect(INSTRUCTIONS.length).toBeLessThan(2000);
  });
});
