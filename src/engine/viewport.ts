import * as THREE from "three";

import { ResolutionScaler } from "./resolution";

const MAX_PIXEL_RATIO = 1.5;

/** Owns the 3D canvas and keeps it filling the window at a resolution the computer can draw. */
export class Viewport {
  readonly renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: "high-performance",
  });
  private readonly scaler = new ResolutionScaler();

  constructor(
    parent: HTMLElement,
    private readonly onResize: (aspect: number) => void,
  ) {
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    parent.prepend(this.renderer.domElement);
    window.addEventListener("resize", this.resize);
    this.resize();
  }

  get resolutionScale(): number {
    return this.scaler.scale;
  }

  draw(scene: THREE.Scene, camera: THREE.Camera, frameMs: number): void {
    if (this.scaler.sample(frameMs)) {
      this.applyPixelRatio();
    }
    this.renderer.render(scene, camera);
  }

  private readonly resize = (): void => {
    const height = Math.max(window.innerHeight, 1);
    this.applyPixelRatio();
    this.renderer.setSize(window.innerWidth, height, false);
    this.onResize(window.innerWidth / height);
  };

  private applyPixelRatio(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) * this.scaler.scale);
  }
}
