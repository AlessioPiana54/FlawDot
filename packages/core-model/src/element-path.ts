import type { ElementPath } from "./plugins.js";

// An element that a selector of the page cannot reach (it is in a shadow root, or in an iframe) is written as one text,
// so that `Element.selector` stays a string everywhere: the database, the report, the Markdown, the MCP. The text is the
// selectors of the path joined by a separator:
//
//   #host >>> #button          #button inside the open shadow root of #host (any number of levels: a >>> b >>> c)
//   iframe |> #field           #field in the document of the iframe
//   iframe |> #h >>> #x |> #y  a shadow root in an iframe, and an iframe after it
//
// A separator is exactly " >>> " or " |> ", with a space on each side, and is looked for only outside quotes, brackets
// and parentheses and after no backslash, so a selector such as `[title=" >>> "]` is one selector. Everything here is
// pure and never throws: a text that is not a well-made path is read as one plain selector, which matches nothing if it
// is not a selector.

export const SELECTOR_SHADOW_SEPARATOR = " >>> ";
export const SELECTOR_FRAME_SEPARATOR = " |> ";
/** The most documents in a path, and the most selectors in one list: the limits that the measuring of a path has. */
export const SELECTOR_PATH_STEPS_MAX = 10;

/** The pieces of a text that are between the separators found outside quotes, brackets and parentheses; null if it is not well made. */
function split(selector: string): { text: string; separator: string }[] | null {
  const pieces: { text: string; separator: string }[] = [];
  let quote = "";
  let square = 0;
  let round = 0;
  let start = 0;
  let separator = "";
  for (let index = 0; index < selector.length; index++) {
    const char = selector.charAt(index);
    if (char === "\\") {
      index++; // the character after a backslash means nothing here
      continue;
    }
    if (quote !== "") {
      if (char === quote) quote = "";
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "[") square++;
    else if (char === "]") square--;
    else if (char === "(") round++;
    else if (char === ")") round--;
    if (square < 0 || round < 0) return null;
    if (char !== " " || square > 0 || round > 0) continue;
    for (const candidate of [SELECTOR_SHADOW_SEPARATOR, SELECTOR_FRAME_SEPARATOR]) {
      if (!selector.startsWith(candidate, index)) continue;
      pieces.push({ text: selector.slice(start, index), separator });
      separator = candidate;
      index += candidate.length - 1;
      start = index + 1;
      break;
    }
  }
  if (quote !== "" || square !== 0 || round !== 0) return null;
  pieces.push({ text: selector.slice(start), separator });
  return pieces;
}

/**
 * The path that a text stands for: a list of selectors for each run of shadow roots, a string for a step into an iframe
 * (the `ElementPath` of axe). A text with no separator, or one that is not well made (a piece that is empty, a separator
 * with no spaces, a quote or bracket that is not closed, more than ten documents or ten selectors in a list), is the
 * plain selector `[text]`.
 */
export function parseSelectorPath(selector: string): ElementPath {
  const pieces = split(selector);
  if (pieces === null || pieces.length === 1) return [selector];
  if (pieces.some((piece) => piece.text.trim() === "")) return [selector];

  const documents: string[][] = [];
  for (const piece of pieces) {
    const current = documents[documents.length - 1];
    if (current === undefined || piece.separator === SELECTOR_FRAME_SEPARATOR) {
      documents.push([piece.text]);
    } else {
      current.push(piece.text);
    }
  }
  if (
    documents.length > SELECTOR_PATH_STEPS_MAX ||
    documents.some((list) => list.length > SELECTOR_PATH_STEPS_MAX)
  ) {
    return [selector];
  }
  return documents.map((list) => (list.length === 1 ? (list[0] as string) : list));
}

/** The text of a path: the contrary of `parseSelectorPath`. */
export function formatSelectorPath(path: ElementPath): string {
  return path
    .map((step) => (typeof step === "string" ? step : step.join(SELECTOR_SHADOW_SEPARATOR)))
    .join(SELECTOR_FRAME_SEPARATOR);
}

/** What a piece of a path is for: a step on the way to the document of the element, or the element itself. */
export type PieceRole = "frame" | "element";

/**
 * `change` applied to each selector of a path, and the results joined by the separators. For a text that is one plain
 * selector the result is exactly `change(selector)`, so what is done to a selector with no path is not changed at all.
 * Otherwise `change` also says the role of the piece: "frame" for the selectors of every step before the last (the
 * iframes, and the shadow hosts, that lead to the document of the element), "element" for the ones of the last step.
 */
export function mapSelectorPath(
  selector: string,
  change: (piece: string, role?: PieceRole) => string,
): string {
  const path = parseSelectorPath(selector);
  const [first] = path;
  if (path.length === 1 && typeof first === "string") return change(selector);
  const last = path.length - 1;
  return formatSelectorPath(
    path.map((step, index) => {
      const role: PieceRole = index < last ? "frame" : "element";
      return typeof step === "string"
        ? change(step, role)
        : step.map((piece) => change(piece, role));
    }),
  );
}
