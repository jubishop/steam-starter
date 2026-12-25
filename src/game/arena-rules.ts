import type { Controller } from "../engine/controllers";
import { clamp, type Vec2 } from "../engine/math";
import data from "./data/game.json";

const AIM_THRESHOLD = 0.15;
const MUZZLE_DISTANCE = 0.85;
const START_SPACING = 2.4;
const SPAWN_PADDING = 1.4;
const FIRST_SPAWN_SECONDS = 0.5;

interface Mover {
  position: Vec2;
  /** Where it was one step earlier, so drawing can fill in between steps. */
  previous: Vec2;
}

export interface Player extends Mover {
  aim: Vec2;
  fireCooldown: number;
  health: number;
  invulnerability: number;
  readonly slot: number;
}

export interface Enemy extends Mover {
  health: number;
  speed: number;
  readonly turn: number;
}

export interface Bullet extends Mover {
  life: number;
  readonly slot: number;
  readonly velocity: Vec2;
}

/** The sample's rules, separate from drawing, so tests can play it directly. */
export class ArenaRules {
  readonly players: Player[] = [];
  readonly enemies: Enemy[] = [];
  readonly bullets: Bullet[] = [];
  score = 0;
  wave = 1;
  private waveTime = 0;
  private spawnCooldown = FIRST_SPAWN_SECONDS;

  constructor(private readonly random: () => number = Math.random) {}

  get over(): boolean {
    return this.players.length > 0 && this.players.every((player) => player.health <= 0);
  }

  start(slots: readonly number[]): void {
    this.clear();
    for (const [order, slot] of slots.entries()) {
      const angle = -Math.PI / 2 + (order / slots.length) * Math.PI * 2;
      const spacing = slots.length === 1 ? 0 : START_SPACING;
      const position = { x: Math.cos(angle) * spacing, y: Math.sin(angle) * spacing };
      this.players.push({
        aim: { x: 1, y: 0 },
        fireCooldown: 0,
        health: data.player.maxHealth,
        invulnerability: 0,
        position,
        previous: { ...position },
        slot,
      });
    }
  }

  clear(): void {
    this.players.length = 0;
    this.enemies.length = 0;
    this.bullets.length = 0;
    this.score = 0;
    this.wave = 1;
    this.waveTime = 0;
    this.spawnCooldown = FIRST_SPAWN_SECONDS;
  }

  step(seconds: number, controllerFor: (slot: number) => Controller): void {
    rememberPositions(this.players);
    rememberPositions(this.enemies);
    rememberPositions(this.bullets);
    for (const player of this.players) {
      if (player.health > 0) {
        this.stepPlayer(player, controllerFor(player.slot), seconds);
      }
    }
    this.stepWave(seconds);
    this.stepEnemies(seconds);
    this.stepBullets(seconds);
    this.hitEnemies();
    this.hitPlayers();
  }

  private stepPlayer(player: Player, controller: Controller, seconds: number): void {
    const { height, width } = data.arena;
    const { radius, speed } = data.player;
    const { position } = player;
    position.x = clamp(position.x + controller.move.x * speed * seconds, radius - width / 2, width / 2 - radius);
    position.y = clamp(position.y + controller.move.y * speed * seconds, radius - height / 2, height / 2 - radius);

    const aimLength = Math.hypot(controller.look.x, controller.look.y);
    if (aimLength > AIM_THRESHOLD) {
      player.aim.x = controller.look.x / aimLength;
      player.aim.y = controller.look.y / aimLength;
    }

    player.invulnerability = Math.max(0, player.invulnerability - seconds);
    player.fireCooldown = Math.max(0, player.fireCooldown - seconds);
    const shooting = controller.held("rt") || controller.held("a");
    if (shooting && player.fireCooldown === 0 && this.bullets.length < data.weapon.maxBullets) {
      player.fireCooldown = data.weapon.fireInterval;
      this.shoot(player);
    }
  }

  private shoot({ aim, position, slot }: Player): void {
    const muzzle = { x: position.x + aim.x * MUZZLE_DISTANCE, y: position.y + aim.y * MUZZLE_DISTANCE };
    this.bullets.push({
      life: data.weapon.lifetime,
      position: muzzle,
      previous: { ...muzzle },
      slot,
      velocity: { x: aim.x * data.weapon.bulletSpeed, y: aim.y * data.weapon.bulletSpeed },
    });
  }

