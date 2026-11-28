import { PLAYER_H, PLAYER_W, TILE } from './constants.ts';
import type { EnemyDef, EnemyKind } from './enemy.ts';
import { Grid, Tile } from './grid.ts';
import type { PlatformDef } from './platform.ts';
import type { WeatherSpan } from './weather.ts';

/** How an area looks and sounds. */
export type Theme = 'sky' | 'cave' | 'night' | 'keep';

/** Scenery with no effect on play. */
export type DecorKind = 'bush' | 'flowers' | 'fence' | 'torch' | 'banner';

export interface DecorDef {
  kind: DecorKind;
  tx: number;
  /** Row of the ground it stands on (or, for a banner, the row it hangs in). */
  ty: number;
}

/** A rectangle of tiles, in tile coordinates. */
export interface TileRect {
  tx: number;
  ty: number;
  w: number;
  h: number;
}

/** A self-contained part of the map that the camera stays inside. */
export interface Area {
  name: string;
  theme: Theme;
  /** In tiles. */
  tx: number;
  ty: number;
  tw: number;
  th: number;
}

/**
 * A tunnel tube mouth, two tiles wide. `(tx, ty)` is the top-left tile of
 * the mouth. If `enter` is set the player can go in that way and comes out
 * of the top of the tube named by `to`.
 */
export interface PipeDef {
  id: string;
  tx: number;
  ty: number;
  enter: 'down' | 'right' | null;
  to: string | null;
}

/**
 * Things to pick up. Power-ups: a flower heals, a bolt hides the player, a
 * blaster is the better gun, a seed makes the player big, a life is an extra
 * life. Materials dropped by mobs: powder and arrows, used for crafting.
 */
export type PickupKind = 'flower' | 'bolt' | 'blaster' | 'grow' | 'life' | 'powder' | 'arrows' | 'sword' | 'bombs' | 'treasure';

export interface PickupDef {
  kind: PickupKind;
  tx: number;
  ty: number;
  /** Inside a block: it cannot be seen or taken until that block is mined or blown away. */
  buried?: boolean;
}

export interface PrizeDef {
  kind: 'coin' | 'blocks' | PickupKind;
  /** Coins: how many hits it pays out. Blocks: how many it gives at once. Power-ups: 1. */
  count: number;
}

export interface CheckpointDef {
  /** Column, and the row of the ground it stands on. */
  tx: number;
  ty: number;
}

export interface FlagDef {
  tx: number;
  /** Row of the ground the pole stands on. */
  ty: number;
  /** Pole height in tiles. */
  height: number;
}

/** A short tip shown while the player is between two columns of an area. */
export interface HintDef {
  area: number;
  tx0: number;
  tx1: number;
  text: string;
}

export interface Level {
  name: string;
  grid: Grid;
  /** Player start: top-left of the hitbox in world pixels. */
  spawnX: number;
  spawnY: number;
  areas: Area[];
  pipes: PipeDef[];
  /** Keyed by grid cell index. */
  prizes: Map<number, PrizeDef>;
  checkpoints: CheckpointDef[];
  flag: FlagDef | null;
  platforms: PlatformDef[];
  hints: HintDef[];
  enemies: EnemyDef[];
  pickups: PickupDef[];
  decor: DecorDef[];
  /** Steel that vanishes when the boss is beaten, or null. */
  gate: TileRect | null;
  /** Seconds allowed to finish the level. */
  timeLimit: number;
  /** Day turns to night and back as the level is played. */
  dayNight: boolean;
  /** Spells of weather, played in order and then again. Empty for clear skies throughout. */
  weather: WeatherSpan[];
}

export const DEFAULT_TIME_LIMIT = 300;

/** Builds a fresh copy of a level; called again for a full restart. */
export type LevelFactory = () => Level;

/** Hitbox position for a player standing on top of tile row `groundTy` in column `tx`. */
export function standAt(tx: number, groundTy: number): { x: number; y: number } {
  return { x: tx * TILE + (TILE - PLAYER_W) / 2, y: groundTy * TILE - PLAYER_H };
}

