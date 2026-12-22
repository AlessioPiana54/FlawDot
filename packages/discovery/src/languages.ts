import { scanTags } from "./markup.js";

/** How many different languages one search keeps: a site has a handful, and a page made to be slow has thousands. */
export const MAX_LANGUAGES = 100;

/** A language tag as the pages write it: `en`, `pt-br`, `zh-hant-tw`. Anything else is not a language. */
const CODE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/;
const MAX_CODE_LENGTH = 35;

/** A language code as the pages write it, in lower case with a hyphen; null for anything that is not one (also "" and `x-default`). */
export function languageCode(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const code = raw.trim().toLowerCase().replaceAll("_", "-");
  return code.length > MAX_CODE_LENGTH || !CODE.test(code) ? null : code;
}

/**
 * The ways a site may write a language in its addresses, in lower case: the code whole, the code cut after each of its
 * subtags, and the primary language with each of its other subtags. `zh-Hant-TW` is `zh-hant-tw`, `zh`, `zh-hant` and
 * `zh-tw`; `pt-BR` is `pt-br` and `pt`.
 */
export function languageForms(code: string): string[] {
  const parts = code.toLowerCase().split("-");
  const [primary = ""] = parts;
  const forms = new Set<string>();
  for (let end = 1; end <= parts.length; end += 1) forms.add(parts.slice(0, end).join("-"));
  for (const part of parts.slice(1)) forms.add(`${primary}-${part}`);
  return [...forms];
}

function add(into: Set<string>, raw: string | undefined): void {
  if (into.size >= MAX_LANGUAGES) return;
  const code = languageCode(raw);
  if (code !== null) into.add(code);
}

/**
 * Adds to `into` the languages that a page or a sitemap says it is in or has: the `lang` of the first `<html>`, and the
 * `hreflang` of every `<link rel="alternate">` (also the `<xhtml:link>` of a sitemap). Codes are in lower case with a
 * hyphen, and `x-default`, empty values and anything that is not a language code are left out. A page says it in its
 * head, so the scan stops at the `<body>`. Read with {@link scanTags}, so it is as lean on hostile input as the links are.
 */
export function declaredLanguages(markup: string, into: Set<string>): void {
  let htmlSeen = false;
  for (const tag of scanTags(markup)) {
    if (tag.closing) continue;
    if (tag.name === "body") return;
    if (tag.name === "html" && !htmlSeen) {
      htmlSeen = true;
      add(into, tag.attr("lang"));
      continue;
    }
    if (tag.name.slice(tag.name.lastIndexOf(":") + 1) !== "link") continue;
    const rel = tag.attr("rel");
    if (rel === undefined || !rel.toLowerCase().split(/\s+/).includes("alternate")) continue;
    add(into, tag.attr("hreflang"));
  }
}
