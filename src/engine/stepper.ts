/** Game rules always advance by this many seconds, so they behave the same on every screen. */
export const STEP_SECONDS = 1 / 60;

// After a long stall, such as a hidden browser tab, skip ahead instead of catching up.
const MAX_FRAME_SECONDS = 0.1;

/**
 * Turns uneven screen refreshes into fixed game steps. A refresh rarely lines
 * up with a step, so draw between the last two steps using `alpha`; drawing
 * only the newest one looks jerky even at 60 FPS.
 */
export class Stepper {
  /** How far to draw from the previous step (0) to the newest (1). */
  alpha = 1;
  private pending = 0;

  /** Runs `step` as often as needed, stopping early once it returns false. */
  advance(elapsedSeconds: number, step: () => boolean): void {
    this.pending += Math.min(elapsedSeconds, MAX_FRAME_SECONDS);
    while (this.pending >= STEP_SECONDS) {
      this.pending -= STEP_SECONDS;
      if (!step()) {
        this.pending = 0;
        this.alpha = 1;
        return;
      }
    }
    this.alpha = this.pending / STEP_SECONDS;
  }

  reset(): void {
    this.pending = 0;
    this.alpha = 1;
  }
}
