declare global {
  interface Window {
    /** Steam Input's virtual controllers, which only the Steam build on Linux provides. */
    readonly steamControllers?: { read(): Gamepad[] };
  }
}

export const STEAM_INPUT_GAMEPAD = /\bVendor:\s*28de\b.*\bProduct:\s*11ff\b/i;

/**
 * Returns every connected controller. Chromium on Linux sees only the newest of
 * Steam Input's virtual ones, so the Steam build supplies those itself.
 */
export function readGamepads(): readonly (Gamepad | null)[] {
  const gamepads = navigator.getGamepads();
  const steam = window.steamControllers?.read();
  return steam ? [...gamepads.filter((gamepad) => !gamepad || !STEAM_INPUT_GAMEPAD.test(gamepad.id)), ...steam] : gamepads;
}
