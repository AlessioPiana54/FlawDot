import { FlawDotError, type RenderedLinks, type RenderedPage } from "@flawdot/core-model";

export interface FakeRendered extends RenderedLinks {
  /** The addresses it was asked, in order. */
  readonly calls: string[];
  /** The most reads that were waiting for an answer at the same time. */
  readonly peak: () => number;
}

/**
 * A browser behind the port: it answers from a table of pages by address (an `Error` is thrown as it is, and an
 * address that is not in the table did not answer), takes a few milliseconds for each read so that two that overlap
 * would be seen, and remembers what it was asked.
 */
export function fakeRendered(
  pages: Record<string, RenderedPage | Error>,
  options: { latencyMs?: number; onGet?: (url: string) => void } = {},
): FakeRendered {
  const calls: string[] = [];
  let active = 0;
  let peak = 0;
  return {
    calls,
    peak: () => peak,
    async get(url, signal) {
      calls.push(url);
      options.onGet?.(url);
      active += 1;
      peak = Math.max(peak, active);
      try {
        await new Promise((resolve) => setTimeout(resolve, options.latencyMs ?? 2));
        if (signal.aborted) throw new FlawDotError("CANCELLED", "Cancelled.");
        const page = pages[url];
        if (page === undefined) throw new FlawDotError("UNREACHABLE", "No answer.");
        if (page instanceof Error) throw page;
        return page;
      } finally {
        active -= 1;
      }
    },
  };
}
