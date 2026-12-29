import { useState, type KeyboardEvent } from "react";
import type { Category, FindingId, ReportFinding, ReportPage } from "@flawdot/core-model";
import { FindingCard } from "./FindingCard.js";
import { moveFocus, type FocusStep } from "./focus-move.js";
import { fmt } from "./format.js";
import type { Labels } from "./labels/index.js";
import { UI } from "./ui-text.js";

export interface FindingListProps {
  page: ReportPage;
  labels: Labels;
  selectedId: FindingId | null;
  /** Shows the suggestions that are behind "Show N more" too (the printed report). */
  expandAll?: boolean | undefined;
  onSelect?: ((id: FindingId) => void) | undefined;
  onIgnore?: ((id: FindingId) => void) | undefined;
  onCopyPrompt?: ((id: FindingId) => void) | undefined;
}

const KEYS_TO_MOVE: Readonly<Record<string, FocusStep>> = {
  ArrowDown: "next",
  ArrowUp: "previous",
};

/**
 * The problems of a page in the order of their circles, the ones of the whole page last. The AI suggestions that the
 * report folds are behind a button per category; selecting a circle whose card is folded opens it. The problems that
 * were ignored and the ones fixed since the last run come after, apart. The folded suggestions that were opened are
 * remembered by this component: give it a `key` that changes with the page, so another page starts folded.
 */
export function FindingList({
  page,
  labels,
  selectedId,
  expandAll = false,
  onSelect,
  onIgnore,
  onCopyPrompt,
}: FindingListProps) {
  const [expanded, setExpanded] = useState<ReadonlySet<Category>>(new Set());

  const folded = new Set<FindingId>(page.suggestions?.flatMap((list) => list.more));
  const isHidden = (item: ReportFinding): boolean =>
    !expandAll &&
    folded.has(item.finding.id) &&
    item.finding.id !== selectedId &&
    !expanded.has(item.finding.category);

  const open = page.findings.filter((item) => !item.ignored);
  const ignored = page.findings.filter((item) => item.ignored);
  const hiddenByCategory = new Map<Category, number>();
  for (const item of open) {
    if (isHidden(item)) {
      const category = item.finding.category;
      hiddenByCategory.set(category, (hiddenByCategory.get(category) ?? 0) + 1);
    }
  }

  const card = (item: ReportFinding) => (
    <li key={item.finding.id}>
      <FindingCard
        item={item}
        labels={labels}
        selected={item.finding.id === selectedId}
        onSelect={onSelect}
        onIgnore={onIgnore}
        onCopyPrompt={onCopyPrompt}
      />
    </li>
  );

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    const step = KEYS_TO_MOVE[event.key];
    if (step !== undefined) moveFocus(event, step, onSelect);
  };

  return (
    // The handler only moves the focus between the title buttons, which are real buttons and work with the keyboard.
    <div className="fd-list" onKeyDown={onKeyDown}>
      <ol className="fd-list__open">
        {open.filter((item) => !isHidden(item)).map(card)}
        {[...hiddenByCategory].map(([category, n]) => (
          <li key={`more-${category}`} className="fd-list__more">
            <button type="button" onClick={() => setExpanded(new Set([...expanded, category]))}>
              {fmt(UI.showMore, { n, category: labels.category[category] })}
            </button>
          </li>
        ))}
      </ol>
      {ignored.length === 0 ? null : (
        <details className="fd-list__ignored">
          <summary>{fmt(UI.ignoredSection, { n: ignored.length })}</summary>
          <ol>{ignored.map(card)}</ol>
        </details>
      )}
      {page.fixed === undefined || page.fixed.length === 0 ? null : (
        <details className="fd-list__fixed" open>
          <summary>{UI.fixedSection}</summary>
          <ol>
            {page.fixed.map((finding) => (
              <li key={finding.id}>
                <FindingCard item={{ finding, ignored: false }} labels={labels} variant="fixed" />
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