/** Small helper for laying out a level in code, in tile coordinates. */
/**
 * A lodge stands a little way past every flag: the hero walks to its door
 * when the level is won. It is scenery only (nothing collides with it).
 * These give its left column, counted from the flag, and its size in tiles.
 */
export const LODGE_OFFSET = 4;
export const LODGE_W = 3;
export const LODGE_H = 4;

/** The x of the middle of the lodge door, in pixels. */
export function lodgeDoorX(flagTx: number): number {
  return (flagTx + LODGE_OFFSET) * TILE + (LODGE_W * TILE) / 2;
}

export class LevelBuilder {
  readonly grid: Grid;
  private spawnTx = 2;
  private spawnTy = 0;
  private readonly areas: Area[] = [];
  private readonly pipes: PipeDef[] = [];
  private readonly prizes = new Map<number, PrizeDef>();
  private readonly checkpoints: CheckpointDef[] = [];
  private flagDef: FlagDef | null = null;
  private readonly platforms: PlatformDef[] = [];
  private readonly hints: HintDef[] = [];
  private readonly enemies: EnemyDef[] = [];
  private readonly pickups: PickupDef[] = [];
  private readonly decor: DecorDef[] = [];
  private gateRect: TileRect | null = null;
  private timeLimit = DEFAULT_TIME_LIMIT;
  private cycle = false;
  private spells: WeatherSpan[] = [];

  constructor(w: number, h: number) {
    this.grid = new Grid(w, h);
  }

  /** Fill a rectangle of tiles. `w` and `h` default to 1. */
  rect(tx: number, ty: number, w = 1, h = 1, id: number = Tile.GROUND): this {
    for (let y = ty; y < ty + h; y++) {
      for (let x = tx; x < tx + w; x++) this.grid.set(x, y, id);
    }
    return this;
  }

  /** Ground from column `tx0` to `tx1` inclusive, from row `top` down to row `bottom` (default: the map's last row). */
  ground(tx0: number, tx1: number, top: number, bottom = this.grid.h - 1): this {
    return this.rect(tx0, top, tx1 - tx0 + 1, bottom - top + 1, Tile.GROUND);
  }

  /** A staircase of `steps` columns rising to the right (or left if `dir` is -1). */
  stairs(tx: number, baseTy: number, steps: number, dir: 1 | -1 = 1, id: number = Tile.BLOCK): this {
    for (let i = 0; i < steps; i++) {
      const x = dir === 1 ? tx + i : tx + steps - 1 - i;
      this.rect(x, baseTy - i, 1, i + 1, id);
    }
    return this;
  }

  /** A row of coins. */
  coins(tx: number, ty: number, count = 1): this {
    return this.rect(tx, ty, count, 1, Tile.COIN);
  }

  /** A prize block. */
  prize(tx: number, ty: number, kind: PrizeDef['kind'] = 'coin', count = 1): this {
    this.grid.set(tx, ty, Tile.PRIZE);
    this.prizes.set(this.grid.index(tx, ty), { kind, count });
    return this;
  }

  /**
   * An upright tube standing on row `groundTy`, `height` tiles tall, with
   * its mouth on top.
   */
  pipe(id: string, tx: number, groundTy: number, height: number, enter: 'down' | null = null, to: string | null = null): this {
    this.rect(tx, groundTy - height, 2, height, Tile.PIPE);
    this.pipes.push({ id, tx, ty: groundTy - height, enter, to });
    return this;
  }

  /**
   * A sideways tube lying on row `groundTy`, two tiles tall and `length`
   * long, entered by walking right into its left end.
   */
  pipeSide(id: string, tx: number, groundTy: number, length: number, to: string): this {
    this.rect(tx, groundTy - 2, length, 2, Tile.PIPE_H);
    this.pipes.push({ id, tx, ty: groundTy - 2, enter: 'right', to });
    return this;
  }

  checkpoint(tx: number, groundTy: number): this {
    this.checkpoints.push({ tx, ty: groundTy });
    return this;
  }

  flag(tx: number, groundTy: number, height = 9): this {
    this.flagDef = { tx, ty: groundTy, height };
    return this;
  }

