import type { FindingId, ReportFinding } from "@flawdot/core-model";
import { fmt, percent } from "./format.js";
import type { Labels } from "./labels/index.js";
import { UI } from "./ui-text.js";

export interface FindingCardProps {
  item: ReportFinding;
  labels: Labels;
  selected?: boolean | undefined;
  /** `fixed`: from the last run and not here any more, struck through, with no circle. */
  variant?: "open" | "fixed" | undefined;
  onSelect?: ((id: FindingId) => void) | undefined;
  /** Gives the Ignore button, or Restore when the problem is already ignored. */
  onIgnore?: ((id: FindingId) => void) | undefined;
  onCopyPrompt?: ((id: FindingId) => void) | undefined;
}

function badgeOf(item: ReportFinding, variant: "open" | "fixed", labels: Labels): string | null {
  if (variant === "fixed") return labels.finding.fixedBadge;
  if (item.ignored) return labels.finding.ignoredBadge;
  if (item.comparison === "new") return labels.finding.newBadge;
  if (item.comparison === "still_open") return labels.finding.stillOpenBadge;
  return null;
}

/**
 * One problem: its number, title, severity, where it comes from, why it matters and how to fix it. Everything that
 * comes from the page or from the AI is a text node, so it is shown as it is and never read as markup.
 */
export function FindingCard({
  item,
  labels,
  selected = false,
  variant = "open",
  onSelect,
  onIgnore,
  onCopyPrompt,
}: FindingCardProps) {
  const { finding } = item;
  const titleId = `finding-${finding.id}-title`;
  const badge = badgeOf(item, variant, labels);
  return (
    <article
      id={`finding-${finding.id}`}
      className="fd-card"
      data-severity={finding.severity}
      data-variant={item.ignored ? "ignored" : variant}
      aria-labelledby={titleId}
      aria-current={selected ? "true" : undefined}
    >
      <header className="fd-card__header">
        <span className="fd-card__number" data-severity={finding.severity}>
          {finding.number ?? labels.finding.page}
        </span>
        <h3 id={titleId} className="fd-card__title" dir="auto">
          {onSelect === undefined ? (
            finding.title
          ) : (
            <button type="button" data-finding-id={finding.id} onClick={() => onSelect(finding.id)}>
              {finding.title}
            </button>
          )}
        </h3>
        <p className="fd-card__meta">
          <span>{labels.severity[finding.severity]}</span>
          <span>{labels.category[finding.category]}</span>
          <span className="fd-card__source" data-source={finding.source.kind}>
            {finding.source.kind === "rule"
              ? labels.source.rule
              : `${labels.source.ai} · ${fmt(labels.confidence, { pct: percent(finding.source.confidence) })}`}
          </span>
          {badge === null ? null : <span className="fd-card__badge">{badge}</span>}
        </p>
      </header>
      <dl className="fd-card__body">
        <dt>{labels.finding.why}</dt>
        <dd dir="auto">{finding.explanation}</dd>
        <dt>{labels.finding.fix}</dt>
        <dd dir="auto">{finding.fix}</dd>
        {finding.evidence === null ? null : (
          <>
            <dt>{labels.finding.evidence}</dt>
            <dd dir="auto">
              <q>{finding.evidence}</q>
            </dd>
          </>
        )}
        <dt>{labels.finding.principle}</dt>
        <dd dir="auto">
          {finding.principle.code === null
            ? finding.principle.label
            : `${finding.principle.code} · ${finding.principle.label}`}
        </dd>
        {finding.location.kind === "page" ? null : (
          <>
            <dt>{labels.finding.element}</dt>
            <dd dir="auto">
              {item.name === undefined ? null : <q>{item.name} </q>}
              <code>{finding.location.selector}</code>
              {finding.location.count > 1 ? (
                <span> {fmt(labels.finding.elements, { n: finding.location.count })}</span>
              ) : null}
              {item.occurrences === undefined ? null : (
                <span> {fmt(labels.finding.similar, { n: item.occurrences })}</span>
              )}
            </dd>
          </>
        )}
      </dl>
      {onIgnore === undefined && onCopyPrompt === undefined ? null : (
        <footer className="fd-card__actions">
          {onCopyPrompt === undefined ? null : (
            <button type="button" onClick={() => onCopyPrompt(finding.id)}>
              {UI.copyPrompt}
            </button>
          )}
          {onIgnore === undefined ? null : (
            <button type="button" onClick={() => onIgnore(finding.id)}>
              {item.ignored ? UI.restore : UI.ignore}
            </button>
          )}
        </footer>
      )}
    </article>
  );
}
