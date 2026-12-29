import axe from "axe-core";
import { expect } from "vitest";

/**
 * Runs axe on the rendered markup and expects nothing. jsdom has no layout, so axe cannot work out colour contrast
 * there: the contrast of the tokens is checked by its own test, on the colours themselves.
 */
export async function expectNoViolations(container: Element): Promise<void> {
  const result = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  expect(
    result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(" | ")}`),
  ).toEqual([]);
}
