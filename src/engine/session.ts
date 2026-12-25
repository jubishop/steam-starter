import type { Controller } from "./controllers";

export const MAX_PLAYERS = 4;

/** Players often mash A as a run ends, so the results ignore presses for this long. */
export const RESULTS_DELAY_MS = 800;

export type Phase = "lobby" | "paused" | "playing" | "results";
export type SessionEvent = "lobbyOpened" | "runStarted" | null;

export interface Seat {
  connected: boolean;
  controllerId: string;
  /** 0–3. A player keeps this number, and so their color, until they leave. */
  readonly slot: number;
}

/** Decides who is playing and which screen is showing. It knows nothing about the game itself. */
export class Session {
  phase: Phase = "lobby";
  /** Rises whenever a screen needs redrawing. */
  revision = 0;
  private readonly seatBySlot: (Seat | undefined)[] = [];
  private resultsAt = 0;

  get seats(): Seat[] {
    return this.seatBySlot.filter((seat): seat is Seat => seat !== undefined);
  }

  get missingSeats(): Seat[] {
    return this.seats.filter((seat) => !seat.connected);
  }

  update(controllers: readonly Controller[], now: number): SessionEvent {
    const dropped = this.trackConnections(controllers);
    switch (this.phase) {
      case "lobby":
        return this.updateLobby(controllers);
      case "playing":
        if (dropped || this.seatedPress(controllers, "start")) {
          this.setPhase("paused");
        }
        return null;
      case "paused":
        return this.updatePaused(controllers);
      case "results":
        return this.updateResults(controllers, now);
    }
  }

  pause(): void {
    if (this.phase === "playing") {
      this.setPhase("paused");
    }
  }

  finishRun(now: number): void {
    this.resultsAt = now;
    this.setPhase("results");
  }

  private updateLobby(controllers: readonly Controller[]): SessionEvent {
    for (const seat of this.missingSeats) {
      this.leave(seat);
    }
    let start = false;
    for (const controller of controllers) {
      const seat = this.seatOf(controller);
      if (controller.pressedThisFrame("start")) {
        start = (seat ?? this.join(controller)) !== undefined || start;
      } else if (controller.pressedThisFrame("a") && !seat) {
        this.join(controller);
      } else if (controller.pressedThisFrame("b") && seat) {
        this.leave(seat);
      }
    }
    return start ? this.startRun() : null;
  }

  private updatePaused(controllers: readonly Controller[]): SessionEvent {
    // A replacement, or the same controller reconnected under a new ID, takes the empty seat.
    for (const controller of controllers) {
      const [missing] = this.missingSeats;
      if (missing && !this.seatOf(controller) && controller.pressedThisFrame("a")) {
        missing.controllerId = controller.id;
        missing.connected = true;
        this.revision += 1;
        return null;
      }
    }
    if (this.seatedPress(controllers, "b") || (this.noOneSeated() && anyPress(controllers, "b"))) {
      return this.openLobby();
    }
    // Players still missing keep their seats, so reconnecting later puts them back in the run.
    if (this.seatedPress(controllers, "start")) {
      this.setPhase("playing");
    }
    return null;
  }

  private updateResults(controllers: readonly Controller[], now: number): SessionEvent {
    if (now - this.resultsAt < RESULTS_DELAY_MS) {
      return null;
    }
    if (anyPress(controllers, "b")) {
      return this.openLobby();
    }
    if (this.seatedPress(controllers, "a") || this.seatedPress(controllers, "start")) {
      for (const seat of this.missingSeats) {
        this.leave(seat);
      }
      return this.startRun();
    }
    return null;
  }

  private startRun(): SessionEvent {
    this.setPhase("playing");
    return "runStarted";
  }

  private openLobby(): SessionEvent {
    this.seatBySlot.length = 0;
    this.setPhase("lobby");
    return "lobbyOpened";
  }

  /** Returns whether a seated player's controller just disconnected. */
  private trackConnections(controllers: readonly Controller[]): boolean {
    let dropped = false;
    for (const seat of this.seats) {
      const connected = controllers.some(({ id }) => id === seat.controllerId);
      if (connected !== seat.connected) {
        seat.connected = connected;
        dropped ||= !connected;
        this.revision += 1;
      }
    }
    return dropped;
  }

  private join(controller: Controller): Seat | undefined {
    for (let slot = 0; slot < MAX_PLAYERS; slot += 1) {
      if (!this.seatBySlot[slot]) {
        const seat = { connected: true, controllerId: controller.id, slot };
        this.seatBySlot[slot] = seat;
        this.revision += 1;
        return seat;
      }
    }
    return undefined;
  }

  private leave(seat: Seat): void {
    this.seatBySlot[seat.slot] = undefined;
    this.revision += 1;
  }

  private seatOf(controller: Controller): Seat | undefined {
    return this.seats.find((seat) => seat.controllerId === controller.id);
  }

  private noOneSeated(): boolean {
    return this.seats.every((seat) => !seat.connected);
  }

  private seatedPress(controllers: readonly Controller[], button: "a" | "b" | "start"): boolean {
    return controllers.some((controller) => controller.pressedThisFrame(button) && this.seatOf(controller));
  }

  private setPhase(phase: Phase): void {
    this.phase = phase;
    this.revision += 1;
  }
}

function anyPress(controllers: readonly Controller[], button: "b"): boolean {
  return controllers.some((controller) => controller.pressedThisFrame(button));
}
