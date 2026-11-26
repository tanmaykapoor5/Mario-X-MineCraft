import { PLAYER_H, TILE } from '../src/sim/constants.ts';
import { Grid, Tile } from '../src/sim/grid.ts';
import { createPlayer, NO_INPUT, stepPlayer, type Player, type PlayerInput } from '../src/sim/player.ts';

export function input(partial: Partial<PlayerInput> = {}): PlayerInput {
  return { ...NO_INPUT, ...partial };
}

/** A flat world: `w` x `h` tiles with solid ground from row `groundTy` down. */
export function flatWorld(w = 60, h = 18, groundTy = 16): Grid {
  const g = new Grid(w, h);
  for (let y = groundTy; y < h; y++) for (let x = 0; x < w; x++) g.set(x, y, Tile.GROUND);
  return g;
}

/** A player standing on the ground row `groundTy` at tile column `tx`, already settled. */
export function standingPlayer(grid: Grid, tx: number, groundTy = 16): Player {
  const p = createPlayer(tx * TILE + 2, groundTy * TILE - PLAYER_H);
  stepPlayer(p, input(), grid);
  return p;
}

export function run(p: Player, grid: Grid, frames: number, inp: PlayerInput, each?: (p: Player, frame: number) => void): void {
  for (let i = 0; i < frames; i++) {
    stepPlayer(p, i === 0 ? inp : { ...inp, jumpPressed: false }, grid);
    each?.(p, i);
  }
}

/** Deterministic pseudo-random numbers for fuzz tests. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
