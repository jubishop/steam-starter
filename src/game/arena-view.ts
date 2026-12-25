import * as THREE from "three";

import { lerp } from "../engine/math";
import type { ArenaRules, Player } from "./arena-rules";
import data from "./data/game.json";

export const PLAYER_COLORS = [0x69e6ff, 0xffc857, 0x70e38a, 0xc58cff] as const;

const FIELD_OF_VIEW = 36;
const CAMERA_DIRECTION = new THREE.Vector3(0, 1, 0.55).normalize();
const FRAMING_MARGIN = 1.08;
const HURT_GLOW = 0x9a2636;
const NORMAL_GLOW = 0x071b20;

/** Draws the sample arena. Moving things are placed between their last two steps, so motion stays even. */
export class ArenaView {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 16 / 9, 1, 200);
  private readonly players: { body: THREE.MeshStandardMaterial; object: THREE.Group }[];
  private readonly enemies: THREE.InstancedMesh;
  private readonly bullets: THREE.InstancedMesh;
  private readonly helper = new THREE.Object3D();
  private readonly color = new THREE.Color();

  constructor() {
    this.scene.background = new THREE.Color(0x08090d);
    this.addArena();
    this.addLights();
    this.players = PLAYER_COLORS.map((color) => this.addPlayer(color));
    this.enemies = this.addInstances(
      new THREE.CylinderGeometry(data.enemy.radius, data.enemy.radius * 0.7, 0.9, 9),
      new THREE.MeshStandardMaterial({ color: 0xbd263d, emissive: 0x35070e, roughness: 0.55 }),
      data.enemy.maxEnemies,
    );
    this.enemies.castShadow = true;
    this.bullets = this.addInstances(
      new THREE.SphereGeometry(data.weapon.bulletRadius, 8, 6),
      new THREE.MeshBasicMaterial(),
      data.weapon.maxBullets,
    );
  }

  /** Moves the camera back until the whole arena fits, whatever the window's shape. */
  resize(aspect: number): void {
    const halfFieldOfView = THREE.MathUtils.degToRad(FIELD_OF_VIEW / 2);
    const nearestEdge = (data.arena.height / 2) * CAMERA_DIRECTION.z;
    const forHeight = data.arena.height / 2 / Math.tan(halfFieldOfView);
    const forWidth = data.arena.width / 2 / (Math.tan(halfFieldOfView) * aspect);
    const distance = Math.max(forHeight, forWidth) * FRAMING_MARGIN + nearestEdge;
    this.camera.position.copy(CAMERA_DIRECTION).multiplyScalar(distance);
    this.camera.lookAt(0, 0, 0);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  draw(rules: ArenaRules, alpha: number): void {
    for (const [slot, view] of this.players.entries()) {
      const player = rules.players.find((candidate) => candidate.slot === slot);
      view.object.visible = player !== undefined && player.health > 0;
      if (player) {
        this.placePlayer(view, player, alpha);
      }
    }

    this.enemies.count = rules.enemies.length;
    for (const [index, enemy] of rules.enemies.entries()) {
      this.place(enemy, alpha, 0.45, enemy.turn);
      this.enemies.setMatrixAt(index, this.helper.matrix);
    }
    this.enemies.instanceMatrix.needsUpdate = true;

    this.bullets.count = rules.bullets.length;
    for (const [index, bullet] of rules.bullets.entries()) {
      this.place(bullet, alpha, 0.5, 0);
      this.bullets.setMatrixAt(index, this.helper.matrix);
      this.bullets.setColorAt(index, this.color.setHex(PLAYER_COLORS[bullet.slot] ?? PLAYER_COLORS[0]));
    }
    this.bullets.instanceMatrix.needsUpdate = true;
    if (this.bullets.instanceColor) {
      this.bullets.instanceColor.needsUpdate = true;
    }
  }

  private placePlayer(view: (typeof this.players)[number], player: Player, alpha: number): void {
    view.object.position.set(
      lerp(player.previous.x, player.position.x, alpha),
      0,
      lerp(player.previous.y, player.position.y, alpha),
    );
    view.object.rotation.y = -Math.atan2(player.aim.y, player.aim.x);
    const flashing = player.invulnerability > 0 && Math.floor(player.invulnerability * 20) % 2 === 0;
    view.body.emissive.setHex(flashing ? HURT_GLOW : NORMAL_GLOW);
  }

  private place(
    { position, previous }: { position: { x: number; y: number }; previous: { x: number; y: number } },
    alpha: number,
    height: number,
    turn: number,
  ): void {
    this.helper.position.set(lerp(previous.x, position.x, alpha), height, lerp(previous.y, position.y, alpha));
    this.helper.rotation.y = turn;
    this.helper.updateMatrix();
  }

  private addArena(): void {
    const { height, width } = data.arena;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshStandardMaterial({ color: 0x181b22, roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const grid = new THREE.GridHelper(width, 40, 0x39131a, 0x24262e);
    grid.position.y = 0.015;
    grid.scale.z = height / width;
    this.scene.add(grid);

    const wall = new THREE.MeshStandardMaterial({ color: 0x6e1724, roughness: 0.7 });
    for (const side of [-1, 1]) {
      const long = new THREE.Mesh(new THREE.BoxGeometry(width + 0.6, 0.5, 0.3), wall);
      long.position.set(0, 0.25, side * (height / 2 + 0.15));
      const short = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.5, height), wall);
      short.position.set(side * (width / 2 + 0.15), 0.25, 0);
      this.scene.add(long, short);
    }
  }

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xb9d9ff, 0x4a0712, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 2.5);
    sun.position.set(-8, 18, -6);
    sun.castShadow = true;
    // One small shadow map covering the whole arena stays cheap on weak graphics chips.
    sun.shadow.mapSize.set(1024, 1024);
    const reach = Math.hypot(data.arena.width, data.arena.height) / 2;
    Object.assign(sun.shadow.camera, { bottom: -reach, far: 60, left: -reach, right: reach, top: reach });
    this.scene.add(sun);
  }

  private addPlayer(color: number): (typeof this.players)[number] {
    const { radius } = data.player;
    const body = new THREE.MeshStandardMaterial({ color, emissive: NORMAL_GLOW, roughness: 0.45 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius, 0.7, 20), body);
    base.position.y = 0.35;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.6, 20, 10), body);
    dome.position.y = 0.7;
    const barrel = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.2, 0.2),
      new THREE.MeshStandardMaterial({ color: 0xf2f7fa, emissive: 0x25292c }),
    );
    barrel.position.set(0.72, 0.5, 0);

    const object = new THREE.Group();
    for (const part of [base, dome, barrel]) {
      part.castShadow = true;
      object.add(part);
    }
    this.scene.add(object);
    return { body, object };
  }

  private addInstances(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    maximum: number,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, maximum);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Instances move every frame, so a bounding sphere cached from an earlier frame would hide some.
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }
}
