import { describe, expect, it } from "vitest";

import { ResolutionScaler } from "./resolution";

/** Plays for a while on a machine whose frame time depends on the resolution scale. */
function play(scaler: ResolutionScaler, seconds: number, frameMs: (scale: number) => number): number {
  let changes = 0;
  for (let elapsed = 0; elapsed < seconds * 1000; ) {
    const frame = Math.max(1000 / 60, frameMs(scaler.scale));
    elapsed += frame;
    changes += Number(scaler.sample(frame));
  }
  return changes;
}

describe("ResolutionScaler", () => {
  it("keeps full resolution on a machine that keeps up", () => {
    const scaler = new ResolutionScaler();
    expect(play(scaler, 60, () => 8)).toBe(0);
    expect(scaler.scale).toBe(1);
  });

  it("lowers the resolution until a weak graphics chip keeps up, and settles there", () => {
    const scaler = new ResolutionScaler();
    const weakGraphics = (scale: number): number => 32 * scale * scale;
    play(scaler, 20, weakGraphics);
    expect(weakGraphics(scaler.scale)).toBeLessThan(22);
    expect(play(scaler, 600, weakGraphics)).toBeLessThan(12);
  });

  it("returns to full resolution after a temporary slowdown", () => {
    const scaler = new ResolutionScaler();
    play(scaler, 3, () => 30);
    expect(scaler.scale).toBeLessThan(1);
    play(scaler, 300, () => 8);
    expect(scaler.scale).toBe(1);
  });

  it("gives the sharpness back when fewer pixels don't help", () => {
    const scaler = new ResolutionScaler();
    play(scaler, 30, () => 40);
    expect(scaler.scale).toBe(1);
  });

  it("ignores stalls such as a hidden browser tab", () => {
    const scaler = new ResolutionScaler();
    for (let frame = 0; frame < 500; frame += 1) {
      scaler.sample(1000);
    }
    expect(scaler.scale).toBe(1);
  });
});
