import { cleanText } from "@flawdot/core-model";

// The one place that writes the characters of Markdown around text from a page. The Markdown report is read by a person
// and pasted into an AI assistant, so what a page or an AI wrote (a title, a selector, a name, an error message) must
// stay text: it cannot make a heading, a list, a link, an image or a tag, and it cannot close the block it is in.

const longestRun = (text: string, char: string): number => {
  let longest = 0;
  let run = 0;
  for (const c of text) {
    run = c === char ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
};

/**
 * Text from a page in a code span: one line, cut at `max`, with a delimiter of backticks longer than any run in the text,
 * so that nothing inside can close it. A code span shows its text as it is, which is why selectors, names, evidence and
 * addresses go in one. Empty text gives an empty string, since an empty code span is not one.
 */
export function codeSpan(text: string, max: number): string {
  const body = cleanText(text, max);
  if (body === "") return "";
  const ticks = "`".repeat(longestRun(body, "`") + 1);
  const pad = body.startsWith("`") || body.endsWith("`") ? " " : "";
  return `${ticks}${pad}${body}${pad}${ticks}`;
}

// A word that has in it what a Markdown reader would turn into a link on its own: an address with a scheme and two
// slashes, a www name, an e-mail.
const LINKED = /[\p{L}][\p{L}\p{N}+.-]*:\S|[\p{L}\p{M}\p{N}_-][.。．｡][\p{L}]|@/iu;

const ESCAPED: Readonly<Record<string, string>> = { "<": "&lt;", ">": "&gt;", "&": "&amp;" };

const escapeWord = (word: string): string =>
  word.replace(/[\\`*_[\]()#!|~<>&]/g, (c) => ESCAPED[c] ?? `\\${c}`);

/**
 * Text from a page inside a sentence of ours: one line, cut at `max`, with every character that Markdown reads written
 * as a plain character, and every word that would become a link put in a code span. It is for text that goes after a
 * label of ours, never at the start of a line.
 */
export function esc(text: string, max: number): string {
  return cleanText(text, max)
    .split(" ")
    .map((word) => (LINKED.test(word) ? codeSpan(word, word.length) : escapeWord(word)))
    .join(" ");
}

/** A block of lines in a fence that is longer than any run of backticks in it, so that nothing in it can close the block. */
export function fence(body: string, info = "text"): string {
  const ticks = "`".repeat(Math.max(3, longestRun(body, "`") + 1));
  return `${ticks}${info}\n${body}\n${ticks}`;
}
