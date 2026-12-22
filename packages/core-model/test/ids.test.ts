import { describe, expect, it } from "vitest";
import { findingIdSchema, markIdSchema, projectIdSchema, runIdSchema } from "../src/index.js";
import { OTHER_ULID, RUN_ULID } from "./fixtures.js";

describe("ProjectId", () => {
  it.each(["example.com", "localhost-3000", "127.0.0.1-8080", "a"])("accepts %s", (value) => {
    expect(projectIdSchema.parse(value)).toBe(value);
  });

  it.each(["", "Example.com", "-start.com", "has space.com", ".hidden", "a".repeat(254)])(
    "rejects %j",
    (value) => {
      expect(projectIdSchema.safeParse(value).success).toBe(false);
    },
  );
});

describe("ProjectId with a port and with underscores", () => {
  it.each([
    "localhost~3000",
    "example.com~8443",
    "127.0.0.1~8080",
    "my_app~3000",
    "_service.local",
    "a~1",
    "a~65535",
  ])("accepts %s", (value) => {
    expect(projectIdSchema.parse(value)).toBe(value);
  });

  it.each([
    ["a tilde with no port", "localhost~"],
    ["a port that starts with 0", "localhost~0300"],
    ["a port of six digits", "localhost~123456"],
    ["two ports", "localhost~3000~4000"],
    ["a tilde in the host", "local~host.com"],
    ["a tilde at the start", "~3000"],
    ["a capital letter beside a port", "LocalHost~3000"],
  ])("rejects %s", (_label, value) => {
    expect(projectIdSchema.safeParse(value).success).toBe(false);
  });
});

describe("ProjectId: the port is one that a URL can have", () => {
  it.each([
    "a~1",
    "a~9",
    "a~80",
    "a~999",
    "a~1000",
    "a~9999",
    "a~10000",
    "a~59999",
    "a~60000",
    "a~64999",
    "a~65000",
    "a~65499",
    "a~65500",
    "a~65529",
    "a~65530",
    "a~65535",
  ])("accepts %s", (value) => {
    expect(projectIdSchema.parse(value)).toBe(value);
  });

  it.each([
    "a~0",
    "a~00",
    "a~01",
    "a~65536",
    "a~65540",
    "a~65600",
    "a~66000",
    "a~70000",
    "a~99999",
  ])("rejects %s", (value) => {
    expect(projectIdSchema.safeParse(value).success).toBe(false);
  });
});

describe.each([
  ["RunId", runIdSchema],
  ["FindingId", findingIdSchema],
])("%s", (_name, schema) => {
  it("accepts a ULID", () => {
    expect(schema.parse(RUN_ULID)).toBe(RUN_ULID);
    expect(schema.parse(OTHER_ULID)).toBe(OTHER_ULID);
  });

  it.each([
    ["too short", RUN_ULID.slice(0, 25)],
    ["too long", `${RUN_ULID}0`],
    ["lowercase", RUN_ULID.toLowerCase()],
    ["a letter Crockford does not use (U)", `${RUN_ULID.slice(0, 25)}U`],
    ["a timestamp that overflows (first char 8)", `8${RUN_ULID.slice(1)}`],
    ["empty", ""],
  ])("rejects %s", (_why, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });
});

describe("MarkId", () => {
  it("accepts positive integers", () => {
    expect(markIdSchema.parse(1)).toBe(1);
    expect(markIdSchema.parse(300)).toBe(300);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "1"])("rejects %j", (value) => {
    expect(markIdSchema.safeParse(value).success).toBe(false);
  });
});
