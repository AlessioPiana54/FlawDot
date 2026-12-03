import {
  FlawDotError,
  numberFindings,
  originOf,
  toFinding,
  type AiAnalyzer,
  type Annotator,
  type Capture,
  type Finding,
  type FindingDraft,
  type FindingRepository,
  type IdGenerator,
  type InputPlugin,
  type LivePage,
  type RuleAnalyzer,
} from "@flawdot/core-model";
import { analyzeWithAi } from "./ai-analysis.js";
import { dedupeAiAgainstRules } from "./dedupe.js";
import { toErrorShape } from "./errors.js";
import { namesOfFindings } from "./names.js";
import { capturedOf, locate, type RunContext, type Step, type TaskState } from "./task.js";

export interface StepDeps {
  readonly input: Pick<InputPlugin, "capture">;
  readonly analyzers: readonly RuleAnalyzer[];
  readonly aiAnalyzers: readonly AiAnalyzer[];
  readonly findings: Pick<FindingRepository, "saveAll">;
  readonly annotator: Annotator;
  readonly ids: IdGenerator;
}

/** The findings of some drafts of an analyzer, with the ids that the run gives and the place of this page. */
function findingsFrom(
  drafts: readonly FindingDraft[],
  task: TaskState,
  ctx: RunContext,
  ids: StepDeps["ids"],
): Finding[] {
  return drafts.map((draft) =>
    toFinding(draft, {
      id: ids.findingId(),
      runId: ctx.runId,
      pageUrl: task.target.url,
      templateKey: task.target.templateKey,
      viewport: task.viewport.name,
      language: ctx.language,
    }),
  );
}

/**
 * Captures the page and runs the rule analyzers on it. The two cannot be told apart: the analyzers need the page open,
 * and the capture module keeps it open only for the time of the callback it is given, so they run inside the capture.
 *
 * An analyzer that fails does not end the capture. An error thrown inside the callback would: the capture closes the
 * browser and throws it, and the screenshot is lost. So each analyzer is run on its own and its failure is noted, and the
 * findings it made, if it made any, are dropped: a bad draft is a failure of the analyzer, and half of its work is not kept.
 * A cancel is the one error that goes on, and the capture ends.
 */
function captureStep(deps: StepDeps): Step {
  return {
    name: "capture",
    interruptible: true,
    async run(task, ctx) {
      ctx.emit({ type: "phase", ...locate(task, ctx.runId), phase: "capture" });
      let reachedLivePage = false;

      const analyze = async (live: LivePage, capture: Capture): Promise<void> => {
        reachedLivePage = true;
        task.capture = capture;
        ctx.emit({ type: "phase", ...locate(task, ctx.runId), phase: "rules" });
        for (const analyzer of deps.analyzers) {
          try {
            const { drafts, needsReview, offenders } = await analyzer.analyze(
              capture,
              { language: ctx.language, livePage: live },
              ctx.signal,
            );
            task.findings.push(...findingsFrom(drafts, task, ctx, deps.ids));
            task.needsReview += needsReview;
            for (const { ruleId, marks } of offenders ?? []) {
              for (const mark of marks) {
                const ids = task.ruleMarks.get(mark) ?? new Set<string>();
                task.ruleMarks.set(mark, ids.add(ruleId));
              }
            }
            if (!task.analyzed.includes(analyzer.category)) task.analyzed.push(analyzer.category);
          } catch (error) {
            if (ctx.signal.aborted) throw error; // a cancel goes on: the capture ends
            task.problems.push({
              analyzer: analyzer.id,
              error: toErrorShape(
                error,
                `The ${analyzer.id} analyzer failed unexpectedly on ${originOf(task.target.url)}.`,
              ),
            });
          }
        }
      };

      const withAnalyzers = deps.analyzers.length > 0;
      task.capture = await deps.input.capture(
        task.target,
        task.viewport,
        { runId: ctx.runId, projectId: ctx.projectId, limits: ctx.limits },
        ctx.signal,
        withAnalyzers ? analyze : undefined,
      );
      if (withAnalyzers && !reachedLivePage) {
        throw new FlawDotError(
          "INTERNAL",
          "The input did not hand the live page to the analyzers.",
        );
      }
    },
  };
}

/**
 * Asks the AI about the page, one analyzer at a time on every tile, with the capture that is already there (the page does
 * not need to be open). It never throws: an analyzer that fails is a problem of that analyzer, and the others stay. The
 * findings get their ids after all of them are done, in the order of the analyzers, so that the same answers give the
 * same ids whoever answers first. A category is analyzed only if every tile of its analyzer was answered. When nobody
 * answers (`none`) the step does nothing, and sends no `phase: "ai"`. It is `interruptible`, because a cancel while the
 * AI is busy must not save what it brought.
 */
