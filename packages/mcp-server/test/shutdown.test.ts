import { afterEach, describe, expect, it, vi } from "vitest";
import {
  FlawDotError,
  type AbortSignalLike,
  type DiscoverOptions,
  type DiscoveryResult,
} from "@flawdot/core-model";
import { connect, textOf, type Connected } from "./support/connect.js";
import { SITE } from "./support/discovery-result.js";

let current: Connected | undefined;
afterEach(async () => {
  await current?.close();
  current = undefined;
});

describe("stopping the server while a call is going", () => {
  it("cancels the search that is going and waits for it to end before it closes", async () => {
    let endedAt = 0;
    let stoppedAt = 0;
    const discover = vi.fn(
      (_input: string, _options: DiscoverOptions, signal?: AbortSignalLike) =>
        new Promise<DiscoveryResult>((_resolve, reject) => {
          signal?.addEventListener("abort", () => {
            setTimeout(() => {
              endedAt = Date.now();
              reject(new FlawDotError("CANCELLED", "The search was stopped."));
            }, 30);
          });
        }),
    );
    current = await connect({}, { kernel: { discover } });
    const call = current.client.callTool({
      name: "flawdot_discover",
      arguments: { url: `${SITE}/` },
    });
    await vi.waitFor(() => {
      expect(discover).toHaveBeenCalledOnce();
    });

    await current.server.stop().then(() => {
      stoppedAt = Date.now();
    });

    expect(endedAt).toBeGreaterThan(0);
    expect(stoppedAt).toBeGreaterThanOrEqual(endedAt);
    const result = await call.catch(() => undefined);
    // The client may or may not get the answer before the pipe closes; what matters is that the call was ended.
    if (result !== undefined) expect(textOf(result)).toContain("stopped");
  });

  it("refuses a call that comes after the stop began, without opening anything", async () => {
    const discover = vi.fn(() => Promise.reject(new Error("must not be called")));
    current = await connect({}, { kernel: { discover } });
    const stopping = current.server.stop();

    const late = await current.client
      .callTool({ name: "flawdot_discover", arguments: { url: `${SITE}/` } })
      .catch(() => undefined);
    await stopping;

    expect(discover).not.toHaveBeenCalled();
    if (late !== undefined) expect(late.isError).toBe(true);
  });
});
