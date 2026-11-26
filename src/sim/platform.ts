/**
 * A moving platform. It glides back and forth between two points and is
 * solid only from above, like a plank.
 */
export interface Platform {
  /** Top-left corner now, in world pixels. */
  x: number;
  y: number;
  readonly w: number;
  readonly h: number;
  /** How far it moved this step; riders are carried by this. */
  dx: number;
  dy: number;
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  /** Frames for a full there-and-back trip. */
  readonly period: number;
  readonly phase: number;
}

export interface PlatformDef {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  w: number;
  period: number;
  phase?: number;
}

export const PLATFORM_H = 6;

function positionAt(def: { ax: number; ay: number; bx: number; by: number; period: number; phase: number }, tick: number): [number, number] {
  // Cosine easing: slows smoothly at each end.
  const u = (1 - Math.cos((2 * Math.PI * (tick + def.phase)) / def.period)) / 2;
  return [def.ax + (def.bx - def.ax) * u, def.ay + (def.by - def.ay) * u];
}

export function createPlatform(def: PlatformDef, tick = 0): Platform {
  if (!(def.period > 0)) throw new Error('Platform period must be positive');
  const phase = def.phase ?? 0;
  const [x, y] = positionAt({ ...def, phase }, tick);
  return { x, y, w: def.w, h: PLATFORM_H, dx: 0, dy: 0, ax: def.ax, ay: def.ay, bx: def.bx, by: def.by, period: def.period, phase };
}

export function stepPlatform(p: Platform, tick: number): void {
  const [x, y] = positionAt(p, tick);
  p.dx = x - p.x;
  p.dy = y - p.y;
  p.x = x;
  p.y = y;
}
