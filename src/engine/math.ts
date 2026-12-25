export interface Vec2 {
  x: number;
  y: number;
}

export function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function lerp(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** Writes a stick position into `target`, ignoring drift near the center and rescaling the rest to 0–1. */
export function applyStickDeadzone(target: Vec2, x: number, y: number, deadzone: number): void {
  const magnitude = Math.hypot(x, y);
  if (magnitude <= deadzone) {
    target.x = 0;
    target.y = 0;
    return;
  }
  const scale = clamp((magnitude - deadzone) / (1 - deadzone), 0, 1) / magnitude;
  target.x = x * scale;
  target.y = y * scale;
}
