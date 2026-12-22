# @flawdot/storage

Where FlawDot keeps what it has to remember: projects, runs, findings, the "ignore" states, the settings, the API key and the
files of a run. It implements the ports of `@flawdot/core-model` (`ProjectRepository`, `RunRepository`, `FindingRepository`,
`SettingsRepository`, `SecretStore`, `ArtifactStore`). It is a private workspace package, and it depends on core-model and
nothing else of FlawDot.

**Today it has**: the repositories and the secret store in memory, the artifact store on a folder, and the repositories on
**SQLite** (`node:sqlite`, one file `<home>/flawdot.db`). The API key goes in the **system keyring**, or in a private file when there is none. Every adapter must
pass the same contract suites, so what is written here is what they all have to do.

## What is in it

| Export                                                 | What it is                                                                                                                                        |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createInMemoryStorage({ clock })`                     | `projects`, `runs`, `findings` and `settings`, all in the memory of the process. Each call is a store of its own.                                 |
| `createSqliteStorage({ home, clock, busyTimeoutMs? })` | The same four repositories on `<home>/flawdot.db`, plus `close()`. Opens and migrates at once; see "SQLite".                                      |
| `createInMemorySecretStore()`                          | The API key in a variable of a closure: nothing a log, a dump or `JSON.stringify` could print.                                                    |
| `createSecretStore({ home })`                          | `{ store, backend }`: the API key in the keyring of the system, or in `<home>/secret` when none answers. `backend` says which. See "The API key". |
| `createDirectoryArtifactStore(root, { keys })`         | The paths of the files of a run, and the saved logins of the sites, sealed with `keys` (it makes the folders). See "The saved logins".            |
| `createKeyVault({ home })`                             | The 32-byte key that seals the saved logins: in the keyring of the system, or in `<home>/session-key`. Lazy. See "The saved logins".              |
| `createMemoryKeyVault()`                               | The same key in a variable, for tests.                                                                                                            |
| `projectFromOrigin(origin)`                            | The canonical origin and the id of a project, shared with the SQLite adapter.                                                                     |

## The rules that every adapter follows

- **A failure is a rejected promise**, never an exception thrown before the promise exists, and it is a `FlawDotError` with
  the code `INVALID_INPUT` (a missing run is `Run not found`; there is no `NOT_FOUND` code).
- **Data that comes in is checked with the schemas of core-model**, and what goes out is a copy: nobody who holds a result
  can change the store.
- **A project is a site.** Its id is the host name, with `~<port>` when the port is not the default one of the scheme
  (`localhost~3000`, `example.com~8443`), so `http` and `https` of one host are one project. A host name never holds `~`,
  so a host called `localhost-3000` is another project, and a host may hold `_` (`my_app~3000`, as Docker Compose names
  services). Versions before December 2026 wrote the port after `-`: version 2 of the database moves those projects (with
  their runs and ignored problems) to the new id, read from the origin that the project keeps, so a host whose name ends
  with `-<digits>` and has no port keeps its id; the folder of a saved login (`project-localhost-3000`) was shared by port 3000 of
  localhost and a host called `localhost-3000`, so the login in it goes to the one it names, read from its origins (host and
  port) and the domains of its cookies, never guessed: a login of the port is sealed again for `localhost~3000` and moved
  (or dropped, if the port has a newer login of its own), the first time either project saves, reads or clears its login; a
  login of the host stays. A login that names neither (nothing in it) or both is not moved, and the host is never given a
  login of the port: it is asked to log in again. A run is saved again only to
  change its status: it never moves to another project.
- **The order is the order of the ids** (ULIDs, which sort by creation time): runs newest first, findings by id, projects by
  the time they were created and then by id.
- **"Ignore" belongs to a project and a fingerprint.** Opening a fingerprint again removes its entry, so `states()` lists only
  the ignored ones.
- **Settings are replaced field by field**, never merged inside a field, and a patch that would make them invalid changes
  nothing.
- **The key never leaves the store**: it is not in an error, in `JSON.stringify` or in `util.inspect`. It is kept exactly as it
  was given, up to 1024 characters.

## SQLite

- **One file, many connections.** The web app and the MCP server open the same `flawdot.db`, each with its own connection
  (`createSqliteStorage`). The file is in WAL mode, every write is `BEGIN IMMEDIATE … COMMIT`, and a write waits up to
  `busyTimeoutMs` (5000) for another connection. A lock held longer is `INTERNAL`, `retryable: true`. Opening a new file is tried again a few times on "busy": two processes
  that start together can get it from the switch to WAL, which does not wait. The file is made `0600` where the system has
  modes.
- **The model is stored whole** in `data_json` (a `Run`, a `Finding`, the settings) and checked again with its schema on every
  read. The other columns only filter and sort. Stored data that is not valid is `INTERNAL`, and the message never repeats it.
- **Migrations** are an ordered list in `src/sqlite/migrations.ts`, applied in one transaction at open, with the version kept in
  `PRAGMA user_version`. A released migration is never edited. A file made by a newer FlawDot is refused and left alone.
- **A run says that it is alive, and can be asked to stop** (version 3 of the file). `runs.heartbeat_at` is written apart from the
  run, every few seconds, so a beat does not rewrite it; it exists only while the run is going (a save as over takes it
  away). `cancel_requests` has a row for a stop that was asked and not yet seen, and no other row: it goes when the run ends.
  `saveIfRunning` ends a run only if it is still going, so two processes that close the same run do not undo each other.
- **The files are private to the user.** POSIX: mode 0600 at creation, and SQLite gives `-wal` and `-shm` the same. Windows:
  a file takes the access list of its folder and SQLite makes the two side files itself (and removes them at the last close), so at
  every open the three files are made empty, restricted with `icacls` (by SID, the user alone) and only then opened by SQLite. If
  that fails the database is not opened. On a volume with no access lists (FAT, exFAT) it fails; use another folder.
- **Errors never carry a path, SQL or a value.** The driver's error stays in `cause`, which `toShape` drops.
- **`node:sqlite` is loaded by one file, `src/sqlite/db.ts`.** The lint rule bans it in every other package, and
  `test/sqlite.boundary.test.ts` checks that no SQL leaves this folder.
- A repository used after `close()` rejects with `INTERNAL` "The database is closed".

## The API key

`createSecretStore({ home })` picks the place once, at start, and says it in `backend` (`"keyring"` or `"file"`), so that the
Settings page can tell the user where their key is.

- **Keyring.** `@napi-rs/keyring` (Credential Manager, Keychain, Secret Service), loaded with a dynamic import: a system with no
  binary for it falls back to the file. The first read has a timeout (3 s), and so has every later call (15 s), because a
  keyring can hang with no session bus or ask to unlock the keychain, and a request must not hang with it. On Linux the entry is pinned to the Secret Service: the default would fall back, with no word, to a
  keyring in kernel memory that does not survive a reboot. If the keyring fails after the start, the error is reported: the key
  is never written to the file behind the user's back.
- **File.** `<home>/secret`, JSON (`{ "v": 1, "key": … }`) so that the key comes back exactly as given. It is written through a
  temporary file that is made private _while it is still empty_, then renamed over the target. POSIX: mode 0600 (a folder that
  is created, 0700; a file that others can read is made 0600 again when read). Windows: `icacls` of the system folder, by SID,
  with the inheritance removed; if that fails, nothing is written. Only the file and its own `.writing` folder are restricted, never an existing data folder.
- **A key left in the file** by an earlier run is newer than the one in the keyring (the file is only written while the keyring
  cannot be used), so it wins: it is moved into the keyring when that works (written, read back, and only then the file is
  removed), and until then it is read first. Setting a key removes the file _first_ and then writes the keyring (if the file cannot be removed it stops with an error and
  changes nothing, so an old file can never replace a newer key at the next start); clearing removes both
  places. Temporary files that a crash left (older than a minute) are removed at the next write.
- **Two processes** (the web app and Claude Code) that start, set or clear the key at the same time take turns: the move, a set
  and a clear each run under the lock file `<home>/secret.lock` (the one of the saved logins, see below), and the move reads the
  file again once it holds the lock. So a move never writes an old key over one that another process has just set, and never
  removes a file that another process has just written. A lock that stays with another process for 5 s is `INTERNAL` "The API
  key is being changed by another process" for a set or a clear, and leaves the move for the next start (the file still wins).
  Reads take no lock. `e2e/secrets.race.e2e.ts` starts three real processes (`pnpm --filter @flawdot/storage test:e2e`, in CI).
- **A rename that Windows refuses for a moment** (`EPERM`, `EACCES`, `EBUSY`: an antivirus or the indexer that holds the file
  that was just written) is tried three more times, 0.3 s in all, before the write fails. This holds for every private file:
  the API key, the login key and the saved logins.
- **Errors say one of a few fixed sentences**, never the key, a path or what the system said, and carry no `cause`.

## The files

```
<root>/runs/<runId>/<name>.png                 screenshot
<root>/runs/<runId>/<name>.marked.png          with the numbers of the set-of-marks (input of the AI)
<root>/runs/<runId>/<name>.annotated.png       with the circles
<root>/runs/<runId>/<name>.tile.png            a tile of a long page ("<name>__t3")
<root>/runs/<runId>/exports/<name>             an export; its name carries the extension ("report.pdf")
<root>/sessions/project-<projectId>/storage-state.json   the saved login of a site, sealed (folder 0700 where the system has modes)
```

`pathFor` makes the folder, so whoever writes the file does not have to. `sessionPath` also makes the folder of the session
private to the user before it hands the path out (POSIX: mode 0700; Windows: `icacls`, so the cookie file that is written there
later is private from its first byte); if that fails the path is not handed out. The files of a run (pictures) are not restricted. A name may have letters, digits, `_`, `-`, `@` and
dots in the middle, up to 150 characters. Nothing else gets through: no separator, no `:` (a stream on Windows), no `..`, no
dot at the end, no name that Windows reads as a device (`NUL`, `CON.txt`), and no name that ends in `.marked`, `.annotated` or
`.tile` (it would be the file of another kind), and no name that differs only in letter case from another file of its folder
(a file that is there, or a path handed out before): Windows and macOS keep `Report.pdf` and `report.pdf` as one file, so the
second is refused, on every system the same way. The error says the rule and never repeats the name. The `project-` prefix keeps
a site such as `con` or `aux.com` from being a device. The layout is not the one of the first spec (`projects/<id>/runs/...`),
because `pathFor` is given a run id and does not know the project.

## The saved logins

`saveSession` and `loadSession` keep the cookies and the local storage of a site that the user logged in to by hand. The file
is **sealed**: AES-256-GCM, a new nonce for every save, and the project bound to the text, so a file copied to the folder of
another site does not open there. The file is one token, `FDSESS1.` and then base64url, so no cookie, name or origin can be
read in it. The key is made the first time a login is saved, 32 random bytes, by `createKeyVault`: an entry of its own in the
keyring of the system (beside the one of the API key) or, when there is no keyring, `<home>/session-key` with the same
permissions as the key file. It is lazy: a start that never saves or reads a login never asks the keyring, so a locked
keychain never asks for a password for nothing.

- **A login that cannot be opened says to log in again** (`INVALID_INPUT`, one fixed sentence): a changed byte, another key, a
  key that was removed, a file of another site, a file longer than any login. A key store that does not answer is another
  thing, `INTERNAL`, and a capture stops there instead of going on as a visitor who is not logged in.
- **A login saved by an earlier version, in the clear, is read once and written again sealed.** The rewrite is best effort
  (a failure does not fail the read) and goes under the lock of the folder, so it never replaces a login that another process
  saved in the meantime.
- **Two processes** (the web app and Claude Code) that save their first login together get one key: the key is made under a
  lock file (a token inside it, so nobody removes the lock of another; an old lock is taken over), the file of the key is
  published exclusively (the first to make it wins), and the keyring is read back after it is written. A save takes a lock on
  the folder of the login too.
- **A key made in the file while the keyring did not answer is moved into the keyring** the first time the keyring answers
  (written, read back, and only then the file is removed), so a passing outage of the keyring does not leave the key in a
  file for good. If the move fails the file stays, and it is still the key.
- **The key is not protected from whoever can read both files** when there is no keyring: the key file and the sealed logins
  are both under `~/.flawdot`. The seal keeps the cookies out of backups, shares and tools that read the folder, and out of a
  file copied to another site; the keyring is the stronger place for the key.

## Working on it

`pnpm --filter @flawdot/storage test` runs the contract suites on these adapters and the tests of the layout; no browser is
needed. `src/` may import only core-model, plus the one native module of its adapter (`node:sqlite` in `src/sqlite`, `@napi-rs/keyring` in `src/secrets/create.ts`; rule A1 of `.oxlintrc.json`); the suites of `@flawdot/test-support` are for tests.

## Known limits

- There is no `transaction(fn)` (decided at Task 23): the kernel saves a run and its findings with two calls, and `saveAll` is
  all or nothing. It is added only if a caller needs it.
- Two connections in one process cannot compete for a lock (the driver is synchronous), so `sqlite.concurrency.test.ts`
  proves consistency only; `sqlite.processes.test.ts` holds the lock from a second process. Three processes that open a new
  file together are not in the tests (measured by hand).
- The tests of the file mode (`0600`, `0700`, repair on read) skip on Windows; CI runs them on Linux and macOS. The test of
  the real keyring runs on Windows always, on macOS when the keychain is open, and not on a Linux runner (no Secret Service).
- The keyring is a native module: the bundle of the cli must keep it external (see the spec).
