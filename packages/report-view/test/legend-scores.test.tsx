// @vitest-environment jsdom
import { DEFAULT_THEME } from "@flawdot/annotation/browser";
import { runIdSchema } from "@flawdot/core-model";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { labelsFor } from "../src/labels/index.js";
import { Legend } from "../src/Legend.js";
import { Scores } from "../src/Scores.js";
import { expectNoViolations } from "./support/axe.js";

afterEach(cleanup);

const en = labelsFor("en");
const it_ = labelsFor("it");

describe("Legend", () => {
  it("shows the three sizes of the PNG legend with their colours and their words", () => {
    const { container } = render(<Legend labels={en} />);
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["Critical", "Medium", "Low"]);
    const discs = [...container.querySelectorAll<HTMLElement>(".fd-legend__disc")];
    expect(discs.map((d) => d.style.width)).toEqual(["17px", "14px", "11px"]);
    expect(discs.map((d) => d.style.height)).toEqual(["17px", "14px", "11px"]);
    expect(discs.map((d) => d.style.background)).toEqual([
      "rgb(200, 51, 31)",
      "rgb(154, 93, 0)",
      "rgb(58, 116, 168)",
    ]);
    expect(DEFAULT_THEME.legend.discDiameters).toEqual({ critical: 17, medium: 14, low: 11 });
  });

  it("speaks the language of the report", () => {
    render(<Legend labels={it_} />);
    expect(screen.getAllByRole("listitem").map((i) => i.textContent)).toEqual([
      "Critica",
      "Media",
      "Bassa",
    ]);
  });

  it("has no axe violations", async () => {
    const { container } = render(<Legend labels={en} />);
    await expectNoViolations(container);
  });
});

const categories = { ui: 80, ux: null, accessibility: 60, conversion: null } as const;

describe("Scores", () => {
  it("gives the total as a number and as a word", () => {
    render(<Scores labels={en} score={72} band="needs_work" />);
    expect(screen.getByText("72")).toBeTruthy();
    expect(screen.getByText("Needs work")).toBeTruthy();
  });

  it("shows a score of 0 as 0, since it is a score and not a missing one", () => {
    const { container } = render(<Scores labels={en} score={0} band="critical" />);
    expect(container.querySelector(".fd-scores__value")?.textContent).toBe("0");
  });

  it("shows — for a score that is missing, never 0 or 100, and says that it was not analyzed", () => {
    const { container } = render(<Scores labels={en} score={null} band={null} />);
    expect(container.querySelector(".fd-scores__value")?.textContent).toBe("—Not analyzed");
    expect(container.querySelector(".fd-scores__band")).toBeNull();
    expect(screen.getByText("Not analyzed").className).toBe("fd-visually-hidden");
  });

  it("tells a category that was not analyzed from one that does not apply", () => {
    render(
      <Scores
        labels={en}
        score={70}
        band="needs_work"
        categories={categories}
        notApplicable={["conversion"]}
      />,
    );
    const value = (name: string) =>
      within(screen.getByText(name).closest("div") as HTMLElement).getByRole("definition");
    expect(value("UI").textContent).toBe("80");
    expect(value("UX").textContent).toBe("—Not analyzed");
    expect(value("Conversion").textContent).toBe("n/a");
  });

  it("treats every missing category as not analyzed when none is marked as not applicable", () => {
    render(<Scores labels={en} score={70} band="good" categories={categories} />);
    const cell = screen.getByText("Conversion").closest("div") as HTMLElement;
    expect(within(cell).getByRole("definition").textContent).toBe("—Not analyzed");
  });

  it("has no categories for the total of a site", () => {
    const { container } = render(<Scores labels={en} score={90} band="excellent" />);
    expect(container.querySelector("dl")).toBeNull();
  });

  it("says how the run compares with the last one", () => {
    render(
      <Scores
        labels={en}
        score={70}
        band="good"
        comparedWith={{
          previousRunId: runIdSchema.parse("01HZZZZZZZZZZZZZZZZZZZZZZZ"),
          previousStartedAt: "2026-12-01T10:00:00.000Z",
          new: 3,
          stillOpen: 5,
          fixed: 8,
        }}
      />,
    );
    expect(screen.getByText("3 new · 5 still open · 8 fixed")).toBeTruthy();
  });

  it("speaks the language of the report", () => {
    render(
      <Scores
        labels={it_}
        score={95}
        band="excellent"
        categories={categories}
        notApplicable={["conversion"]}
      />,
    );
    expect(screen.getByText("Eccellente")).toBeTruthy();
    expect(screen.getByText("Accessibilità")).toBeTruthy();
    expect(screen.getByText("n/d")).toBeTruthy();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Scores
        labels={en}
        score={70}
        band="good"
        categories={categories}
        notApplicable={["conversion"]}
      />,
    );
    await expectNoViolations(container);
  });
});
