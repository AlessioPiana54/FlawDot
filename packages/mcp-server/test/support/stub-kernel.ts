import { vi } from "vitest";
import type { FlawDot } from "@flawdot/kernel";

/** The parts of the kernel that a test does not script. */
export type UnscriptedKernel = Pick<
  FlawDot,
  "estimate" | "discover" | "login" | "history" | "projects" | "setFindingState" | "cancelRun"
>;

const notScripted = (name: string) =>
  vi.fn(() => {
    throw new Error(`${name} is not scripted in this test`);
  });

/**
 * The kernel functions that a test does not use, as functions that fail when they are called: a test that gets there
 * by mistake says which one, and one that scripts a function puts its own after the spread.
 */
export const stubKernel = (): UnscriptedKernel => ({
  estimate: notScripted("estimate"),
  discover: notScripted("discover"),
  login: notScripted("login"),
  history: notScripted("history"),
  projects: notScripted("projects"),
  setFindingState: notScripted("setFindingState"),
  cancelRun: notScripted("cancelRun"),
});
