import { TILE } from './constants.ts';
import type { Grid } from './grid.ts';

/** Anything with a box that walks and falls: used by the mobs. */
export interface Body {
  x: number;
  y: number;
  readonly w: number;
  readonly h: number;
  vx: number;
  vy: number;
  onGround: boolean;
}

export interface MoveResult {
  /** -1 or 1 if a wall stopped sideways movement this step, else 0. */
  hitWall: -1 | 0 | 1;
  landed: boolean;
}

function firstTile(min: number): number {
  return Math.floor(min / TILE);
}

function lastTile(max: number): number {
  return Math.ceil(max / TILE) - 1;
}

/**
 * Move a body one step with gravity: sideways first, then vertically,
 * stopping at solid tiles. Planks catch feet that were above them.
 * Speeds must stay below one tile per step.
 */
export function moveBody(b: Body, grid: Grid, gravity: number, maxFall: number): MoveResult {
  const result: MoveResult = { hitWall: 0, landed: false };

  if (b.vx !== 0) {
    const nx = b.x + b.vx;
    const right = b.vx > 0;
    const tx = right ? lastTile(nx + b.w) : firstTile(nx);
    const ty0 = firstTile(b.y);
    const ty1 = lastTile(b.y + b.h);
    let blocked = false;
    for (let ty = ty0; ty <= ty1; ty++) {
      if (grid.isSolid(tx, ty)) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      b.x = right ? tx * TILE - b.w : (tx + 1) * TILE;
      b.vx = 0;
      result.hitWall = right ? 1 : -1;
    } else {
      b.x = nx;
    }
  }

  b.vy = Math.min(maxFall, b.vy + gravity);
  const prevBottom = b.y + b.h;
  const ny = b.y + b.vy;
  const tx0 = firstTile(b.x);
  const tx1 = lastTile(b.x + b.w);

  if (b.vy >= 0) {
    const ty = lastTile(ny + b.h);
    const top = ty * TILE;
    for (let tx = tx0; tx <= tx1; tx++) {
      if (grid.isSolid(tx, ty) || (grid.isOneWay(tx, ty) && prevBottom <= top + 0.001)) {
        result.landed = !b.onGround;
        b.y = top - b.h;
        b.vy = 0;
        b.onGround = true;
        return result;
      }
    }
    b.y = ny;
    b.onGround = false;
    return result;
  }

  const ty = firstTile(ny);
  for (let tx = tx0; tx <= tx1; tx++) {
    if (grid.isSolid(tx, ty)) {
      b.y = (ty + 1) * TILE;
      b.vy = 0;
      b.onGround = false;
      return result;
    }
  }
  b.y = ny;
  b.onGround = false;
  return result;
}

/** True if nothing solid lies on the straight line between two points. */
export function lineClear(grid: Grid, x0: number, y0: number, x1: number, y1: number): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  for (let i = 1; i < steps; i++) {
    const x = x0 + (dx * i) / steps;
    const y = y0 + (dy * i) / steps;
    if (grid.isSolid(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
  }
  return true;
}

export function boxesOverlap(ax: number, ay: number, aw: number, ah: number, bx: number, by: number, bw: number, bh: number): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}
