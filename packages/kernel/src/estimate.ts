import { estimateRun, type AnalysisPlan, type RunEstimate } from "@flawdot/core-model";
import type { AiCaps } from "./ai-session.js";

/** What an analysis comes to before it starts: the captures, minutes and cost of the plan, and the most AI tasks it can make. */
export interface PlanEstimate extends RunEstimate {
  /**
   * Up to this many requests of the AI (one for each tile of each analyzer, within the caps of a page and of the run); null
   * when no AI is asked or the kernel has no analyzer of the AI. The tiles of a page are known only when it is captured, so
   * this is the most it can be.
   */
  readonly aiTasks: number | null;
}

export function planEstimate(plan: AnalysisPlan, caps: AiCaps, aiAnalyzers: number): PlanEstimate {
  const base = estimateRun({
    pages: plan.pages.length,
    viewports: plan.viewports.length,
    ai: plan.ai,
  });
  const asks = plan.ai.kind !== "none" && aiAnalyzers > 0;
  return { ...base, aiTasks: asks ? Math.min(caps.perRun, base.captures * caps.perPage) : null };
}
