# @flawdot/capture

The capture half of FlawDot's `url` input. It opens a page in Chromium, measures it and photographs it, and returns a
`Capture` of [`@flawdot/core-model`](../core-model/README.md): a full-page screenshot, a second screenshot with the
numbered marks drawn on it, and the elements of the page with a number each (the "set-of-marks"), their box, tag, role,
accessible name and a CSS selector that finds exactly that element. It is a private workspace package.

It depends on `@flawdot/core-model` and `playwright-core`, and on nothing else of FlawDot. The kernel reaches it only
through the `InputPlugin` interface, so no other package imports Playwright.

## How a capture goes

1. A browser context is opened for the capture (the browser itself belongs to the `BrowserProvider` the caller passes
   in). The three viewports are 1440×900 (desktop), 768×1024 (tablet) and 390×844 (mobile); only the mobile one is
   a phone (`isMobile`, touch), so a page without a `<meta viewport>` is laid out at 980 px there, as on a real phone.
2. The page is loaded, with a time limit. **Where the navigation ends is checked** (see below).
3. The page is stabilized: animations stop, fonts are awaited, consent banners are hidden (never clicked), and the page
   is scrolled back to the top. The arrival is checked again, for single-page apps that move after loading, and so is
   a login that shows up over the page. If a script of the page replaces it by another document in the meantime (a
   `location.replace`, a redirect to the page of the visitor's language), the new document is checked and settled like
   the first one, at most 3 more times.
4. A script that runs inside the page reports which elements are there and where. **It only reports facts.**
5. Everything that is a decision happens in Node, in `src/set-of-marks.ts`: which elements are kept when there are
   too many, in what order they are numbered (top to bottom, left to right) and what number each gets.
6. The page is photographed (plain and marked, in tiles when it is very tall), the address and a login over the page are
   looked at one last time, and the result is checked against the `Capture` schema. If the page was redirected, or
   moved by itself, `Capture.finalUrl` says where it ended.

A capture never fills a form, clicks, or goes to another page by itself: it follows only where the page sends it. It
always closes its browser context, and it stops when the caller aborts. Every wait on the page has a limit (30 s), and
the whole capture has one too, 90 s up to its pictures (`CAPTURE_TIMEOUT_MS`); the analyzers that run on the open page
afterwards have their own. The page is treated as hostile: what its script returns is validated and bounded in `src/raw.ts`, and
an error message names only the origin of the page, never its path or query string.

## The live page

While `onLive` runs the page is still open, and the analyzers (axe) get it through `LivePage`. `boxOf` gives the box of
an element, in CSS pixels of the whole page: a string is a selector of the page; a path (`["iframe", "#field"]`, or
`[["#host", "#button"]]` for a shadow root) is the way to an element that a selector of the page cannot reach, and is
walked one step at a time, adding the position of each iframe. A string with a separator (`#host >>> #button`, the
selector that capture writes for an element in a shadow root, see below) is read as the path that it stands for. It
gives `null` when nothing is there (no match, a selector that is not valid, a closed shadow root, a step that is not an
iframe). The elements that capture numbers include the `<iframe>` of a page, as it does an image, and also what is
inside it: see below.

## Shadow roots

The elements in the **open shadow roots** of a page are numbered like the others, down to 5 shadow roots one in the
other, and count in the same cap on the number of elements (`Capture.truncation`). Their selector is the one of the
host, the separator `>>>` and the one inside the shadow root: `#card >>> button.go`, `#card >>> #inner >>> a`. An
inner selector is unique in its own root (the same `#ok` can be in two shadow roots and in the page), and the top of a
shadow root is told from its siblings by position (`button:nth-of-type(2)`). A host with no selector of its own is not
entered. The order is the one of the document: a host, what is in its shadow root, then what comes after it. An image
or a text in a shadow root whose host is in a link or a button is a part of that control and gets no circle, as in the
page; the accessible name of an element is looked up in its own root. The text of the separators and the way to read it
are in `element-path.ts` of core-model; `in-page/collect.ts` cannot import it, so it repeats the separator, and the test of
the shadow page builds the selectors it expects with the constant of core-model, so the two have to agree. A closed shadow root is not reached (axe does not reach it either). The scan stops at 50 000
elements and says so in `truncation.elements.scanStopped`.

## Iframes

What is inside the iframes of a page is numbered too. Each iframe is a document of its own, read by the same script as
the page, from outside, by Playwright (`frame.evaluate`): a script in the page cannot enter an iframe of another site
(`contentDocument` is `null`), and Playwright can, also for one that lives in another process, for a `sandbox` iframe
and for an `srcdoc` one. The selector of an element in an iframe is the one of the `<iframe>` in the document that holds
it, `|>`, and the one inside: `#frame |> #inner`, `#frame |> #deeper |> #deepest`, `#h >>> #f |> #x` (an iframe in a
shadow root). The box is moved to where the document of the iframe is drawn (inside its border and its padding), so it
is in CSS pixels of the whole page and is the box that `boxOf` measures for the same path. An element that the iframe
does not show (the iframe is scrolled, or the element is below its height) is left out, and what is kept keeps its whole
box.

An iframe is opened when it is visible, at least 2 px in each direction, and has a selector of its own. One that a
transform or a zoom draws at another size is read with its scale (the width and height of the drawing over the ones of
the layout, taken together with the ones of the iframes around it), so its boxes are in the pixels of the page; one that
is rotated or skewed is counted and not read, because its content cannot be put in the page by a scale and a shift. One that is in a link or a button is opened too
(it has no circle of its own, its content has). Limits: 20 iframes read in a page, 3 levels, 5 s for one iframe and 20 s
for all of them; an iframe that is gone, closed, replaced, does not answer or answers with something that is not a
result is skipped, and never fails the capture (only a cancellation does). The elements of all the iframes share the
budget of the page (5000 records, 50 000 elements looked at, the cap of 300 numbers), and `truncation.frames` says how
many iframes were seen (`found`) and how many were read (`read`) when some were not; `found` is a lower bound when
some were not read, because the iframes inside an iframe that was not read cannot be counted without reading it, and
the notice is there whenever `read < found`. An iframe is got ready as the page is (`stabilizeFrame`): its animations are
stopped, the banners of consent are hidden (the style of known tools, and the rule of a fixed box that asks for
cookies), what loads on scroll is loaded (for 1.5 s at most) and it is scrolled back to the top, all inside the 5 s
of the iframe. If an iframe was attached, replaced or removed while the iframes were read (an advertisement that
rotates, a widget that loads late), they are read again, three readings at most, and the last one is kept: one that
never stays still cannot be read better. If one is attached, replaced or removed while the pictures are taken, the elements and the pictures are of two states
of it, and the reading and the pictures are done again (three times at most, the last is kept).

## Pages for discovery

`createRenderedLinks({ browser })` is the `RenderedLinks` port of core-model: it reads one page the way a visitor sees it, for
a search that cannot find the links of a single-page app in its text. It uses the same shared browser as the captures (the
provider belongs to whoever made it, who closes it), one context for each page that is closed before the call returns and when
it is aborted, and the same settling as a capture (no click, no form, no banner answered). It gives the `href` of every `<a>`
The menus that say they open are opened first (`open-menus.ts`): the closed `<details>` are opened and the mouse is passed over each control with `aria-expanded="false"` and `aria-haspopup` (at most 20, 3 s in all), reading the links again each time, because a menu closes when the mouse leaves. It never clicks, never touches a field or a submit button, and a page that answers by sending a form or a request to another site is stopped by the guard of the origin.
and `<area>` as the browser resolves them (the `<base>` counts, and so does an address that a script moved the page to), the
light DOM first and then the open shadow roots, not filtered (but a place in the page, `#top`; the path of a router with a
hash, `#/page` or `#!/page`, is a link), and the `<a>` of an `<svg>` (its `href`, or else its `xlink:href`, resolved against
the base of the element); where the page ended; and the page as HTML if it is not larger than 1 000 000
characters. Discovery judges the links and where the page ended.

It never leaves the origin of the address. A context route (`same-origin-route.ts`) asks for every page, in the main frame or in an
iframe, without following redirects, and shows the browser exactly what it was told: a page that is not on the origin is stopped
before a request is sent to the other site, and a redirect is never shown to the browser (Chromium would follow the chain by itself,
where no handler sees the next hop). The navigation is aborted and the reader asks for the place it went to, one hop at a time (at
most 5), so every request is looked at once and is the one that is made. A redirect of a frame is aborted and not followed.
Only GET navigations are made: a page that submits a form by itself is not sent anywhere. A navigation that a script of the
page starts towards another origin (or with another method) is ignored, and the page is read where it is; one that the reader
asked for is an error. A page that replaces itself by another while it is read (a redirect to the page of the visitor's
language, for one) is read again from the new document, at most 3 times; the answer of that document is checked like the
first one (a login, an error status).
What a page fetches as a part of itself (scripts, images, fonts, calls of the page, a form it posts) is not a page and goes
through, as in a capture: it is what lets a single-page app work. A read has 10 seconds in all (`RENDERED_PAGE_TIMEOUT_MS`):
TIMEOUT when they run out, CANCELLED when the caller aborts, LOGIN_REQUIRED for a 401, a 403 or a login (also one that shows up
over the page once it has settled, as for a capture), INVALID_INPUT for an error
status or a file that is not a page, UNREACHABLE when the navigation was stopped.

## Errors

Every failure is a `FlawDotError` with a code and a `retryable` flag.

| What happened                                                                                                 | Code                         |
| ------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 401 or 403; a redirect to another path that is a login path, or that shows exactly one visible password field | `LOGIN_REQUIRED`             |
| A window over the page (a modal) with exactly one visible password field, the address unchanged               | `LOGIN_REQUIRED`             |
| The page keeps replacing itself by another (more than 3 times)                                                | `INVALID_INPUT`              |
| A script of the page sent the browser to a place that is not a web page (`about:blank`)                       | `UNREACHABLE`                |
| The address answers with a PDF, JSON, a download or other data, not a web page                                | `INVALID_INPUT`              |
| Certificate or SSL problem (not worth another try)                                                            | `UNREACHABLE`, not retryable |
| Server down, DNS, connection refused                                                                          | `UNREACHABLE`, retryable     |
| The page never finishes loading; the whole capture takes more than 90 s                                       | `TIMEOUT`                    |
| The caller aborted                                                                                            | `CANCELLED`                  |

A 404 or a 5xx is captured as the page it is. A login page that was asked for directly is captured too: it may be the
page to analyze. A path that only adds a language (`/` → `/en/`) is not a redirect to another page, when the language
exists (by the language data of Node: `ai` and `go` are not languages) and the page declares it, in its `lang` or in a
`hreflang`. With no such data a two-letter segment is a page: `/` → `/ai` is another page. A prefix that is the same in
both addresses is never a difference. A landing page with
a login inline is not a login: a password field in a form counts only if the page has little else to say (less than
about a hundred words outside that form, the header, the navigation, the footer and the side bars). A window counts as
a login over the page only if the page shows something outside it: a fixed layer that holds the whole page (the frame
of an app) is the page.

The pictures are asked of Chromium directly (`Page.captureScreenshot`, in `src/shoot.ts`), which takes the page as it
is: the screenshot of Playwright first waits for the fonts of the page, so a font that never arrives would make it fail.
The settling waits for the fonts for 2 s at most; a font that is still missing then is drawn with the font that stands
in for it. If that way to the browser is not there, or fails, the screenshot of Playwright is used.

## Login by hand

`createLoginSession` opens a window on a site and the user logs in as usual; when the window is closed, what the
browser kept for that site (cookies, local storage, session storage and IndexedDB, no password) is saved through the artifact store, private to the
user. A cancel saves nothing; after 10 minutes what there is is saved. The saved login is used by every later capture of
the site and by the reader of links of discovery, and only for its own site (`www.` and the bare name count as one). If
the site still asks for a login the message says that the saved one no longer works; it is not deleted. The session
storage lives only in the tab, so the login window has every page tell it (every quarter of a second, and when a page is
hidden) and a capture puts it back with a script that runs before the page, in the page and in its frames of the same
origin, and only for the items that the page does not have yet (a page that was loaded again keeps what it wrote). IndexedDB
is read and restored by Playwright; if it makes the file go over 4 MB it is left out and the rest of the login is saved. A
cookie of a public suffix (`.co.uk`, `.github.io`) is never given to a site. Limits: two ports of `localhost` share their
cookies, because a cookie has no port; the rest of the state is read every 3 seconds and when a page moves or closes, and the
session storage a quarter of a second after it changes, so a window closed in that quarter of a second, or a browser that
crashes, loses what the site set in the last moment.

## Boxes

Boxes are in CSS pixels, measured from the top-left of the **whole page**, not of the window. The screenshot is
`width × deviceScaleFactor` wide, so a box is multiplied by the pixel ratio to find its place in the picture. A test
reads the real pixels of a screenshot at 1× and 2× to check that each element is where its box says, including a
fixed bar at the bottom of the page.

## Working on it

The tests drive a real Chromium. Install it once, from the repository root:

```bash
pnpm browsers
```

Then `pnpm check:task` runs them with everything else (about 40 to 50 seconds), and
`pnpm --filter @flawdot/capture test:browser` runs only the ones that use the browser.

The fixture pages are in `test/fixtures/site/` and are served on `127.0.0.1`. Every box in them is written in pixels,
so what the tests expect does not depend on fonts or on the system.

`pnpm bench` times the capture of a landing page at each viewport (benchmark B3) and `scripts/bench-gate.mjs` compares
the mean with `scripts/bench-limits.json`: a warning above 5 s, a failure above 10 s.

The code that runs inside the page is in `src/in-page/`. Playwright sends its source text to the browser, so it cannot
use anything from outside its own body, and Node's coverage cannot see it: the tests of the browser exercise it, and
`docs/CONSTRAINTS.md` records this as an approved exception.
