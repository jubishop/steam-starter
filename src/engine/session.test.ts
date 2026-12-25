import { beforeEach, describe, expect, it } from "vitest";

import { type Button, Controllers } from "./controllers";
import { RESULTS_DELAY_MS, Session, type SessionEvent } from "./session";
import { fakeGamepad } from "./testing";

let connected: Set<number>;
let held: Map<number, Button[]>;
let controllers: Controllers;
let session: Session;
let now: number;

function frame(elapsed = 16): SessionEvent {
  now += elapsed;
  controllers.read(now);
  return session.update(controllers.active, now);
}

function press(index: number, button: Button): SessionEvent {
  held.set(index, [button]);
  const event = frame();
  held.delete(index);
  frame();
  return event;
}

function slots(): string[] {
  return session.seats.map(({ controllerId, slot }) => `P${slot + 1}=pad${controllerId.split(":")[0]}`);
}

function startWith(...indexes: number[]): void {
  for (const index of indexes) {
    connected.add(index);
    press(index, "a");
  }
  press(indexes[0] ?? 0, "start");
}

beforeEach(() => {
  connected = new Set();
  held = new Map();
  now = 0;
  session = new Session();
  controllers = new Controllers(() =>
    [0, 1, 2, 3, 4].map((index) =>
      connected.has(index) ? fakeGamepad(index, { held: held.get(index) }) : null,
    ),
  );
});

describe("lobby", () => {
  it("seats each controller once and keeps player numbers when somebody leaves", () => {
    connected = new Set([0, 1, 2]);
    press(0, "a");
    press(0, "a");
    press(1, "a");
    expect(slots()).toEqual(["P1=pad0", "P2=pad1"]);
    press(0, "b");
    expect(slots()).toEqual(["P2=pad1"]);
    press(2, "a");
    expect(slots()).toEqual(["P1=pad2", "P2=pad1"]);
  });

  it("frees the seat of a controller that disconnects", () => {
    connected = new Set([0, 1]);
    press(0, "a");
    press(1, "a");
    connected.delete(0);
    frame();
    expect(slots()).toEqual(["P2=pad1"]);
  });

  it("lets Start join and begin in one press, for at most four players", () => {
    connected = new Set([0, 1, 2, 3, 4]);
    for (const index of [0, 1, 2, 4]) {
      press(index, "a");
    }
    expect(press(3, "a")).toBeNull();
    expect(session.seats).toHaveLength(4);
    expect(press(3, "start")).toBeNull();
    expect(press(0, "start")).toBe("runStarted");
    expect(session.phase).toBe("playing");
  });
});

describe("pausing", () => {
  it("pauses and continues with Start, only for seated players", () => {
    startWith(0);
    connected.add(1);
    press(1, "start");
    expect(session.phase).toBe("playing");
    press(0, "start");
    expect(session.phase).toBe("paused");
    press(0, "start");
    expect(session.phase).toBe("playing");
  });

  it("returns to an empty lobby with B", () => {
    startWith(0, 1);
    press(0, "start");
    expect(press(1, "b")).toBe("lobbyOpened");
    expect(session.phase).toBe("lobby");
    expect(session.seats).toEqual([]);
  });
});

describe("a controller disconnecting during a run", () => {
  it("pauses without handing the player to anybody else, and continues after it reconnects", () => {
    startWith(0, 1);
    connected.delete(0);
    frame();
    expect(session.phase).toBe("paused");
    expect(session.missingSeats.map(({ slot }) => slot)).toEqual([0]);
    expect(slots()).toEqual(["P1=pad0", "P2=pad1"]);
    connected.add(0);
    frame();
    expect(session.missingSeats).toEqual([]);
    press(0, "start");
    expect(session.phase).toBe("playing");
  });

  it("lets another controller take the empty seat with A", () => {
    startWith(0);
    connected.delete(0);
    connected.add(2);
    frame();
    press(2, "a");
    expect(slots()).toEqual(["P1=pad2"]);
    press(2, "start");
    expect(session.phase).toBe("playing");
  });

  it("lets the others continue, and the missing player return later", () => {
    startWith(0, 1);
    connected.delete(0);
    frame();
    press(1, "start");
    expect(session.phase).toBe("playing");
    connected.add(0);
    frame();
    expect(session.phase).toBe("playing");
    expect(session.missingSeats).toEqual([]);
  });

  it("lets any controller go back to the lobby when every player is gone", () => {
    startWith(0);
    connected.delete(0);
    connected.add(2);
    frame();
    expect(press(2, "b")).toBe("lobbyOpened");
  });
});

describe("results", () => {
  it("ignores button mashing as the run ends, then replays with the same players", () => {
    startWith(0, 1);
    session.finishRun(now);
    expect(press(0, "a")).toBeNull();
    expect(session.phase).toBe("results");
    frame(RESULTS_DELAY_MS);
    expect(press(0, "a")).toBe("runStarted");
    expect(slots()).toEqual(["P1=pad0", "P2=pad1"]);
  });

  it("replays without a player whose controller is gone", () => {
    startWith(0, 1);
    session.finishRun(now);
    connected.delete(0);
    frame(RESULTS_DELAY_MS);
    expect(press(1, "a")).toBe("runStarted");
    expect(slots()).toEqual(["P2=pad1"]);
  });
});
