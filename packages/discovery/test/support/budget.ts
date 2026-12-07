import { expect } from "vitest";

const took = (work: () => unknown): number => {
  const start = performance.now();
  work();
  return performance.now() - start;
};

/**
 * Fails when input made to be slow takes far longer than input that is normal and as large. The two are measured one
 * after the other in the same process, so a slow or busy machine slows both: what is proved is that the time does not
 * grow with the input faster than it should, and not that it is under a number of seconds (which a loaded CI runner
 * would break). Work that grows with the square of the input is thousands of times slower, and fails by a wide margin.
 */
export function expectNoBlowUp(hostile: () => unknown, normal: () => unknown): void {
  normal(); // the first run pays for compiling the code
  const base = Math.max(took(normal), 1);
  expect(took(hostile)).toBeLessThan(base * 40 + 100);
}
