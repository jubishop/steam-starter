import type { Game } from "../engine/app";
import type { Controller } from "../engine/controllers";
import { ArenaRules } from "./arena-rules";
import { ArenaView } from "./arena-view";

/** The disposable sample: joins its rules to its view for the engine. */
export class ArenaGame implements Game {
  readonly rules = new ArenaRules();
  private readonly view = new ArenaView();
  readonly camera = this.view.camera;
  readonly scene = this.view.scene;

  get over(): boolean {
    return this.rules.over;
  }

  resize(aspect: number): void {
    this.view.resize(aspect);
  }

  start(slots: readonly number[]): void {
    this.rules.start(slots);
  }

  step(seconds: number, controllerFor: (slot: number) => Controller): void {
    this.rules.step(seconds, controllerFor);
  }

  draw(alpha: number): void {
    this.view.draw(this.rules, alpha);
  }

  clear(): void {
    this.rules.clear();
  }
}