function aiStep(deps: StepDeps): Step {
  return {
    name: "ai",
    interruptible: true,
    async run(task, ctx) {
      if (!ctx.ai.enabled || deps.aiAnalyzers.length === 0) return;
      ctx.emit({ type: "phase", ...locate(task, ctx.runId), phase: "ai" });
      const capture = capturedOf(task);
      const results = await Promise.all(
        deps.aiAnalyzers.map(async (analyzer) => ({
          analyzer,
          result: await analyzeWithAi(analyzer, capture, ctx.language, ctx.ai, ctx.signal),
        })),
      );
      for (const { analyzer, result } of results) {
        if (result.kind === "analyzed") {
          try {
            // A draft that toDrafts accepted but the finding schema does not is a failure of this analyzer, as for the rules.
            task.findings.push(...findingsFrom(result.drafts, task, ctx, deps.ids));
            if (!task.analyzed.includes(analyzer.category)) task.analyzed.push(analyzer.category);
            task.promptVersions[analyzer.id] = result.promptVersion;
          } catch (error) {
            task.problems.push({
              analyzer: analyzer.id,
              error: toErrorShape(
                error,
                `The ${analyzer.id} analyzer failed unexpectedly on ${originOf(task.target.url)}.`,
              ),
            });
          }
        } else if (result.kind === "not_applicable") {
          // No findings to check. Two analyzers can share a category: one that scored it keeps it, as `categoriesOf` decides.
          if (!task.notApplicable.includes(analyzer.category)) {
            task.notApplicable.push(analyzer.category);
          }
          task.promptVersions[analyzer.id] = result.promptVersion; // it was asked, and its prompt gave this answer
        } else if (result.kind === "failed" && result.report) {
          task.problems.push({ analyzer: analyzer.id, error: result.error });
        }
      }
    },
  };
}

/**
 * Drops the finding of the AI that a rule of axe already made on the same element (also one that axe only counted),
 * before the numbers are given.
 */
const dedupeStep: Step = {
  name: "dedupe",
  async run(task) {
    task.findings = dedupeAiAgainstRules(task.findings, task.ruleMarks).kept;
  },
};

/**
 * Numbers the findings that count. An ignored problem is not numbered and is not drawn, so the others are numbered as
 * if it were not there: the circle 1 is always the first problem that the user sees.
 */
const numberStep: Step = {
  name: "number",
  async run(task, ctx) {
    const visible = task.findings.filter(
      (finding) => ctx.states.get(finding.fingerprint)?.kind !== "ignored",
    );
    const numbered = numberFindings(visible);
    const byId = new Map(numbered.map((finding) => [finding.id, finding]));
    task.findings = task.findings.map((finding) => byId.get(finding.id) ?? finding); // an ignored one stays as it is
    task.visible = numbered;
    // All the findings, the ignored too: they stay in the list of the report, and the user can bring them back.
    task.names = namesOfFindings(capturedOf(task), task.findings);
  },
};

/**
 * Saves the findings (all of them, the ignored too) and then draws the picture. The picture comes second because a
 * failure to draw it must not lose the findings: it is noted, the capture goes on without the picture, and nothing
 * saved has to be taken back (the repository has no way to delete). The annotator is not given a signal, so this
 * part is not interrupted.
 */
function persistStep(deps: StepDeps): Step {
  return {
    name: "persist",
    async run(task) {
      const capture = capturedOf(task);
      await deps.findings.saveAll(task.findings);
      try {
        task.annotatedPath = (await deps.annotator.annotate(capture, task.visible)).path;
      } catch (error) {
        task.problems.push({
          analyzer: "annotation",
          error: toErrorShape(
            error,
            `The picture with the circles of ${originOf(task.target.url)} could not be drawn.`,
          ),
        });
      }
    },
  };
}

/** Tells that the capture is done, after the problems of the analyzers, so that they come before the end of the page. */
const doneStep: Step = {
  name: "done",
  async run(task, ctx) {
    for (const problem of task.problems) {
      // A refused key is told once for the run, by the first analyzer in the order of the list that was refused. The right
      // is taken here, just before the event goes out, and not when the failure is found: a page that is lost before this
      // point (its save fails) leaves it for the next page. No `await` between the claim and the event.
      if (problem.error.code === "AI_AUTH" && !ctx.ai.claimAuthReport()) continue;
      ctx.emit({
        type: "analysis_failed",
        ...locate(task, ctx.runId),
        analyzer: problem.analyzer,
        error: problem.error,
      });
    }
    ctx.emit({
      type: "capture_done",
      ...locate(task, ctx.runId),
      findings: task.visible.length,
      costUsd: null,
    });
  },
};

/** The steps of a task, in order. The two of the AI are there only when the kernel has an AI analyzer. */
export function createSteps(deps: StepDeps): readonly Step[] {
  const ai = deps.aiAnalyzers.length > 0 ? [aiStep(deps), dedupeStep] : [];
  return [captureStep(deps), ...ai, numberStep, persistStep(deps), doneStep];
}
