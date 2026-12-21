// A reader of markup for the few things discovery needs (links, and the structural tags that the check of the
// templates turns into a skeleton). The text of a page comes from the site, so it is read as hostile: one pass, no recursion, no regular
// expression that can backtrack, nothing that defines or expands an entity, and a budget of work that ends a scan of
// input made to be slow with a partial result and no error.

export interface TagToken {
  /** In lower case. */
  readonly name: string;
  readonly closing: boolean;
  /** Written as `<name/>`: it has no content and nothing to close. */
  readonly selfClosing: boolean;
  /** The index after the `>` of the tag in the text that was scanned. */
  readonly end: number;
  /** The value of an attribute, with its entities decoded. A bare attribute (`download`) is "". The first one wins. */
  attr(name: string): string | undefined;
  /** The names of the attributes, in lower case, at most 64: what `xmlns:*` declarations are found by. */
  attributeNames(): string[];
}

/** A tag longer than this is text: a page that has one is broken or made to be slow. */
export const MAX_TAG_LENGTH = 16 * 1024;
const MAX_ATTRIBUTES = 64;
/** Characters looked at per character of the page, for the whole scan. A normal page uses about one. */
const FUEL_PER_CHAR = 3;
/** The elements whose content is not markup: what is inside is skipped to their closing tag. */
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

const ENTITY = /&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|quot|apos|lt|gt);/gi;
const NAMED: Readonly<Record<string, string>> = {
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">",
};

/**
 * Decodes the five named entities and the numeric references, once. Any other name stays as it is: no entity is ever
 * defined, so a DOCTYPE cannot make one grow (the "billion laughs" of XML).
 */
export function decodeEntities(text: string): string {
  return text.replace(ENTITY, (whole: string, body: string) => {
    const lower = body.toLowerCase();
    const named = NAMED[lower];
    if (named !== undefined) return named;
    const code = lower.startsWith("#x")
      ? parseInt(lower.slice(2), 16)
      : parseInt(lower.slice(1), 10);
    const surrogate = code >= 0xd800 && code <= 0xdfff;
    return code < 1 || code > 0x10ffff || surrogate ? whole : String.fromCodePoint(code);
  });
}

const isSpace = (code: number): boolean =>
  code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
