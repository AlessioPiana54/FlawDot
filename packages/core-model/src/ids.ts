import * as z from "zod";

// ULID: 26 characters of Crockford base32, sortable by creation time (two ids made in the same millisecond
// sort in order only if the generator is monotonic). The first character is at most 7 because the timestamp
// part has 48 bits.
const ULID = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/**
 * One project per site: the host name, and "~<port>" when the port is not the default one of the scheme. Examples:
 * "example.com", "localhost~3000", "my_app~8080". A host name can hold "-" and "_" (Docker Compose names its services
 * with "_") but never "~", so "localhost~3000" (a port) and "localhost-3000" (a host of that name) are two projects.
 */
export const projectIdSchema = z
  .string()
  .min(1)
  .max(253)
  .regex(
    // The port is 1 to 65535, written as the URL parser writes it: no zero in front.
    /^[a-z0-9_][a-z0-9._-]*(?:~(?:[1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?$/,
    "Project ID must be a lowercase host name such as example.com, with ~ and the port when it is not the default one, such as localhost~3000",
  )
  .brand<"ProjectId">();
export type ProjectId = z.infer<typeof projectIdSchema>;

/** ULID of an analysis run. */
export const runIdSchema = z.string().regex(ULID, "Run ID must be a ULID").brand<"RunId">();
export type RunId = z.infer<typeof runIdSchema>;

/** ULID of a finding. */
export const findingIdSchema = z
  .string()
  .regex(ULID, "Finding ID must be a ULID")
  .brand<"FindingId">();
export type FindingId = z.infer<typeof findingIdSchema>;

/** Set-of-marks number of an element, unique inside one capture (`captureSchema` checks it). Starts at 1. */
export const markIdSchema = z.int().positive().brand<"MarkId">();
export type MarkId = z.infer<typeof markIdSchema>;
