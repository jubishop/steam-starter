import { beforeEach, describe, expect, it } from "vitest";

import { Controllers, DUPLICATE_WINDOW_MS } from "./controllers";
import { fakeGamepad, STEAM_VIRTUAL, XBOX } from "./testing";

let gamepads: (Gamepad | null)[];
let controllers: Controllers;
let now: number;

function read(next: (Gamepad | null)[], elapsed = 16): void {
  gamepads = next;
  now += elapsed;
  controllers.read(now);
}

function activeIndexes(): number[] {
  return controllers.active.map(({ id }) => Number(id.split(":")[0]));
}

beforeEach(() => {
  gamepads = [];
  now = 1000;
  controllers = new Controllers(() => gamepads);
});

describe("reading a controller", () => {
  it("reports sticks without drift, triggers, and held buttons", () => {
    read([fakeGamepad(0, { axes: [1, 0, 0.1, 0.1], held: ["rt"] })]);
    const [controller] = controllers.active;
    expect(controller?.move).toEqual({ x: 1, y: 0 });
    expect(controller?.look).toEqual({ x: 0, y: 0 });
    expect(controller?.rightTrigger).toBe(1);
    expect(controller?.held("rt")).toBe(true);
    expect(controller?.held("lt")).toBe(false);
  });

  it("reports a menu press for one frame, and keeps it for game rules until a step reads it", () => {
    read([fakeGamepad(0, { held: ["a"] })]);
    expect(controllers.active[0]?.pressedThisFrame("a")).toBe(true);

    // A fast screen can draw a frame in which no game step runs.
    read([fakeGamepad(0, { held: ["a"] })], 4);
    expect(controllers.active[0]?.pressedThisFrame("a")).toBe(false);
    expect(controllers.active[0]?.pressed("a")).toBe(true);

    controllers.clearPresses();
    expect(controllers.active[0]?.pressed("a")).toBe(false);
    expect(controllers.active[0]?.held("a")).toBe(true);
  });
});

describe("controller identity", () => {
  it("keeps the second controller's ID when the first one disconnects", () => {
    read([fakeGamepad(0), fakeGamepad(1)]);
    const second = controllers.active[1];
    read([null, fakeGamepad(1)]);
    expect(controllers.active).toEqual([second]);
  });

  it("gives a controller the same ID when it reconnects in its old slot", () => {
    read([fakeGamepad(0)]);
    const id = controllers.active[0]?.id;
    read([null]);
    expect(controllers.active).toEqual([]);
    read([fakeGamepad(0)]);
    expect(controllers.active[0]?.id).toBe(id);
  });
});

describe("Steam Input copies", () => {
  const virtual = (held: ("a" | "b")[] = [], index = 1): Gamepad =>
    fakeGamepad(index, { held, id: STEAM_VIRTUAL });

  it("ignores a copy whose presses match the real controller, in either order", () => {
    read([fakeGamepad(0), virtual()]);
    read([fakeGamepad(0, { held: ["a"] }), virtual()]);
    read([fakeGamepad(0, { held: ["a"] }), virtual(["a"])], 30);
    read([fakeGamepad(0), virtual()], DUPLICATE_WINDOW_MS * 2);
    read([fakeGamepad(0), virtual(["a"])], 500);
    read([fakeGamepad(0, { held: ["a"] }), virtual(["a"])], 30);
    read([fakeGamepad(0, { held: ["a"] }), virtual(["a"])], DUPLICATE_WINDOW_MS * 2);
    expect(activeIndexes()).toEqual([0]);
    expect(controllers.connectedCount).toBe(1);
  });

  it("ignores a copy that remaps the button", () => {
    read([fakeGamepad(0, { held: ["b"] }), virtual(["a"])]);
    read([fakeGamepad(0, { held: ["b"] }), virtual(["a"])], DUPLICATE_WINDOW_MS * 2);
    expect(activeIndexes()).toEqual([0]);
  });

  it("lets a controller that exists only through Steam Input join beside a real one", () => {
    read([fakeGamepad(0), virtual()]);
    read([fakeGamepad(0), virtual(["a"])], 1000);
    expect(activeIndexes()).toEqual([0]);
    // Even a tap that ended before the check finished still counts as one press.
    read([fakeGamepad(0), virtual()], DUPLICATE_WINDOW_MS);
    expect(activeIndexes()).toEqual([0, 1]);
    expect(controllers.active[1]?.pressedThisFrame("a")).toBe(true);
    read([fakeGamepad(0), virtual()]);
    expect(controllers.active[1]?.pressedThisFrame("a")).toBe(false);
    expect(controllers.connectedCount).toBe(2);
  });

  it("keeps a press when Steam Input hides the real controller a moment later", () => {
    read([fakeGamepad(0), virtual()]);
    read([fakeGamepad(0), virtual(["a"])]);
    read([null, virtual(["a"])]);
    expect(activeIndexes()).toEqual([1]);
    expect(controllers.active[0]?.pressedThisFrame("a")).toBe(true);
  });

  it("uses every virtual controller at once when Steam Input hides the real ones", () => {
    read([virtual([], 0), virtual([], 1)]);
    expect(controllers.connectedCount).toBe(2);
    read([virtual(["a"], 0), virtual(["a"], 1)]);
    expect(activeIndexes()).toEqual([0, 1]);
    expect(controllers.active.every((controller) => controller.pressedThisFrame("a"))).toBe(true);
  });

  it("supports four real controllers that each have a copy", () => {
    const pads = (held: ("a" | "b")[]) => [
      ...[0, 1, 2, 3].map((index) => fakeGamepad(index, { held, id: XBOX })),
      ...[4, 5, 6, 7].map((index) => virtual(held, index)),
    ];
    read(pads([]));
    read(pads(["a"]));
    read(pads(["a"]), DUPLICATE_WINDOW_MS * 2);
    expect(activeIndexes()).toEqual([0, 1, 2, 3]);
  });
});