const isLetter = (code: number): boolean =>
  (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
const isNameChar = (code: number): boolean =>
  isLetter(code) || (code >= 48 && code <= 57) || code === 58 || code === 45; // : and -
/** XML names may also hold `.` and `_`, and start with `_`. */
const isXmlNameChar = (code: number): boolean => isNameChar(code) || code === 46 || code === 95;
const isXmlNameStart = (code: number): boolean => isLetter(code) || code === 95;

/** The index of `code` in `html` from `from` to `limit` (not included), or -1. */
function findCode(html: string, code: number, from: number, limit: number): number {
  for (let index = from; index < limit; index += 1) {
    if (html.charCodeAt(index) === code) return index;
  }
  return -1;
}

interface ParsedTag {
  readonly attributes: ReadonlyMap<string, string>;
  /** The index after the `>`. */
  readonly end: number;
}

/** Reads the attributes of a tag up to its `>`. Null when there is no `>` before `limit`, or a quote is not closed. */
function readAttributes(html: string, from: number, limit: number): ParsedTag | null {
  const attributes = new Map<string, string>();
  let position = from;
  while (position < limit) {
    const code = html.charCodeAt(position);
    if (code === 62) return { attributes, end: position + 1 }; // >
    if (isSpace(code) || code === 47) {
      position += 1;
      continue;
    }
    const nameStart = position;
    position += 1; // a name is at least one character, so the loop always moves
    while (position < limit) {
      const next = html.charCodeAt(position);
      if (isSpace(next) || next === 61 || next === 62 || next === 47) break;
      position += 1;
    }
    const name = html.slice(nameStart, position).toLowerCase();
    while (position < limit && isSpace(html.charCodeAt(position))) position += 1;
    let value = "";
    if (html.charCodeAt(position) === 61) {
      position += 1; // =
      while (position < limit && isSpace(html.charCodeAt(position))) position += 1;
      const quote = html.charCodeAt(position);
      if (quote === 34 || quote === 39) {
        const close = findCode(html, quote, position + 1, limit);
        if (close === -1) return null;
        value = html.slice(position + 1, close);
        position = close + 1;
      } else {
        const valueStart = position;
        while (position < limit) {
          const next = html.charCodeAt(position);
          if (isSpace(next) || next === 62) break;
          position += 1;
        }
        value = html.slice(valueStart, position);
      }
    }
    if (attributes.size < MAX_ATTRIBUTES && !attributes.has(name)) attributes.set(name, value);
  }
  return null;
}

/** The index of the `</name` that ends a raw-text element, in any case, or -1. */
function indexOfClosing(html: string, name: string, from: number): number {
  let candidate = html.indexOf("</", from);
  while (candidate !== -1) {
    if (html.slice(candidate + 2, candidate + 2 + name.length).toLowerCase() === name)
      return candidate;
    candidate = html.indexOf("</", candidate + 2);
  }
  return -1;
}

class Tag implements TagToken {
  constructor(
    readonly name: string,
    readonly closing: boolean,
    readonly selfClosing: boolean,
    readonly end: number,
    private readonly attributes: ReadonlyMap<string, string>,
  ) {}

  attr(key: string): string | undefined {
    const value = this.attributes.get(key.toLowerCase());
    return value === undefined ? undefined : decodeEntities(value);
  }

  attributeNames(): string[] {
    return [...this.attributes.keys()];
  }
}

/**
 * The tags of a page in order, lazily. Comments, the doctype and processing instructions are skipped, and so is the
 * content of `script`, `style`, `textarea` and `title`. Something that is not a complete tag is text. When the page
 * is made to be slow, or a comment or a script is never closed, the scan ends there: what came before is kept. With
 * `xml`, a name may hold `.` and `_` (`<a.b:loc>`), and no element has content that is skipped.
 */
export function* scanTags(html: string, options: { xml?: boolean } = {}): Generator<TagToken> {
  const xml = options.xml === true;
  const nameStarts = xml ? isXmlNameStart : isLetter;
  const nameGoesOn = xml ? isXmlNameChar : isNameChar;
  let fuel = FUEL_PER_CHAR * html.length + 1000;
  let index = 0;
  while (fuel > 0) {
    const open = html.indexOf("<", index);
    if (open === -1) return;
    fuel -= open - index + 1;
    index = open + 1;
    const first = html.charCodeAt(index);

    if (first === 33 || first === 63) {
      // <! or <?
      const comment = html.startsWith("!--", index);
      const end = comment ? html.indexOf("-->", index + 3) : html.indexOf(">", index);
      if (end === -1) return;
      fuel -= end - index;
      index = end + (comment ? 3 : 1);
      continue;
    }

    const closing = first === 47;
    const nameStart = closing ? index + 1 : index;
    if (!nameStarts(html.charCodeAt(nameStart))) continue;
    let nameEnd = nameStart + 1;
    while (nameGoesOn(html.charCodeAt(nameEnd))) nameEnd += 1;
    const name = html.slice(nameStart, nameEnd).toLowerCase();

    const limit = Math.min(html.length, index + MAX_TAG_LENGTH);
    const parsed = readAttributes(html, nameEnd, limit);
    fuel -= (parsed === null ? limit : parsed.end) - index;
    if (parsed === null) continue; // not a tag: its < was text, and the scan goes on after it
    const { attributes } = parsed;
    index = parsed.end;

    const selfClosing = !closing && html.charCodeAt(parsed.end - 2) === 47; // `/>`
    yield new Tag(name, closing, selfClosing, parsed.end, attributes);

    if (!xml && !closing && RAW_TEXT.has(name)) {
      const end = indexOfClosing(html, name, index);
      if (end === -1) return;
      fuel -= end - index;
      index = end;
    }
  }
}
