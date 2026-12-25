import type { Button } from "./controllers";

const BUTTON_ORDER: Button[] = [
  "a", "b", "x", "y", "lb", "rb", "lt", "rt", "back", "start", "ls", "rs", "up", "down", "left", "right",
];

export const XBOX = "Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)";
export const STEAM_VIRTUAL = "Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)";

/** A browser gamepad as the tests see it, holding the given buttons and sticks. */
export function fakeGamepad(
  index: number,
  { id = XBOX, held = [], axes = [0, 0, 0, 0] }: { axes?: number[]; held?: Button[]; id?: string } = {},
): Gamepad {
  const buttons = BUTTON_ORDER.map((button) => {
    const pressed = held.includes(button);
    return { pressed, touched: pressed, value: pressed ? 1 : 0 };
  });
  return { axes, buttons, connected: true, id, index, mapping: "standard" } as unknown as Gamepad;
}
