import { afterEach, describe, expect, it, vi } from "vitest";

import { watchSteamMenu } from "../../electron/steam-menu.cjs";

const GAME = "GAMESCOPE_FOCUSED_APP(CARDINAL) = 2151094246";
const STEAM = "GAMESCOPE_FOCUSED_APP(CARDINAL) = 769";

let stop;

/** Watches a stand-in for `xprop -spy` that prints these lines and then keeps running, as the real one does. */
function watch(lines) {
  const onOpen = vi.fn();
  const program = `console.log(${JSON.stringify(lines.join("\n"))}); setInterval(() => {}, 1000);`;
  stop = watchSteamMenu(onOpen, [process.execPath, "-e", program]);
  return onOpen;
}

describe("watchSteamMenu", () => {
  afterEach(() => stop());

  it("reports each time Steam takes the controllers, but not repeats of the same value", async () => {
    const onOpen = watch([GAME, STEAM, STEAM, GAME, GAME, STEAM, GAME]);

    await vi.waitFor(() => expect(onOpen).toHaveBeenCalledTimes(2));
  });

  it("ignores other apps, similar numbers, and a missing property", async () => {
    const other = "GAMESCOPE_FOCUSED_APP(CARDINAL) = 7690";
    const onOpen = watch(["GAMESCOPE_FOCUSED_APP:  not found.", GAME, other, GAME, STEAM]);

    // The last line proves that the earlier ones were read.
    await vi.waitFor(() => expect(onOpen).toHaveBeenCalled());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("does nothing where the tool is missing", async () => {
    const onOpen = vi.fn();
    stop = watchSteamMenu(onOpen, ["steam-starter-missing-tool"]);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(onOpen).not.toHaveBeenCalled();
  });
});
