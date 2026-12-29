# @flawdot/web-server

The local HTTP server that `npx flawdot` starts: it serves the built interface (`web-ui`) and, from the next task, the JSON
API and the stream of events. It listens on **127.0.0.1 only**, on the first free port from 4317.

```ts
import { createWebServer, newToken } from "@flawdot/web-server";

const server = createWebServer({ uiDir, token: newToken(), api: (port) => apiRoutes });
const { url } = await server.start(); // http://127.0.0.1:4317/?t=<token>: open it in the browser
await server.stop();
```

`createWebApp({ uiDir, token, port, api?, log? })` is the same server as a function of requests (`app.request()` in a test).

## What protects it

Any site that is open in the browser can try to call `127.0.0.1`. The chain of middleware, in this order, on every request:

| Step             | Refuses                                                                                                                                                   | With                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Security headers | (adds them to every answer, errors included)                                                                                                              | CSP, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, CORP/COOP, `no-store` |
| `Host`           | any name but `127.0.0.1:<port>` and `localhost:<port>` (DNS rebinding)                                                                                    | `421`                                                                       |
| Token            | a request without the cookie; the link `?t=<token>` is exchanged for an `HttpOnly`, `SameSite=Strict` cookie and the browser is sent on without the token | `401`                                                                       |
| `Origin`         | a change (`POST`, `PUT`, `PATCH`, `DELETE`) from another origin or with none; anything the browser calls cross-site                                       | `403`                                                                       |
| Size             | a body over 1 MB, with or without a length                                                                                                                | `413`                                                                       |

There is no CORS: no `Access-Control-*` header is ever sent. The files of the interface are served by path, never from
anything else: dot segments, backslashes, NUL, files that start with a dot and links that leave the folder are refused.
Every failure has the shape `{ error: { code, message, retryable } }`; an unexpected one says nothing to the browser and its
stack goes to the log of the terminal (never with the token).

## Rules of the package

It imports `core-model` and nothing else of the workspace (lint-enforced); the Facade, the stores and the exporters are given
to the routes by the composition root. The tests are in `test/`: `security.test.ts` (the abuse tests), `static.test.ts`
(traversal) and `listen.test.ts` (the real socket, the port, the interface).
