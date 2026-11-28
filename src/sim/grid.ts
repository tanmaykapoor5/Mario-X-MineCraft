import { TILE } from './constants.ts';

export const Tile = {
  EMPTY: 0,
  GROUND: 1, // terrain; cannot be mined
  BRICK: 2, // mineable; bounces when hit from below
  BLOCK: 3, // steel; cannot be mined
  PLATFORM: 4, // one-way plank: solid only from above
  SOIL: 5, // loose dirt; quick to mine
  STONE: 6, // slow to mine
  CRATE: 7, // the block the player places
  PRIZE: 8, // gives something when hit from below
  USED: 9, // an emptied prize block
  PIPE: 10, // upright tunnel tube
  COIN: 11, // not solid; collected on touch
  PIPE_H: 12, // sideways tunnel tube
  SPIKE: 13, // not solid; hurts on touch
  LAVA: 14, // not solid; deadly
  TNT: 15, // solid; explodes a moment after fire touches it
  ORE: 16, // glinting rock; something is buried in it, found by mining it
} as const;
export type TileId = (typeof Tile)[keyof typeof Tile];

const TILE_COUNT = 17;
const SOLID = new Uint8Array(TILE_COUNT);
for (const id of [Tile.GROUND, Tile.BRICK, Tile.BLOCK, Tile.SOIL, Tile.STONE, Tile.CRATE, Tile.PRIZE, Tile.USED, Tile.PIPE, Tile.PIPE_H, Tile.TNT, Tile.ORE]) {
  SOLID[id] = 1;
}

/** Frames of mining needed to break each tile; 0 means it cannot be mined. */
const MINE_FRAMES = new Uint8Array(TILE_COUNT);
MINE_FRAMES[Tile.CRATE] = 8;
MINE_FRAMES[Tile.TNT] = 10;
MINE_FRAMES[Tile.SOIL] = 12;
MINE_FRAMES[Tile.BRICK] = 22;
MINE_FRAMES[Tile.STONE] = 36;
MINE_FRAMES[Tile.ORE] = 20;

export function isSolidId(id: number): boolean {
  return SOLID[id] === 1;
}

export function mineFrames(id: number): number {
  return MINE_FRAMES[id] ?? 0;
}

/**
 * The level as one byte per cell. Mining and placing are single writes here;
 * the renderer listens through `onChange` and `onReset`.
 */
export class Grid {
  readonly w: number;
  readonly h: number;
  readonly cells: Uint8Array;
  onChange: ((tx: number, ty: number, id: number) => void) | null = null;
  onReset: (() => void) | null = null;

  constructor(w: number, h: number) {
    if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0) {
      throw new Error(`Grid size must be positive integers, got ${w}x${h}`);
    }
    this.w = w;
    this.h = h;
    this.cells = new Uint8Array(w * h);
  }

  get pixelWidth(): number {
    return this.w * TILE;
  }

  get pixelHeight(): number {
    return this.h * TILE;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.w && ty < this.h;
  }

  index(tx: number, ty: number): number {
    return ty * this.w + tx;
  }

  get(tx: number, ty: number): number {
    return this.inBounds(tx, ty) ? this.cells[ty * this.w + tx]! : Tile.EMPTY;
  }

  set(tx: number, ty: number, id: number): void {
    if (!this.inBounds(tx, ty)) return;
    const i = ty * this.w + tx;
    if (this.cells[i] === id) return;
    this.cells[i] = id;
    this.onChange?.(tx, ty, id);
  }

  /** Copy of every cell, for checkpoints. */
  snapshot(): Uint8Array {
    return this.cells.slice();
  }

  /** Put back a snapshot taken from this grid. */
  restore(cells: Uint8Array): void {
    if (cells.length !== this.cells.length) throw new Error('Snapshot does not match this grid');
    this.cells.set(cells);
    this.onReset?.();
  }

  /**
   * Solid from every side. The left and right edges of the world are walls,
   * and so is the top, so nothing can be climbed over by going off the top
   * of the map. Below the bottom is open (pits).
   */
  isSolid(tx: number, ty: number): boolean {
    if (tx < 0 || tx >= this.w || ty < 0) return true;
    if (ty >= this.h) return false;
    return SOLID[this.cells[ty * this.w + tx]!] === 1;
  }

  isOneWay(tx: number, ty: number): boolean {
    return this.get(tx, ty) === Tile.PLATFORM;
  }

  /** True if the axis-aligned box overlaps any fully solid tile. */
  boxHitsSolid(x: number, y: number, w: number, h: number): boolean {
    const tx0 = Math.floor(x / TILE);
    const tx1 = Math.ceil((x + w) / TILE) - 1;
    const ty0 = Math.floor(y / TILE);
    const ty1 = Math.ceil((y + h) / TILE) - 1;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (this.isSolid(tx, ty)) return true;
      }
    }
    return false;
  }
}