  /** A moving platform between two tile positions (its top-left corner). */
  mover(ax: number, ay: number, bx: number, by: number, widthTiles: number, period: number, phase = 0): this {
    this.platforms.push({ ax: ax * TILE, ay: ay * TILE, bx: bx * TILE, by: by * TILE, w: widthTiles * TILE, period, phase });
    return this;
  }

  /** A mob standing on row `groundTy` in column `tx`. */
  enemy(kind: EnemyKind, tx: number, groundTy: number, facing: 1 | -1 = -1): this {
    this.enemies.push({ kind, tx, ty: groundTy, facing });
    return this;
  }

  /** Scenery standing on row `groundTy` (it has no effect on play). */
  scenery(kind: DecorKind, tx: number, groundTy: number, count = 1, step = 1): this {
    for (let i = 0; i < count; i++) this.decor.push({ kind, tx: tx + i * step, ty: groundTy });
    return this;
  }

  /** A steel gate that opens when the boss is beaten. */
  gate(tx: number, ty: number, w: number, h: number): this {
    this.rect(tx, ty, w, h, Tile.BLOCK);
    this.gateRect = { tx, ty, w, h };
    return this;
  }

  /** Seconds allowed to finish the level. */
  time(seconds: number): this {
    this.timeLimit = seconds;
    return this;
  }

  /** Make day turn to night and back while the level is played. */
  dayNight(): this {
    this.cycle = true;
    return this;
  }

  /**
   * Weather that comes and goes while the level is played: each spell is a
   * kind and a number of seconds, and the list repeats. It shows, and counts,
   * only out of doors.
   */
  weather(...spells: WeatherSpan[]): this {
    this.spells = spells;
    return this;
  }

  /** A power-up floating in the given cell. */
  pickup(kind: PickupKind, tx: number, ty: number): this {
    this.pickups.push({ kind, tx, ty });
    return this;
  }

  /**
   * Bury an item in a block, to be found by mining that block (or blasting
   * it). By default the block is glinting ore, which shows there is something
   * inside; pass plain stone or soil to hide it, as treasure is hidden.
   */
  bury(kind: PickupKind, tx: number, ty: number, tile: number = Tile.ORE): this {
    this.grid.set(tx, ty, tile);
    this.pickups.push({ kind, tx, ty, buried: true });
    return this;
  }

  /** Show `text` while the player is between columns `tx0` and `tx1` of area number `area`. */
  hint(tx0: number, tx1: number, text: string, area = 0): this {
    this.hints.push({ area, tx0, tx1, text });
    return this;
  }

  area(name: string, theme: Area['theme'], tx: number, ty: number, tw: number, th: number): this {
    this.areas.push({ name, theme, tx, ty, tw, th });
    return this;
  }

  spawn(tx: number, standingOnTy: number): this {
    this.spawnTx = tx;
    this.spawnTy = standingOnTy;
    return this;
  }

  build(name: string): Level {
    const areas = this.areas.length > 0 ? this.areas : [{ name, theme: 'sky' as const, tx: 0, ty: 0, tw: this.grid.w, th: this.grid.h }];
    const ids = new Set<string>();
    for (const p of this.pipes) {
      if (ids.has(p.id)) throw new Error(`Level "${name}": two tubes share the id "${p.id}"`);
      ids.add(p.id);
    }
    for (const p of this.pipes) {
      if (p.to !== null && !ids.has(p.to)) throw new Error(`Level "${name}": tube "${p.id}" leads to unknown tube "${p.to}"`);
    }
    const start = standAt(this.spawnTx, this.spawnTy);
    return {
      name,
      grid: this.grid,
      spawnX: start.x,
      spawnY: start.y,
      areas,
      pipes: this.pipes,
      prizes: this.prizes,
      checkpoints: this.checkpoints,
      flag: this.flagDef,
      platforms: this.platforms,
      hints: this.hints,
      enemies: this.enemies,
      pickups: this.pickups,
      decor: this.decor,
      gate: this.gateRect,
      timeLimit: this.timeLimit,
      dayNight: this.cycle,
      weather: this.spells,
    };
  }
}
