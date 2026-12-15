/** The name that a robots.txt can use for FlawDot. */
export const ROBOTS_AGENT = "flawdot";

const MAX_TEXT = 512 * 1024;
const MAX_LINES = 1000;
const MAX_LINE_LENGTH = 2000;

interface Rule {
  readonly allow: boolean;
  readonly pattern: string;
}

export interface Robots {
  /** The `Sitemap:` lines, as they are written (the caller checks that they are addresses on the origin). */
  readonly sitemaps: string[];
  /** Whether the group that counts for FlawDot disallows something at all. */
  readonly hasDisallow: boolean;
  /** Whether the rules disallow a path with its query (`/a/b?c=1`). The longest matching rule wins, and Allow a tie. */
  isDisallowed(pathAndQuery: string): boolean;
}

/** `*` is any run of characters and a final `$` is the end. No regular expression, so no pattern can make it slow. */
function matches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith("$");
  const parts = (anchored ? pattern.slice(0, -1) : pattern).split("*");
  const first = parts[0] ?? "";
  if (!path.startsWith(first)) return false;
  let position = first.length;
  if (parts.length === 1) return !anchored || position === path.length;
  for (const part of parts.slice(1, -1)) {
    const at = path.indexOf(part, position);
    if (at === -1) return false;
    position = at + part.length;
  }
  const last = parts[parts.length - 1] ?? "";
  return anchored
    ? path.length - last.length >= position && path.endsWith(last)
    : path.indexOf(last, position) !== -1;
}

/**
 * Reads a robots.txt: the sitemaps, and the rules of the group for FlawDot (its own, or else the group `*`). Anything
 * that is not a line of it is ignored, so a page of HTML gives nothing. The file is cut at 512 KB and 1000 lines, and a
 * line over 2000 characters is skipped.
 */
export function parseRobots(text: string): Robots {
  const sitemaps: string[] = [];
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  let inAgents = false;

  for (const raw of text.slice(0, MAX_TEXT).split("\n").slice(0, MAX_LINES)) {
    if (raw.length > MAX_LINE_LENGTH) continue;
    const line = raw.split("#")[0]?.trim() ?? "";
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (field === "sitemap") {
      if (value !== "") sitemaps.push(value);
    } else if (field === "user-agent") {
      if (inAgents) groups[groups.length - 1]?.agents.push(value.toLowerCase());
      else groups.push({ agents: [value.toLowerCase()], rules: [] });
      inAgents = true;
    } else if (field === "allow" || field === "disallow") {
      inAgents = false;
      if (value !== "")
        groups[groups.length - 1]?.rules.push({ allow: field === "allow", pattern: value });
    }
  }

  const ours =
    groups.find((group) => group.agents.includes(ROBOTS_AGENT)) ??
    groups.find((group) => group.agents.includes("*"));
  const rules = ours?.rules ?? [];

  return {
    sitemaps,
    hasDisallow: rules.some((rule) => !rule.allow),
    isDisallowed(pathAndQuery) {
      let best: Rule | undefined;
      for (const rule of rules) {
        if (!matches(rule.pattern, pathAndQuery)) continue;
        const longer = best === undefined || rule.pattern.length > best.pattern.length;
        const tieForAllow =
          best !== undefined && rule.pattern.length === best.pattern.length && rule.allow;
        if (longer || tieForAllow) best = rule;
      }
      return best !== undefined && !best.allow;
    },
  };
}
