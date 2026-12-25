const MIN_SCALE = 0.5;
const SCALE_STEP = 0.125;
const FRAMES_PER_CHECK = 45;
const SLOW_FRAME_MS = 22;
const FIRST_RAISE_AFTER_CHECKS = 8;
/** Longer gaps are stalls, such as a hidden browser tab, not slow drawing. */
const STALL_MS = 250;

/**
 * Lowers the 3D resolution when a weak graphics chip can't keep up, and tries
 * raising it again later. Menus and text stay sharp because they aren't drawn in 3D.
 */
export class ResolutionScaler {
  scale = 1;
  private readonly frames: number[] = [];
  private raiseAfterChecks = FIRST_RAISE_AFTER_CHECKS;
  private smoothChecks = 0;
  private slowMsAtFullScale = 0;
  private stopped = false;

  /** Records one frame's duration and returns whether `scale` changed. */
  sample(frameMs: number): boolean {
    if (this.stopped || frameMs > STALL_MS) {
      return false;
    }
    this.frames.push(frameMs);
    if (this.frames.length < FRAMES_PER_CHECK) {
      return false;
    }
    const typicalMs = this.frames.sort((a, b) => a - b)[FRAMES_PER_CHECK >> 1] ?? 0;
    this.frames.length = 0;
    return typicalMs > SLOW_FRAME_MS ? this.lower(typicalMs) : this.raise();
  }

  private lower(typicalMs: number): boolean {
    this.smoothChecks = 0;
    if (this.scale === 1) {
      this.slowMsAtFullScale = typicalMs;
    }
    if (this.scale > MIN_SCALE) {
      // Each failed raise doubles the wait, so the picture doesn't keep changing.
      this.raiseAfterChecks *= 2;
      this.scale -= SCALE_STEP;
      return true;
    }
    if (typicalMs > this.slowMsAtFullScale * 0.9) {
      // Fewer pixels didn't help, so the processor is the limit: give the sharpness back.
      this.stopped = true;
      this.scale = 1;
      return true;
    }
    return false;
  }

  private raise(): boolean {
    if (this.scale === 1) {
      return false;
    }
    this.smoothChecks += 1;
    if (this.smoothChecks < this.raiseAfterChecks) {
      return false;
    }
    this.smoothChecks = 0;
    this.scale += SCALE_STEP;
    return true;
  }
}
