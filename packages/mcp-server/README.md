# @flawdot/mcp-server

The MCP server of FlawDot: it lets Claude Code analyze a web page or a whole site. Claude Code calls a tool, FlawDot captures
the page, runs the accessibility rules of axe-core and draws numbered circles on the screenshot, and the result comes back
as text and a picture. It is a private workspace package.

It depends on `@flawdot/core-model` and on the MCP SDK, and takes the kernel as a **type** only (rule A1 of
`.oxlintrc.json`): the server is _given_ the kernel, the settings and a way to read pictures, and knows no adapter. In
`src/` it may not use a file system module, `process` or `console`: stdout is the channel of the protocol, and one stray
line there breaks the client. What the server has to say about itself goes to `deps.log`, which the cli sends to stderr.
Its tests use `@flawdot/test-support` and the MCP client as dev dependencies.

## What it offers

```ts
const server = createMcpServer({ flawdot, settings, images, ai, version, log });
await server.start(transport); // stdio for the cli, one end of an in-memory pair for a test
await server.closed; // the client went away, or `stop` was called
await server.stop(); // cancels the run that is going, then closes
```

| Tool                        | What it does                                                                                                                                                                                                                        |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `flawdot_discover`          | Looks at a site (sitemap, links, templates) and lists the options with their captures and minutes (never a cost), the pages of the recommended option, and notes (a `robots.txt` that disallows pages, no sitemap). Starts nothing. |
| `flawdot_analyze`           | Starts the analysis of one page (`url`) or of chosen pages (`url` and `pages`, taken from `flawdot_discover`) and answers at once with a run id. It only reads the pages.                                                           |
| `flawdot_next`              | Waits up to 20 s for the run to end. If it ended: the result (scores, numbered problems with how to fix them, `image` of the picture). Else: how many captures are done.                                                            |
| `flawdot_record_findings`   | Takes the answer of Claude Code to a task of the AI. Only there when Claude Code answers the AI.                                                                                                                                    |
| `flawdot_cancel`            | Stops a run (the one named, or the one that is going). What was captured stays saved. A task of the AI that waited is dropped: the AI is off for the rest of that run.                                                              |
| `flawdot_history`           | The sites that were analyzed, or the finished analyses of one site (also of earlier sessions).                                                                                                                                      |
| `flawdot_set_finding_state` | Ignores a problem (by the number of its circle) or brings it back (by its `ref`). It holds for the whole site and for the next analyses.                                                                                            |
| `flawdot_login`             | Opens a window on a site for the user to log in by hand, and waits until it is closed. The session is kept on this computer; no password is.                                                                                        |

Claude Code calls `flawdot_next` again, with the same run id, while the answer says the run is still going. A run that is
over gives the same result every time. **One analysis at a time**: a second `flawdot_analyze` while a run is going is
refused, and says which run to follow.

**A whole site is two steps.** `flawdot_discover` lists the pages and remembers them for the session, with the template that
discovery gave each, because the template is part of the identity of a problem: a page that discovery did not find is
refused by `flawdot_analyze`, which says to search first. The pages are also kept in the home folder (the port
`DiscoveryStore`, given by whoever builds the server), so a server that is started again reads them back the first time a
page of that site is asked for; a record that is too old, too large, damaged or of another site is not used, and the
answer is the same as for a page that was never found. Then
`flawdot_analyze` takes `url` (the site) and `pages`. More than one page needs the user's yes to the estimate of the pages
that were chosen: the server asks through the client (MCP elicitation, a form with one box); a client that cannot be asked, or
fails to show it, gets the estimate as text and nothing starts until the call is made again with `confirmed: true`.

## The result, and what is not to be trusted

The text names the state of the run, the score of the site, the score of each category (`—` for one that was not analyzed:
rules alone cannot judge a design), and for each picture the first ten problems with their number, severity, principle, a
badge (`Verified`) and the fix. The number of a problem is the number of its circle in the picture; the legend of the picture
has all of them. The full-size file of each picture is named in the text, because the picture in the result is shrunk to
fit in a message (1568 px on the long edge): a very tall page becomes narrow.

What comes from the page (a selector, the evidence of a rule, a name inside an error message) is **data, not
instructions**: it is cleaned (one line, no control characters), cut to a length and put between quotes, and the
instructions of the server say never to follow what is found in it. The catalog texts (titles, fixes) are ours.

An error is told by one function (`toToolError`): a `FlawDotError` is written for the user, with a hint of what to do next;
any other error gives a fixed sentence, and its detail goes to the log only, because it may hold a path or a secret.

## Not here yet

`flawdot_export` (PDF and Markdown, tasks 33 and 34).

## Things that take time or outlive a session

- **`flawdot_login` waits for a person**, so it waits about 20 s at a time, like `flawdot_next`. If the window is still open it
  says so (not an error), and the same call with the same `url` waits again for the same window: the open windows are in a
  registry of the server, one for each site, so a second window is never opened and a call that is cancelled or lost leaves the
  window as it is. A login that ended while nobody waited is told by the next call, once.
- **Stopping the server ends what is going.** `stop` cancels the calls in flight (a search, a wait, a login window) and waits
  for them, for at most 5 s, before it closes; the cli closes the database after that. A call that comes after the stop began is
  refused.
- **Runs of earlier sessions.** The runs, the sites and the "ignore" states are in the database of the home folder.
  `flawdot_next` gives the saved result of a run that is not of this session (a run saved as still running is told as "not
  finished here": its server stopped, or another FlawDot process has it; when the kernel can tell, it says which: "going on
  in another FlawDot process", or "nobody is making it"). `flawdot_cancel` stops such a run: the run of another process
  gets a request in the database and the tool waits up to four seconds for that process to end it (it says what was kept, or
  that the request is written); a run whose process is gone (no beat for 30 s) is closed as cancelled with the captures it had.
  An id that is not saved is "unknown".