  private stepWave(seconds: number): void {
    this.waveTime += seconds;
    if (this.waveTime >= this.waveData().duration) {
      this.waveTime -= this.waveData().duration;
      this.wave += 1;
    }
    this.spawnCooldown -= seconds;
    if (this.spawnCooldown <= 0 && this.enemies.length < data.enemy.maxEnemies) {
      this.spawnCooldown = this.waveData().spawnInterval / this.difficulty();
      this.spawnEnemy();
    }
  }

  private spawnEnemy(): void {
    const { height, width } = data.arena;
    const side = this.random() < 0.5 ? -1 : 1;
    const along = this.random() - 0.5;
    const position =
      this.random() < 0.5
        ? { x: side * (width / 2 + SPAWN_PADDING), y: along * height }
        : { x: along * width, y: side * (height / 2 + SPAWN_PADDING) };
    const wave = this.waveData();
    this.enemies.push({
      health: wave.health + Math.floor((this.difficulty() - 1) * 2),
      position,
      previous: { ...position },
      speed: wave.speed * Math.min(this.difficulty(), 1.8),
      turn: this.random() * Math.PI,
    });
  }

  private stepEnemies(seconds: number): void {
    for (const enemy of this.enemies) {
      let target: Player | undefined;
      let nearest = Number.POSITIVE_INFINITY;
      for (const player of this.players) {
        const distance = player.health > 0 ? distanceBetween(player, enemy) : Number.POSITIVE_INFINITY;
        if (distance < nearest) {
          target = player;
          nearest = distance;
        }
      }
      if (target && nearest > 0) {
        const travel = Math.min(enemy.speed * seconds, nearest) / nearest;
        enemy.position.x += (target.position.x - enemy.position.x) * travel;
        enemy.position.y += (target.position.y - enemy.position.y) * travel;
      }
    }
  }

  private stepBullets(seconds: number): void {
    for (const bullet of this.bullets) {
      bullet.position.x += bullet.velocity.x * seconds;
      bullet.position.y += bullet.velocity.y * seconds;
      bullet.life -= seconds;
    }
    removeWhere(this.bullets, (bullet) => bullet.life <= 0);
  }

  private hitEnemies(): void {
    const reach = data.weapon.bulletRadius + data.enemy.radius;
    removeWhere(this.bullets, (bullet) => {
      const enemy = this.enemies.find(
        (candidate) => candidate.health > 0 && distanceBetween(candidate, bullet) <= reach,
      );
      if (!enemy) {
        return false;
      }
      enemy.health -= data.weapon.damage;
      if (enemy.health <= 0) {
        this.score += data.enemy.score * this.wave;
      }
      return true;
    });
    removeWhere(this.enemies, (enemy) => enemy.health <= 0);
  }

  private hitPlayers(): void {
    const reach = data.player.radius + data.enemy.radius;
    removeWhere(this.enemies, (enemy) => {
      const player = this.players.find(
        (candidate) =>
          candidate.health > 0 && candidate.invulnerability === 0 && distanceBetween(candidate, enemy) <= reach,
      );
      if (!player) {
        return false;
      }
      player.health = Math.max(0, player.health - data.enemy.contactDamage);
      player.invulnerability = data.player.invulnerabilitySeconds;
      return true;
    });
  }

  private waveData(): (typeof data.waves)[number] {
    const wave = data.waves[Math.min(this.wave, data.waves.length) - 1];
    if (!wave) {
      throw new Error("src/game/data/game.json needs at least one wave.");
    }
    return wave;
  }

  /** Rises slowly once every wave in the data has been played. */
  private difficulty(): number {
    return 1 + Math.max(0, this.wave - data.waves.length) * 0.12;
  }
}

function rememberPositions(movers: readonly Mover[]): void {
  for (const { position, previous } of movers) {
    previous.x = position.x;
    previous.y = position.y;
  }
}

function distanceBetween(first: Mover, second: Mover): number {
  return Math.hypot(first.position.x - second.position.x, first.position.y - second.position.y);
}

/** Removes matching items in place, so nothing is allocated while playing. */
function removeWhere<Item>(items: Item[], matches: (item: Item) => boolean): void {
  let kept = 0;
  for (const item of items) {
    if (!matches(item)) {
      items[kept] = item;
      kept += 1;
    }
  }
  items.length = kept;
}
