// Text that comes from a page or from an AI, made safe to put in a sentence of ours: one line, no invisible characters,
// cut to a length. The result and the Markdown report both use it, so a page cannot start a line of its own in either.

// Control characters and format characters (zero-width, direction marks). The line and paragraph separators count
// as spaces for the collapse below, so they are not listed here.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;

/** One line: no control or invisible characters, every run of blanks is one space, no blank at the ends. */
export const flattenText = (text: string): string =>
  text.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();

/** One line, cut at `max` characters (the cut is marked with "…"). A page can send millions of characters. */
export function cleanText(text: string, max: number): string {
  // Cut a generous length before the work, then at the limit by characters (never in the middle of a pair).
  const flat = flattenText(text.slice(0, max * 4 + 8));
  const characters = Array.from(flat);
  return characters.length > max ? `${characters.slice(0, max - 1).join("")}…` : flat;
}

/** Text from a page, in one line and between quotes (`"` and `\` escaped), at most `max` characters long. */
export const quoteText = (text: string, max: number): string =>
  JSON.stringify(cleanText(text, max));

/** Circle numbers as a person writes them: "3-8, 10". A run of three or more is a range, a shorter one is listed. */
export function formatNumbers(numbers: readonly number[]): string {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const parts: string[] = [];
  let index = 0;
  while (index < sorted.length) {
    let end = index;
    while (end + 1 < sorted.length && sorted[end + 1] === (sorted[end] ?? 0) + 1) end += 1;
    const first = sorted[index] ?? 0;
    const last = sorted[end] ?? first;
    if (end - index >= 2) parts.push(`${String(first)}-${String(last)}`);
    else for (let n = index; n <= end; n += 1) parts.push(String(sorted[n]));
    index = end + 1;
  }
  return parts.join(", ");
}

/**
 * The end of a selector, which is the part that tells the element: whole segments (split at " > ") from the last one,
 * up to `max` characters, with a mark that the start was cut. A segment that is too long alone is cut at its start.
 * A selector is page text: it is cleaned (no lines, no invisible characters) like the rest.
 */
export function selectorTail(selector: string, max: number): string {
  const sliced = selector.length > max * 4 + 8;
  const piece = flattenText(selector.slice(-(max * 4 + 8)));
  const segments = piece.split(" > ");
  const kept: string[] = [];
  let length = 0;
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    const segment = segments[index] ?? "";
    const added = Array.from(segment).length + (kept.length > 0 ? 3 : 0);
    if (length + added > max) break;
    kept.unshift(segment);
    length += added;
  }
  if (kept.length === 0) {
    const last = Array.from(segments[segments.length - 1] ?? "");
    return `…${last.slice(-(max - 1)).join("")}`;
  }
  const whole = kept.length === segments.length && !sliced;
  return whole ? kept.join(" > ") : `… > ${kept.join(" > ")}`;
}
