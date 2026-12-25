import { describe, expect, it } from "vitest";

import { Controller, IDLE_CONTROLLER } from "../engine/controllers";
import { STEP_SECONDS } from "../engine/stepper";
import { fakeGamepad } from "../engine/testing";
import { ArenaRules } from "./arena-rules";
import data from "./data/game.json";

function controllerWith(options: Parameters<typeof fakeGamepad>[1]): Controller {
  const controller = new Controller("test");
  controller.update(fakeGamepad(0, options));
  return controller;
}

function play(rules: ArenaRules, seconds: number, controller = IDLE_CONTROLLER): void {
  for (let step = 0; step < seconds / STEP_SECONDS && !rules.over; step += 1) {
    rules.step(STEP_SECONDS, () => controller);
  }
}

/** Always spawns enemies at the middle of the left wall. */
const fromTheLeft = (): number => 0.499;

describe("ArenaRules", () => {
  it("gives every player their own start position", () => {
    const rules = new ArenaRules();
    rules.start([0, 1, 3]);
    expect(rules.players.map(({ slot }) => slot)).toEqual([0, 1, 3]);
    expect(new Set(rules.players.map(({ position }) => `${position.x},${position.y}`)).size).toBe(3);
  });

  it("moves players at the speed in the data file and keeps them inside the walls", () => {
    const rules = new ArenaRules(fromTheLeft);
    rules.start([0]);
    const right = controllerWith({ axes: [1, 0, 0, 0] });
    play(rules, 0.5, right);
    expect(rules.players[0]?.position.x).toBeCloseTo(data.player.speed / 2, 1);
    play(rules, 10, right);
    expect(rules.players[0]?.position.x).toBeCloseTo(data.arena.width / 2 - data.player.radius);
  });

  it("scores when an aimed shot destroys an enemy", () => {
    const rules = new ArenaRules(fromTheLeft);
    rules.start([0]);
    play(rules, 6, controllerWith({ axes: [0, 0, -1, 0], held: ["rt"] }));
    expect(rules.score).toBeGreaterThanOrEqual(data.enemy.score);
    expect(rules.players[0]?.health).toBe(data.player.maxHealth);
  });

  it("ends the run once every player is down", () => {
    const rules = new ArenaRules(fromTheLeft);
    rules.start([0, 1]);
    expect(rules.over).toBe(false);
    play(rules, 300);
    expect(rules.over).toBe(true);
    expect(rules.players.every(({ health }) => health === 0)).toBe(true);
  });

  it("moves on to the next wave and never exceeds the enemy limit", () => {
    const rules = new ArenaRules(fromTheLeft);
    rules.start([0]);
    const [player] = rules.players;
    for (let step = 0; step < 100 / STEP_SECONDS; step += 1) {
      if (player) {
        player.health = data.player.maxHealth;
      }
      rules.step(STEP_SECONDS, () => IDLE_CONTROLLER);
      expect(rules.enemies.length).toBeLessThanOrEqual(data.enemy.maxEnemies);
    }
    expect(rules.wave).toBeGreaterThan(data.waves.length);
  });

  it("clears everything between runs", () => {
    const rules = new ArenaRules(fromTheLeft);
    rules.start([0]);
    play(rules, 5, controllerWith({ held: ["rt"] }));
    rules.clear();
    expect([rules.players, rules.enemies, rules.bullets].flat()).toEqual([]);
    expect(rules.score).toBe(0);
    expect(rules.over).toBe(false);
  });
});
