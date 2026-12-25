import { STEAM_INPUT_GAMEPAD } from "./gamepads";
import { applyStickDeadzone, type Vec2 } from "./math";

/** Button names in the browser's "standard" gamepad order. */
const BUTTONS = [
  "a", "b", "x", "y",
  "lb", "rb", "lt", "rt",
  "back", "start", "ls", "rs",
  "up", "down", "left", "right",
] as const;
export type Button = (typeof BUTTONS)[number];

const BUTTON_BITS = Object.fromEntries(
  BUTTONS.map((button, index) => [button, 1 << index]),
) as Record<Button, number>;

// Triggers are left out: a slow pull can register at different times on a
// controller and its Steam Input copy.
const CLICK_BUTTONS =
  BUTTON_BITS.a | BUTTON_BITS.b | BUTTON_BITS.x | BUTTON_BITS.y | BUTTON_BITS.back | BUTTON_BITS.start;

const STICK_DEADZONE = 0.18;

/** How far apart one press can reach a controller and its Steam Input copy. */
export const DUPLICATE_WINDOW_MS = 80;

function heldButtons(gamepad: Gamepad): number {
  let held = 0;
  for (let index = 0; index < BUTTONS.length; index += 1) {
    if (gamepad.buttons[index]?.pressed) {
      held |= 1 << index;
    }
  }
  return held;
}

/** One controller's current state. The same object is updated in place every frame. */
export class Controller {
  readonly move: Vec2 = { x: 0, y: 0 };
  readonly look: Vec2 = { x: 0, y: 0 };
  leftTrigger = 0;
  rightTrigger = 0;
  private heldMask = 0;
  private frameMask = 0;
  private stepMask = 0;

  constructor(readonly id: string) {}

  held(button: Button): boolean {
    return (this.heldMask & BUTTON_BITS[button]) !== 0;
  }

  /** For game rules: true in exactly one game step per press, however fast the screen refreshes. */
  pressed(button: Button): boolean {
    return (this.stepMask & BUTTON_BITS[button]) !== 0;
  }

  /** For menus: true only in the drawn frame where the press arrived. */
  pressedThisFrame(button: Button): boolean {
    return (this.frameMask & BUTTON_BITS[button]) !== 0;
  }

  /** Reads the gamepad. `missed` adds presses that arrived before this controller was in use. */
  update(gamepad: Gamepad, missed = 0): void {
    const held = heldButtons(gamepad);
    this.frameMask = (held & ~this.heldMask) | missed;
    this.stepMask |= this.frameMask;
    this.heldMask = held;
    applyStickDeadzone(this.move, gamepad.axes[0] ?? 0, gamepad.axes[1] ?? 0, STICK_DEADZONE);
    applyStickDeadzone(this.look, gamepad.axes[2] ?? 0, gamepad.axes[3] ?? 0, STICK_DEADZONE);
    this.leftTrigger = gamepad.buttons[6]?.value ?? 0;
    this.rightTrigger = gamepad.buttons[7]?.value ?? 0;
  }

  clearPresses(): void {
    this.stepMask = 0;
  }
}

/** Stands in for a player whose controller is disconnected. */
export const IDLE_CONTROLLER = new Controller("idle");

/**
 * Tracks every usable controller under a stable ID, so one disconnecting never
 * hands its player to somebody else.
 *
 * Steam Input can add a virtual copy of a controller beside the real one. It is
 * also the only form some controllers take, such as Steam Controllers, so a
 * virtual one is used only once it is pressed without any real one being pressed.
 */
export class Controllers {
  readonly active: Controller[] = [];
  connectedCount = 0;
  private readonly byId = new Map<string, Controller>();
  private readonly virtualHeld = new Map<string, number>();
  private readonly virtualPresses = new Map<string, { at: number; buttons: number }>();
  private lastRealPress = Number.NEGATIVE_INFINITY;

  constructor(private readonly getGamepads: () => readonly (Gamepad | null)[]) {}

  get(id: string): Controller | undefined {
    return this.byId.get(id);
  }

  read(now: number): void {
    const real: Gamepad[] = [];
    const virtual: Gamepad[] = [];
    for (const gamepad of this.getGamepads()) {
      if (gamepad?.connected) {
        (STEAM_INPUT_GAMEPAD.test(gamepad.id) ? virtual : real).push(gamepad);
      }
    }

    this.active.length = 0;
    const seen = new Set<string>();
    for (const gamepad of real) {
      const controller = this.use(gamepad, seen);
      if (BUTTONS.some((button) => (BUTTON_BITS[button] & CLICK_BUTTONS) !== 0 && controller.pressedThisFrame(button))) {
        this.lastRealPress = now;
      }
    }
    for (const gamepad of virtual) {
      const id = controllerId(gamepad);
      if (this.byId.has(id)) {
        this.use(gamepad, seen);
      } else {
        const missed = this.independentPress(gamepad, id, now, real.length > 0);
        if (missed !== 0) {
          this.use(gamepad, seen, missed);
        }
        seen.add(id);
      }
    }

    for (const ids of [this.byId, this.virtualHeld, this.virtualPresses]) {
      for (const id of ids.keys()) {
        if (!seen.has(id)) {
          ids.delete(id);
        }
      }
    }
    this.connectedCount = real.length === 0 ? virtual.length : this.active.length;
  }

  /** Forgets presses no game step has read yet, so a menu press can't also act in the game. */
  clearPresses(): void {
    for (const controller of this.active) {
      controller.clearPresses();
    }
  }

  private use(gamepad: Gamepad, seen: Set<string>, missed = 0): Controller {
    const id = controllerId(gamepad);
    let controller = this.byId.get(id);
    if (!controller) {
      controller = new Controller(id);
      this.byId.set(id, controller);
    }
    controller.update(gamepad, missed);
    this.active.push(controller);
    seen.add(id);
    return controller;
  }

  /** Returns the buttons pressed on a virtual controller once no real one can explain them, else 0. */
  private independentPress(gamepad: Gamepad, id: string, now: number, hasReal: boolean): number {
    const held = heldButtons(gamepad) & CLICK_BUTTONS;
    const pressed = held & ~(this.virtualHeld.get(id) ?? 0);
    this.virtualHeld.set(id, held);
    if (!hasReal) {
      const waiting = this.virtualPresses.get(id)?.buttons ?? 0;
      this.virtualPresses.delete(id);
      return pressed | waiting;
    }
    if (pressed !== 0 && !this.virtualPresses.has(id)) {
      this.virtualPresses.set(id, { at: now, buttons: pressed });
    }
    const press = this.virtualPresses.get(id);
    if (!press) {
      return 0;
    }
    if (this.lastRealPress >= press.at - DUPLICATE_WINDOW_MS) {
      this.virtualPresses.delete(id);
      return 0;
    }
    if (now - press.at < DUPLICATE_WINDOW_MS) {
      return 0;
    }
    this.virtualPresses.delete(id);
    return press.buttons;
  }
}

function controllerId(gamepad: Gamepad): string {
  return `${gamepad.index}:${gamepad.id}`;
}
