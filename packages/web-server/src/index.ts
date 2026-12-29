// Public API of @flawdot/web-server: only what is exported here is contract.
export {
  createWebApp,
  createWebServer,
  FIRST_PORT,
  newToken,
  type WebAppOptions,
  type WebServer,
  type WebServerOptions,
} from "./server.js";
export { errorBody, fail, STATUS_OF_CODE, type ErrorBody } from "./errors.js";
export { MAX_BODY_BYTES, PAGE_HEADER, PAGE_QUERY, SESSION_COOKIE } from "./security.js";
export { createApi } from "./api/routes.js";
export type { ApiDeps, ApiFlawDot, ApiKeyPort } from "./api/deps.js";
