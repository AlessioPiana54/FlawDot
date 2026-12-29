// @vitest-environment jsdom
import { DEFAULT_THEME, layoutAnnotation, renderMarksBody } from "@flawdot/annotation/browser";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { imageOf } from "../src/geometry.js";
import { labelsFor } from "../src/labels/index.js";
import { Plate } from "../src/Plate.js";
import { expectNoViolations } from "./support/axe.js";
import { finding, item, page } from "./support/fixtures.js";

afterEach(cleanup);

const labels = labelsFor("en");
const findings = [
  finding(1, "critical", { box: [300, 200, 200, 60] }),
  finding(2, "medium", { box: [700, 300, 150, 50] }),
  finding(3, "low", { box: [200, 600, 300, 40] }),
];
const shot = page(findings.map((f) => item(f)));

const show = (extra: Partial<Parameters<typeof Plate>[0]> = {}) =>
  render(
    <Plate
      src="/shot.png"
      page={shot}
      findings={findings}
      language="en"
      labels={labels}
      selectedId={null}
      {...extra}
    />,
  );

describe("Plate: the screenshot with the circles over it", () => {
  it("draws the same shapes as the PNG, because it is the same drawing code", () => {
    const { container } = show();
    const image = imageOf(shot)!;
    const annotation = layoutAnnotation(findings, image, DEFAULT_THEME, "en");
    const expected = renderMarksBody({ ...annotation, legend: null }, image, DEFAULT_THEME);
    const reference = document.createElement("div");
    reference.innerHTML = `<svg><g>${expected}</g></svg>`;
    expect(container.querySelector("svg g")?.innerHTML).toBe(
      reference.querySelector("g")?.innerHTML,
    );
  });

  it("is as big as the screenshot, so that it scales with the image", () => {
    const { container } = show();
    expect(container.querySelector("svg")?.getAttribute("viewBox")).toBe("0 0 1440 900");
    expect(container.querySelector("svg")?.getAttribute("width")).toBeNull();
    expect(container.querySelector<HTMLElement>(".fd-plate")?.style.aspectRatio).toBe("1440 / 900");
  });

  it("puts a button over each circle, at the place of the circle and never smaller than 24 px", () => {
    show();
    const image = imageOf(shot)!;
    const marks = layoutAnnotation(findings, image, DEFAULT_THEME, "en").marks;
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    for (const mark of marks) {
      const button = buttons.find((b) =>
        b.getAttribute("aria-label")?.startsWith(`Problem ${mark.number},`),
      )!;
      expect(Number.parseFloat(button.style.left)).toBeCloseTo(
        (mark.center.x / image.width) * 100,
        3,
      );
      expect(Number.parseFloat(button.style.top)).toBeCloseTo(
        (mark.center.y / image.height) * 100,
        3,
      );
      const width = /^max\(24px, ([\d.]+)%\)$/.exec(button.style.width);
      expect(width).not.toBeNull();
      expect(Number.parseFloat(width?.[1] ?? "")).toBeCloseTo(
        ((2 * (mark.radius + mark.ring)) / image.width) * 100,
        3,
      );
    }
  });

  it("names each button with the number, the severity in words and the title", () => {
    show();
    expect(screen.getByRole("button", { name: "Problem 1, Critical: Title 1" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Problem 2, Medium: Title 2" })).toBeTruthy();
  });

  it("speaks the language of the report", () => {
    show({ labels: labelsFor("it"), language: "it" });
    expect(screen.getByRole("button", { name: "Problema 1, Critica: Title 1" })).toBeTruthy();
  });

  it("draws no circle for an ignored or a whole-page problem", () => {
    const ignored = finding(null, "low", { seed: 8 });
    const whole = finding(null, "low", { seed: 9, page: true });
    show({ findings: [...findings, ignored, whole] });
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("tells the selected one, and only that one is in the tab order", () => {
    show({ selectedId: findings[1]!.id });
    const buttons = screen.getAllByRole("button");
    expect(buttons.filter((b) => b.getAttribute("aria-current") === "true")).toHaveLength(1);
    expect(buttons.filter((b) => b.tabIndex === 0)).toHaveLength(1);
    expect(screen.getByRole("button", { name: /Problem 2/ }).tabIndex).toBe(0);
  });

  it("puts the first circle in the tab order when nothing is selected", () => {
    show();
    const tabbable = screen.getAllByRole("button").filter((b) => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
  });

  it("selects on click and moves with the arrows, Home and End", () => {
    const onSelect = vi.fn();
    show({ onSelect });
    const [first, second, third] = screen.getAllByRole("button") as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    fireEvent.click(second);
    expect(onSelect).toHaveBeenLastCalledWith(findings[1]!.id);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: "ArrowDown" });
    expect(document.activeElement).toBe(third);
    fireEvent.keyDown(third, { key: "ArrowDown" });
    expect(document.activeElement).toBe(third);
    fireEvent.keyDown(third, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(second);
    fireEvent.keyDown(second, { key: "Home" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "End" });
    expect(document.activeElement).toBe(third);
    expect(onSelect).toHaveBeenLastCalledWith(findings[2]!.id);
    fireEvent.keyDown(third, { key: "a" });
    expect(document.activeElement).toBe(third);
  });

  it("works without a handler", () => {
    show();
    const [first, second] = screen.getAllByRole("button") as [HTMLElement, HTMLElement];
    fireEvent.click(first);
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(document.activeElement).toBe(second);
  });

  it("is not drawn when the page has no screenshot", () => {
    const failed = page([], { status: "failed", screenshot: null, score: null, band: null });
    const { container } = show({ page: failed, findings: [] });
    expect(container.innerHTML).toBe("");
  });

  it("uses the density that it is given instead of the one of the screenshot", () => {
    const { container } = show({ scale: 2 });
    const body = container.querySelector("svg g")?.innerHTML ?? "";
    const standard = show().container.querySelector("svg g")?.innerHTML ?? "";
    expect(body).not.toBe(standard);
  });

  it("works the density out from the width of the viewport of the page, whatever it is", () => {
    const narrow = { ...shot, viewportWidth: 720 };
    const fromPage = show({ page: narrow }).container.querySelector("svg g")?.innerHTML;
    cleanup();
    const given = show({ scale: 2 }).container.querySelector("svg g")?.innerHTML;
    expect(fromPage).toBeTruthy();
    expect(fromPage).toBe(given);
  });

  it("makes the circles twice as big on a screenshot at twice the density", () => {
    const retina = page(
      findings.map((f) => item(f)),
      { screenshot: { path: "/s.png", width: 2880, height: 1800 } },
    );
    const { container } = show({ page: retina });
    const first = container.querySelector("svg g circle:nth-of-type(2)");
    expect(Number(first?.getAttribute("r"))).toBe(DEFAULT_THEME.diameters.critical);
  });

  it("puts nothing of the page in the drawing: only numbers and the colours of the theme", () => {
    const hostile = finding(1, "critical", {
      title: '<script>alert(1)</script> "></g><img src=x onerror=alert(1)>',
    });
    const { container } = show({
      findings: [hostile],
      page: page([item(hostile)]),
    });
    const markup = container.querySelector("svg")?.innerHTML ?? "";
    expect(markup).not.toContain("script");
    expect(markup).not.toContain("onerror");
    expect(container.querySelector("img[src='x']")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = show({ selectedId: findings[0]!.id });
    await expectNoViolations(container);
  });
});
