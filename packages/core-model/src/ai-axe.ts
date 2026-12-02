/**
 * The rule keys of the AI that say the same thing as a rule of axe, by the id of that rule. The AI is told in its
 * instructions not to report what axe checks, so the overlap is small and the table is short on purpose: a wrong pair
 * would drop a real problem. Both sides are exact (lowercase). A test in `cli`, which sees the packs and axe, checks
 * that every key in this table exists.
 */
export const AI_AXE_EQUIVALENTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    "ambiguous-label-or-icon",
    new Set([
      "link-name",
      "button-name",
      "input-button-name",
      "aria-command-name",
      "image-alt",
      "input-image-alt",
      "role-img-alt",
      "svg-img-alt",
    ]),
  ],
  ["form-friction", new Set(["label", "select-name", "aria-input-field-name"])],
  [
    "hard-to-scan-content",
    new Set(["heading-order", "empty-heading", "page-has-heading-one", "list", "listitem"]),
  ],
  ["empty-or-placeholder-state", new Set(["empty-heading"])],
]);
