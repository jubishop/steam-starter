import { afterEach, describe, expect, it, vi } from "vitest";

import { readGamepads } from "./gamepads";
import { fakeGamepad, STEAM_VIRTUAL } from "./testing";

afterEach(() => vi.unstubAllGlobals());

describe("readGamepads", () => {
  const real = fakeGamepad(0);
  const newest = fakeGamepad(1, { id: STEAM_VIRTUAL });

  it("returns the browser's controllers in a browser", () => {
    vi.stubGlobal("navigator", { getGamepads: () => [real, null, newest] });
    vi.stubGlobal("window", {});
    expect(readGamepads()).toEqual([real, null, newest]);
  });

  it("takes Steam Input's controllers from the Steam build when it provides them", () => {
    const steam = [fakeGamepad(101, { id: STEAM_VIRTUAL }), fakeGamepad(102, { id: STEAM_VIRTUAL })];
    vi.stubGlobal("navigator", { getGamepads: () => [real, null, newest] });
    vi.stubGlobal("window", { steamControllers: { read: () => steam } });
    expect(readGamepads()).toEqual([real, null, ...steam]);
  });
});
