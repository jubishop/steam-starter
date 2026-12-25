import { describe, expect, it } from "vitest";

import { STEP_SECONDS, Stepper } from "./stepper";

/** Draws something moving one unit per step and returns how far it moved in each drawn frame. */
function drawnMovement(hertz: number, frames: number): number[] {
  const stepper = new Stepper();
  let previous = 0;
  let current = 0;
  let lastTime = 0;
  let lastDrawn = 0;
  const movement: number[] = [];
  for (let frame = 1; frame <= frames; frame += 1) {
    // Browsers round frame times to 0.1 ms.
    const time = Math.round((frame * 10_000) / hertz) / 10;
    stepper.advance((time - lastTime) / 1000, () => {
      previous = current;
      current += 1;
      return true;
    });
    lastTime = time;
    const drawn = previous + (current - previous) * stepper.alpha;
    movement.push(drawn - lastDrawn);
    lastDrawn = drawn;
  }
  return movement.slice(5);
}

describe("Stepper", () => {
  it.each([50, 59.94, 60, 90, 120, 144])("draws even motion on a %s Hz screen", (hertz) => {
    const expected = 60 / hertz;
    for (const moved of drawnMovement(hertz, 600)) {
      expect(Math.abs(moved - expected)).toBeLessThan(0.02);
    }
  });

  it("skips ahead after a long stall instead of running every missed step", () => {
    let steps = 0;
    new Stepper().advance(60, () => {
      steps += 1;
      return true;
    });
    expect(steps).toBeLessThanOrEqual(Math.ceil(0.1 / STEP_SECONDS));
  });

  it("stops as soon as a step ends the run", () => {
    let steps = 0;
    const stepper = new Stepper();
    stepper.advance(0.1, () => {
      steps += 1;
      return false;
    });
    expect(steps).toBe(1);
    expect(stepper.alpha).toBe(1);
  });
});
