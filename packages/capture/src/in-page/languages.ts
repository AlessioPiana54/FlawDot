/// <reference lib="dom" />

// This function runs INSIDE the page: Playwright sends its source text to the browser. It must not use an import or a
// name from outside its own body. It reports a fact (how many of the codes the page declares); what that means is
// decided in Node, in `navigation.ts`.

/**
 * How many of `codes` (lower case, separated by a space) the page declares as its language: in the `lang` of its root
 * element, or in the `hreflang` of a `<link rel="alternate">`. A code counts when it is the declared one, or the
 * primary part of it (`en` for `en-US`), or when the declared one is its primary part (`en` for `en-gb`).
 */
export function countDeclaredLanguages(codes: string): number {
  // A page can replace methods of `document` by naming an element after them, so they come from the prototypes.
  const root = Object.getOwnPropertyDescriptor(Document.prototype, "documentElement")?.get?.call(
    document,
  ) as Element | null | undefined;
  const declared: string[] = [];
  const lang =
    root === null || root === undefined ? null : Element.prototype.getAttribute.call(root, "lang");
  if (lang !== null) declared.push(lang);
  const links = Document.prototype.querySelectorAll.call(
    document,
    'link[rel~="alternate" i][hreflang]',
  );
  for (const link of Array.from(links)) {
    const hreflang = Element.prototype.getAttribute.call(link, "hreflang");
    if (hreflang !== null) declared.push(hreflang);
  }
  const primary = (code: string): string => code.split("-")[0] ?? code;
  const known = declared.map((code) => code.trim().toLowerCase()).filter((code) => code !== "");
  return codes
    .split(" ")
    .filter((code) => code !== "")
    .filter((code) =>
      known.some((each) => each === code || primary(each) === code || primary(code) === each),
    ).length;
}
