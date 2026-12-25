import { appendFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { SteamControllers } from "../../electron/steam-controllers.cjs";

const BUTTON = 1;
const AXIS = 2;
const INITIAL = 0x80;

let base;
let controllers;

/** One event as Linux's joystick interface writes it. */
function event(type, number, value) {
  const bytes = Buffer.alloc(8);
  bytes.writeInt16LE(value, 4);
  bytes.writeUInt8(type, 6);
  bytes.writeUInt8(number, 7);
  return bytes;
}

async function plugIn(node, { events = [], name = "Microsoft X-Box 360 pad 0", product = "11ff", vendor = "28de" } = {}) {
  const device = join(base, "system", node, "device");
  await mkdir(join(device, "id"), { recursive: true });
  await writeFile(join(device, "name"), `${name}\n`);
  await writeFile(join(device, "id/vendor"), `${vendor}\n`);
  await writeFile(join(device, "id/product"), `${product}\n`);
  await writeFile(join(base, "devices", node), Buffer.concat(events));
}

const send = (node, ...events) => appendFile(join(base, "devices", node), Buffer.concat(events));
const held = (gamepad) => gamepad.buttons.flatMap(({ pressed }, index) => (pressed ? [index] : []));

describe("SteamControllers", () => {
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), "steam-starter controllers "));
    await mkdir(join(base, "devices"));
    await mkdir(join(base, "system"));
    controllers = new SteamControllers({ devices: join(base, "devices"), system: join(base, "system") });
  });

  afterEach(async () => {
    controllers.close();
    await rm(base, { recursive: true, force: true });
  });

  it("reads several of Steam's controllers and leaves other ones to the browser", async () => {
    await plugIn("js0", { name: "Xbox Wireless Controller", product: "0b13", vendor: "045e" });
    await plugIn("js1");
    await plugIn("js2", { name: "Microsoft X-Box 360 pad 1" });
    controllers.scan();
    await send("js1", event(BUTTON, 0, 1));
    await send("js2", event(BUTTON, 7, 1));

    expect(controllers.read()).toBe(true);

    expect(controllers.gamepads.map(held)).toEqual([[0], [9]]);
    expect(controllers.gamepads.map(({ index }) => index)).toEqual([101, 102]);
    expect(controllers.gamepads[1]).toMatchObject({
      connected: true,
      id: "Microsoft X-Box 360 pad 1 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)",
      mapping: "standard",
    });
    expect(controllers.read()).toBe(false);
  });

  it("puts sticks, triggers, and the direction pad where browsers do", async () => {
    // Linux first describes the resting position, where a released trigger is at its lowest value.
    await plugIn("js0", { events: [2, 5].map((axis) => event(AXIS | INITIAL, axis, -32767)) });
    controllers.scan();
    controllers.read();
    expect(held(controllers.gamepads[0])).toEqual([]);

    await send("js0", event(AXIS, 0, 32767), event(AXIS, 4, -32767), event(AXIS, 5, 32767), event(AXIS, 7, -32767));
    controllers.read();

    const [gamepad] = controllers.gamepads;
    expect(gamepad.axes).toEqual([1, 0, 0, -1]);
    expect(held(gamepad)).toEqual([7, 12]);
    expect(gamepad.buttons[7].value).toBe(1);
    expect(gamepad.buttons[6].value).toBe(0);
  });

  it("notices controllers that connect and disconnect during a game", async () => {
    expect(controllers.scan()).toBe(false);
    await plugIn("js3");
    expect(controllers.scan()).toBe(true);
    expect(controllers.gamepads).toHaveLength(1);

    await rm(join(base, "devices/js3"));
    expect(controllers.scan()).toBe(true);
    expect(controllers.gamepads).toEqual([]);
  });
});
