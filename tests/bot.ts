import assert from 'node:assert/strict';
import { TILE } from '../src/sim/constants.ts';
import { Tile, mineFrames } from '../src/sim/grid.ts';
import { NO_WORLD_INPUT, blockCount, type World, type WorldInput } from '../src/sim/world.ts';

// An automated player that walks a level from start to flag using only the
// real controls. It is not clever: it walks right, jumps what it cannot
// mine, mines what it can, bridges gaps too wide to jump, rides platforms,
// and hops spikes. If it can finish a level, a person can.

export interface Bot {
  /** Frames the jump button is still to be held. */
  jumpHold: number;
}

/** How long to hold jump for a gap of the given width in tiles, at walking speed. */
function holdFor(gap: number): number {
  if (gap <= 1) return 6;
  if (gap === 2) return 12;
  return 28;
}

export function think(w: World, bot: Bot): WorldInput {
  const p = w.player;
  const g = w.grid;
  if (w.mode !== 'play') return { ...NO_WORLD_INPUT };

  const inp: WorldInput = { ...NO_WORLD_INPUT, right: true, fire: true };
  if (bot.jumpHold > 0) {
    bot.jumpHold--;
    inp.jump = true;
  }
  const jump = (hold: number): void => {
    if (!p.onGround || bot.jumpHold > 0) return;
    inp.jump = true;
    inp.jumpPressed = true;
    bot.jumpHold = hold;
  };
  const platformAt = (px: number, py: number): boolean => w.platforms.some((pl) => px >= pl.x && px < pl.x + pl.w && Math.abs(pl.y - py) < 3);
  const standable = (tx: number, ty: number): boolean => g.isSolid(tx, ty) || g.isOneWay(tx, ty);

  const front = p.x + p.w;
  const fx = Math.ceil(front / TILE); // the first column wholly ahead
  const low = Math.floor((p.y + p.h - 1) / TILE);
  const high = Math.floor(p.y / TILE);

  // A wall right in front: mine it if it can be mined, otherwise jump it.
  if (fx * TILE - front <= 2) {
    for (let ty = low; ty >= high; ty--) {
      if (!g.isSolid(fx, ty)) continue;
      if (mineFrames(g.get(fx, ty)) > 0) inp.mine = true;
      else jump(28);
      return inp;
    }
  }
  if (!p.onGround) return inp;

  const foot = Math.round((p.y + p.h) / TILE);
  const footY = foot * TILE;

  // On a moving platform: stand still until it reaches the far end of its run.
  if (p.ride >= 0) {
    const pl = w.platforms[p.ride]!;
    const atEnd = pl.ax !== pl.bx ? pl.x >= Math.max(pl.ax, pl.bx) - 1.5 : pl.y <= Math.min(pl.ay, pl.by) + 1.5;
    if (!atEnd) {
      inp.right = false;
      return inp;
    }
  }

  // A gap coming up that a moving platform crosses: stop short of the edge
  // and wait, as a person would, instead of sliding off while deciding.
  for (let c = Math.floor(front / TILE); c <= Math.floor((front + 30) / TILE); c++) {
    if (standable(c, foot) || platformAt(c * TILE + 1, footY)) continue;
    const edge = c * TILE;
    const ferry = w.platforms.find((pl, i) => {
      if (i === p.ride) return false;
      const x0 = Math.min(pl.ax, pl.bx);
      const x1 = Math.max(pl.ax, pl.bx) + pl.w;
      return x0 <= edge + 2 * TILE && x1 > edge && Math.min(pl.ay, pl.by) <= footY + 3 && Math.max(pl.ay, pl.by) >= footY - 3;
    });
    if (!ferry) break;
    const level = Math.abs(ferry.y - footY) < 3;
    const nearest = Math.min(ferry.ax, ferry.bx);
    if (level && ferry.x <= edge + 6 && ferry.x + ferry.w > edge) return inp; // it is at the ledge: walk on
    if (nearest > edge + 6 && front >= edge - 4) {
      // It never reaches the ledge: jump to it when it is at its closest.
      if (level && ferry.x <= nearest + 12) jump(28);
      else inp.right = false;
      return inp;
    }
    if (edge - front < 26) inp.right = false;
    return inp;
  }

  const ahead = Math.floor((front + 3) / TILE);
  // Spikes in the way: jump them.
  if (g.get(ahead, foot - 1) === Tile.SPIKE) {
    jump(28);
    return inp;
  }

  const floorAhead = standable(ahead, foot) || platformAt(front + 3, footY);
  if (!floorAhead) {
    // A drop onto safe ground below is simply walked off.
    // Only ground inside this area counts: below its last row is a fatal fall.
    const area = w.level.areas[w.area]!;
    let safeDrop = false;
    for (let r = foot + 1; r <= foot + 8 && r < area.ty + area.th; r++) {
      const id = g.get(ahead, r);
      if (id === Tile.LAVA) break;
      if (standable(ahead, r)) {
        safeDrop = g.get(ahead, r - 1) !== Tile.SPIKE && g.get(ahead, r - 1) !== Tile.LAVA;
        break;
      }
    }
    if (safeDrop) return inp;

    let gap = 0;
    while (gap < 14 && !standable(ahead + gap, foot)) gap++;

    // At a walk, four tiles is a comfortable jump; five is touch and go.
    if (gap <= 4) {
      jump(holdFor(gap));
      return inp;
    }
    // Too wide to jump: lay a bridge, if there are the blocks for it.
    assert.ok(blockCount(w) >= gap, `a ${gap}-tile gap at column ${ahead} with only ${blockCount(w)} blocks to bridge it`);
    inp.down = true;
    inp.place = true;
    return inp;
  }

  // A prize block of building blocks overhead: jump up and take them.
  const cx = Math.floor((p.x + p.w / 2) / TILE);
  for (let r = foot - 2; r >= foot - 5; r--) {
    if (g.get(cx, r) === Tile.PRIZE && w.prizes.get(g.index(cx, r))?.kind === 'blocks') {
      jump(28);
      break;
    }
    if (g.isSolid(cx, r)) break;
  }
  return inp;
}

