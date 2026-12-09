export interface SpringOpts {
  stiffness: number;
  damping: number;
}

const MAX_SUBSTEP_SEC = 1 / 240;

/**
 * Sub-stepped damped 1D harmonic spring (unconditionally stable even at high stiffness).
 */
export class Spring1D {
  x: number;
  v = 0;
  target: number;
  stiffness: number;
  damping: number;

  constructor(initial: number, opts: SpringOpts) {
    this.x = initial;
    this.target = initial;
    this.stiffness = opts.stiffness;
    this.damping = opts.damping;
  }

  snap(val: number): void {
    this.x = val;
    this.target = val;
    this.v = 0;
  }

  step(dt: number): number {
    if (!Number.isFinite(this.x) || !Number.isFinite(this.v)) {
      this.snap(this.target);
      return this.x;
    }

    let remaining = Math.min(0.05, Math.max(0, dt));
    while (remaining > 1e-6) {
      const h = Math.min(MAX_SUBSTEP_SEC, remaining);
      const force = (this.target - this.x) * this.stiffness;
      const accel = force - this.v * this.damping;
      this.v += accel * h;
      this.x += this.v * h;
      remaining -= h;
    }

    if (!Number.isFinite(this.x) || !Number.isFinite(this.v)) {
      this.snap(this.target);
    }
    return this.x;
  }
}

export type MoveSpeed = 'fast' | 'normal' | 'smooth' | 'off';

const SPEED_MULT: Record<MoveSpeed, number> = {
  fast: 0.68,
  normal: 1.0,
  smooth: 1.32,
  off: 0,
};

export function easeOutPower(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3.2);
}

export function calcMoveDurationSec(
  distSq: number,
  isKnight: boolean,
  speed: MoveSpeed
): number {
  const mult = SPEED_MULT[speed];
  if (mult <= 0) return 0;
  const baseMs = Math.min(185, Math.max(108, 92 + 28 * Math.sqrt(Math.max(1, distSq))));
  const totalMs = (baseMs + (isKnight ? 20 : 0)) * mult;
  return totalMs / 1000;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
