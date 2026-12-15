const NUMBER = /^\d+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A Mongo id and a ULID have a digit in them in practice, and a word of the same length does not need to be read as one. */
const OBJECT_ID = /^(?=.*\d)[0-9a-f]{24}$/i;
const ULID = /^(?=.*\d)[0-9A-HJKMNP-TV-Z]{26}$/i;
/**
 * `en`, `it`, `pt-br`: the first segment of a site that is in more than one language is not a page of its own. This is
 * the shape that is taken for a language when no page says which languages the site has; the codes that the pages do
 * declare are read by `declaredLanguages`, with a wider form of their own.
 */
const LANGUAGE = /^[a-z]{2}(-[a-z]{2,4})?$/i;

const ID = ":id";
const SLUG = ":slug";

const isId = (segment: string): boolean =>
  NUMBER.test(segment) || UUID.test(segment) || OBJECT_ID.test(segment) || ULID.test(segment);

/**
 * Whether a first segment is a language. With the languages that the pages declare, it is one when it is a declared
 * code or the language of a declared code (`pt-br` and `pt` for `pt-BR`), in any case: `/ai` is a folder on a site that
 * says it is in `en` and `it`. With none declared, it is the shape of a language.
 */
function languageTest(declared: ReadonlySet<string> | undefined): (segment: string) => boolean {
  if (declared === undefined || declared.size === 0) return (segment) => LANGUAGE.test(segment);
  const known = new Set<string>();
  for (const code of declared) {
    const lower = code.toLowerCase();
    known.add(lower);
    known.add(lower.split("-")[0] ?? lower);
  }
  return (segment) => known.has(segment.toLowerCase());
}

/**
 * The root of the site for the pages: `/` itself, and `/en` when the first segment is a language. The pages that are
 * directly in it (`/about`, `/contact`, `/en/pricing`) are separate templates, however many there are.
 */
const isRootLike = (prefix: readonly string[], isLanguage: (segment: string) => boolean): boolean =>
  prefix.length === 0 || (prefix.length === 1 && isLanguage(prefix[0] ?? ""));

interface Parsed {
  readonly url: string;
  readonly segments: string[];
  readonly query: string;
}

function parse(url: string): Parsed | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const names = [...new Set(parsed.searchParams.keys())].sort();
  return {
    url,
    segments: parsed.pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => (isId(segment) ? ID : segment)),
    query: names.length === 0 ? "" : `?${names.join("&")}`,
  };
}

/**
 * The template of each address, written as a path: a number, a UUID or a database id is `:id` (`/products/12` is
 * `/products/:id`), and the children of a prefix that has more than one of them (and at least one word) are `:slug`
 * (`/blog/a` and `/blog/b` are `/blog/:slug`, with their subtrees merged). The pages that are directly in the root
 * stay apart, a single child stays as it is, and the names of the query parameters (not their values) are part of the
 * template. It is decided on all the addresses together and does not depend on their order. Pages that this puts in
 * one group but that differ are told apart later by their skeleton. `languages` are the codes that the pages declare
 * (`lang` and `hreflang`): what a first segment has to be to count as a language. Without them it is its shape.
 */
export function templatePatterns(
  urls: readonly string[],
  languages?: ReadonlySet<string>,
): Map<string, string> {
  const isLanguage = languageTest(languages);
  const pages = [...new Set(urls)].flatMap((url) => parse(url) ?? []);
  const written: string[][] = pages.map(() => []);

  // Level by level, so that a prefix that became :slug is the same prefix for all its children.
  const depth = Math.max(0, ...pages.map((page) => page.segments.length));
  for (let level = 0; level < depth; level += 1) {
    const groups = new Map<string, number[]>();
    pages.forEach((page, index) => {
      if (page.segments.length <= level) return;
      const key = (written[index] ?? []).join("/");
      groups.set(key, [...(groups.get(key) ?? []), index]);
    });
    for (const members of groups.values()) {
      const children = new Set(members.map((index) => pages[index]?.segments[level]));
      const prefix = written[members[0] ?? 0] ?? [];
      const collapse =
        !isRootLike(prefix, isLanguage) &&
        children.size >= 2 &&
        [...children].some((child) => child !== ID);
      for (const index of members) {
        written[index]?.push(collapse ? SLUG : (pages[index]?.segments[level] ?? ""));
      }
    }
  }

  return new Map(
    pages.map((page, index) => [page.url, `/${(written[index] ?? []).join("/")}${page.query}`]),
  );
}
