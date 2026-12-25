import type * as THREE from "three";

import { type Controller, Controllers, IDLE_CONTROLLER } from "./controllers";
import { readGamepads } from "./gamepads";
import { Session } from "./session";
import { STEP_SECONDS, Stepper } from "./stepper";
import { Viewport } from "./viewport";

declare global {
  interface Window {
    /** Steam's own menus, which only the Steam build on Linux can notice. */
    readonly steamMenu?: { onOpen(listener: () => void): void };
  }
}

/** Everything the engine needs from a game. Implement this to replace the sample. */
export interface Game {
  readonly camera: THREE.Camera;
  readonly scene: THREE.Scene;
  /** Whether the current run has ended. */
  readonly over: boolean;
  /** Adjusts the camera to the window's width divided by its height. */
  resize(aspect: number): void;
  /** Starts a new run for these player slots, each 0–3. */
  start(slots: readonly number[]): void;
  /** Advances the rules by a fixed time. Use `controllerFor(slot).pressed(...)` for single presses. */
  step(seconds: number, controllerFor: (slot: number) => Controller): void;
  /** Places everything `alpha` of the way from the previous step (0) to the newest (1). */
  draw(alpha: number): void;
  /** Clears the run when players return to the lobby. */
  clear(): void;
}

/** The menus and in-game display drawn over a game. */
export interface Screens {
  /** Called when the phase, the seats, or the number of controllers changes. */
  show(session: Session, connectedControllers: number): void;
  /** Called every frame; change the page only when a value changed. */
  update(): void;
}

/** Connects controllers, players, menus, timing, and drawing to one game. */
export class App {
  private readonly controllers = new Controllers(readGamepads);
  private readonly session = new Session();
  private readonly stepper = new Stepper();
  private readonly viewport: Viewport;
  private lastFrameTime = performance.now();
  private shownRevision = -1;
  private shownControllers = -1;
  private shownResolution = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly game: Game,
    private readonly screens: Screens,
  ) {
    this.viewport = new Viewport(root, (aspect) => game.resize(aspect));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.session.pause();
      }
    });
    window.steamMenu?.onOpen(() => this.session.pause());
  }

  start(): void {
    requestAnimationFrame(this.frame);
  }

  private readonly frame = (time: number): void => {
    const elapsedMs = Math.max(0, time - this.lastFrameTime);
    this.lastFrameTime = time;

    this.controllers.read(time);
    this.updateSession(time);
    if (this.session.phase === "playing") {
      this.stepper.advance(elapsedMs / 1000, this.step);
      if (this.game.over) {
        this.session.finishRun(time);
      }
    } else {
      this.controllers.clearPresses();
    }

    this.game.draw(this.stepper.alpha);
    this.showScreens();
    this.viewport.draw(this.game.scene, this.game.camera, elapsedMs);
    requestAnimationFrame(this.frame);
  };

  private readonly step = (): boolean => {
    this.game.step(STEP_SECONDS, this.controllerFor);
    this.controllers.clearPresses();
    return !this.game.over;
  };

  private readonly controllerFor = (slot: number): Controller => {
    const id = this.session.seats.find((seat) => seat.slot === slot)?.controllerId;
    return (id === undefined ? undefined : this.controllers.get(id)) ?? IDLE_CONTROLLER;
  };

  private updateSession(time: number): void {
    const phase = this.session.phase;
    const event = this.session.update(this.controllers.active, time);
    if (event === "runStarted") {
      this.stepper.reset();
      this.game.start(this.session.seats.map(({ slot }) => slot));
    } else if (event === "lobbyOpened") {
      this.game.clear();
    }
    if (this.session.phase !== phase) {
      // The press that changed screens must not also act in the game.
      this.controllers.clearPresses();
    }
  }

  private showScreens(): void {
    const { revision } = this.session;
    const { connectedCount } = this.controllers;
    if (revision !== this.shownRevision || connectedCount !== this.shownControllers) {
      this.shownRevision = revision;
      this.shownControllers = connectedCount;
      // scripts/play-test.mjs reads these.
      this.root.dataset.phase = this.session.phase;
      this.root.dataset.players = String(this.session.seats.length);
      this.screens.show(this.session, connectedCount);
    }
    const { resolutionScale } = this.viewport;
    if (resolutionScale !== this.shownResolution) {
      this.shownResolution = resolutionScale;
      this.root.dataset.resolution = String(resolutionScale);
    }
    this.screens.update();
  }
}
