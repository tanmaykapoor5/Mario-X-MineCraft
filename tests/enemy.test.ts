import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER_H, TILE } from '../src/sim/constants.ts';
import { BIG_H } from '../src/sim/player.ts';
import { ARCHER_COOLDOWN, ARCHER_DRAW, FUSE_FRAMES, POUND_HITS, POUND_INTERVAL, SHORT_FUSE, type Enemy } from '../src/sim/enemy.ts';
import { Tile } from '../src/sim/grid.ts';
import { LevelBuilder, standAt, type Level } from '../src/sim/level.ts';
import {
  AMMO_PER_PICKUP,
  DYING_FRAMES,
  HEAT_MAX,
  HEAT_RECHARGE,
  INVISIBLE_FRAMES,
  MAX_HEARTS,
  MERCY_FRAMES,
  NO_WORLD_INPUT,
  START_HEARTS,
  START_LIVES,
  blockCount,
  createWorld,
  giveCrates,
  stepWorld,
  type World,
  type WorldEvent,
  type WorldInput,
} from '../src/sim/world.ts';
import { rng } from './helpers.ts';

const G = 14;

function wi(partial: Partial<WorldInput> = {}): WorldInput {
  return { ...NO_WORLD_INPUT, ...partial };
}

function run(w: World, frames: number, held: Partial<WorldInput> = {}, each?: (w: World, f: number) => void): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, wi({ ...held, jumpPressed: f === 0 && held.jump === true }));
    seen.push(...w.events);
    each?.(w, f);
  }
  return seen;
}

/** Run until `done` is true or `max` frames pass. Returns the events seen. */
function runUntil(w: World, max: number, done: (w: World, seen: WorldEvent[]) => boolean, held: Partial<WorldInput> = {}): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < max; f++) {
    stepWorld(w, wi(held));
    seen.push(...w.events);
    if (done(w, seen)) break;
  }
  return seen;
}

function has(events: WorldEvent[], type: WorldEvent['type']): boolean {
  return events.some((e) => e.type === type);
}

function flat(extra?: (b: LevelBuilder) => void, w = 70, h = 18): () => Level {
  return () => {
    const b = new LevelBuilder(w, h);
    b.ground(0, w - 1, G).spawn(10, G);
    extra?.(b);
    return b.build('test');
  };
}

function mob(w: World, kind: Enemy['kind']): Enemy {
  const e = w.enemies.find((x) => x.kind === kind);
  assert.ok(e, `no ${kind} in the world`);
  return e;
}

function inSolid(w: World, e: Enemy): boolean {
  return w.grid.boxHitsSolid(e.x, e.y, e.w, e.h);
}

// ------------------------------------------------------------- chaser

test('a chaser walks to the player and hurts on contact, once per safety window', () => {
  const w = createWorld(flat((b) => b.enemy('chaser', 20, G)));
  const events = runUntil(w, 600, (_w, seen) => has(seen, 'hurt'));
  assert.ok(has(events, 'hurt'), 'the chaser reached the player');
  assert.equal(w.hearts, START_HEARTS - 1);
  assert.ok(w.mercy > 0);
  // Still touching, but safe until the window closes.
  const more = run(w, MERCY_FRAMES - 5, { left: true });
  assert.ok(!has(more, 'hurt'));
  assert.equal(w.hearts, START_HEARTS - 1);
});

test('a chaser climbs a step, a two-tile wall, and jumps a gap', () => {
  const w = createWorld(
    flat((b) => {
      b.spawn(7, G);
      b.enemy('chaser', 17, G);
      b.rect(14, G - 1, 2, 1, Tile.BLOCK); // one-tile step
      b.rect(11, G - 2, 2, 2, Tile.BLOCK); // two-tile wall
      b.rect(8, G, 2, 4, Tile.EMPTY); // two-tile gap
    }),
  );
  const e = mob(w, 'chaser');
  let minX = e.x;
  run(w, 1500, {}, (ww) => {
    const m = ww.enemies.find((x) => x.id === e.id);
    if (m) {
      minX = Math.min(minX, m.x);
      assert.ok(!inSolid(ww, m), 'the chaser is never inside a wall');
    }
  });
  assert.ok(minX < 8 * TILE, `the chaser got past every obstacle (reached ${minX / TILE})`);
});

test('stomping a chaser kills it and bounces the player', () => {
  const w = createWorld(flat((b) => b.enemy('chaser', 14, G)));
  run(w, 2);
  // Drop the player onto its head.
  const e = mob(w, 'chaser');
  w.player.x = e.x;
  w.player.y = e.y - PLAYER_H - 20;
  w.player.vy = 0;
  const events = runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  assert.ok(has(events, 'stomp'));
  assert.ok(has(events, 'enemy-die'));
  assert.ok(w.player.vy < 0, 'the player bounces up');
  assert.equal(w.hearts, START_HEARTS, 'a stomp does not hurt');
  run(w, 60);
  assert.equal(w.enemies.length, 0, 'the chaser is gone');
});

test('a chaser pounds through a crate in its way but not through steel', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('chaser', 20, G);
      // Walls three tiles high: too tall to climb.
      b.rect(16, G - 3, 1, 3, Tile.BLOCK);
      b.rect(16, G - 1, 1, 1, Tile.CRATE);
    }),
  );
  const events = run(w, 200 + POUND_INTERVAL * POUND_HITS);
  assert.equal(events.filter((e) => e.type === 'pound').length, POUND_HITS);
  assert.equal(w.grid.get(16, G - 1), Tile.EMPTY, 'the crate was broken');
  assert.equal(w.grid.get(16, G - 2), Tile.BLOCK, 'steel stays');
});

test('a block hit from below knocks out the mob standing on it', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(9, G - 4, 4, 1, Tile.BRICK);
      b.enemy('archer', 10, G - 4);
    }),
  );
  run(w, 3);
  const events = run(w, 40, { jump: true });
  assert.ok(has(events, 'bump'));
  assert.ok(has(events, 'enemy-die'));
});

test('a hit knocks the player back a short way, not across the map', () => {
  const w = createWorld(flat((b) => b.enemy('chaser', 14, G)));
  runUntil(w, 600, (_w, seen) => has(seen, 'hurt'));
  const x0 = w.player.x;
  run(w, 70); // still inside the safety window, so only one hit counts
  const moved = Math.abs(w.player.x - x0);
  assert.ok(moved > 8, `knocked clear of the mob (moved ${moved})`);
  assert.ok(moved < 3 * TILE, `but not far (moved ${moved})`);
});

// ----------------------------------------------------------- exploder

test('an exploder lights its fuse when close, then blows up soil but not the ground', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('exploder', 13, G);
      b.rect(15, G - 2, 2, 2, Tile.SOIL);
      b.rect(14, G - 3, 1, 1, Tile.BRICK);
    }),
  );
  let events = runUntil(w, 200, (_w, seen) => has(seen, 'fuse-start'));
  assert.ok(has(events, 'fuse-start'));
  events = run(w, FUSE_FRAMES + 5);
  assert.ok(has(events, 'explode'));
  assert.equal(w.enemies.length, 0);
  assert.equal(w.grid.get(15, G - 1), Tile.EMPTY, 'soil is destroyed');
  assert.equal(w.grid.get(14, G - 3), Tile.EMPTY, 'brick is destroyed');
  assert.equal(w.grid.get(13, G), Tile.GROUND, 'the ground is untouched');
  assert.equal(w.hearts, START_HEARTS - 1, 'the player was caught in the open');
  assert.equal(blockCount(w), 0, 'blasted blocks are not collected');
});

test('running away puts the fuse out', () => {
  const w = createWorld(flat((b) => b.enemy('exploder', 13, G)));
  runUntil(w, 200, (_w, seen) => has(seen, 'fuse-start'));
  const events = run(w, FUSE_FRAMES + 40, { left: true, run: true });
  assert.ok(has(events, 'fuse-cancel'));
  assert.ok(!has(events, 'explode'));
  assert.equal(w.hearts, START_HEARTS);
  assert.equal(w.enemies.length, 1);
});

test('a block placed in the way puts the fuse out', () => {
  const w = createWorld(flat((b) => b.enemy('exploder', 13, G)));
  runUntil(w, 200, (_w, seen) => has(seen, 'fuse-start'));
  const e = mob(w, 'exploder');
  assert.ok(e.x > w.player.x, 'the exploder is to the right');
  giveCrates(w, 2);
  const wallTx = Math.ceil((w.player.x + w.player.w) / TILE);
  assert.ok(wallTx * TILE + TILE <= e.x, 'there is room for a wall between them');
  // A two-high wall hides the player completely.
  run(w, 1, { place: true, aim: { tx: wallTx, ty: G - 1 } });
  const events = run(w, 12, { place: true, aim: { tx: wallTx, ty: G - 2 } });
  assert.equal(w.grid.get(wallTx, G - 1), Tile.CRATE);
  assert.ok(has(events, 'fuse-cancel'), 'losing sight of the player cancels the fuse');
});

test('stomping an exploder lights a short fuse that cannot be put out; cover still protects', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('exploder', 40, G);
      b.rect(36, G - 4, 1, 4, Tile.BLOCK); // a steel wall to hide behind
    }),
  );
  run(w, 2);
  const e = mob(w, 'exploder');
  w.player.x = e.x;
  w.player.y = e.y - PLAYER_H - 10;
  let events = runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  assert.ok(has(events, 'stomp'));
  assert.equal(e.state, 'fuse');
  assert.ok(e.fuseLocked);
  // Get behind the steel wall before it blows.
  const hide = standAt(34, G);
  w.player.x = hide.x;
  w.player.y = hide.y;
  w.player.vx = 0;
  w.player.vy = 0;
  events = run(w, SHORT_FUSE + 5);
  assert.ok(has(events, 'explode'));
  assert.ok(!has(events, 'hurt'), 'the wall blocked the blast');
  assert.equal(w.hearts, START_HEARTS);
});

test('one blast sets off the next exploder, and kills other mobs nearby', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('exploder', 40, G).enemy('exploder', 42, G).enemy('chaser', 41, G);
      b.rect(30, G - 5, 1, 5, Tile.BLOCK); // keeps the mobs from walking to the player
      b.rect(46, G - 5, 1, 5, Tile.BLOCK);
    }),
  );
  run(w, 2);
  // Stand near enough for the mobs to be awake, but out of sight behind the wall.
  const near = standAt(27, G);
  w.player.x = near.x;
  w.player.y = near.y;
  const first = w.enemies.find((e) => e.kind === 'exploder')!;
  const second = w.enemies.filter((e) => e.kind === 'exploder')[1]!;
  first.fuse = 5;
  first.fuseLocked = true;
  first.state = 'fuse';
  const events = run(w, 60);
  assert.equal(events.filter((e) => e.type === 'explode').length, 2, 'both went off');
  assert.ok(events.some((e) => e.type === 'enemy-die' && e.kind === 'chaser' && e.by === 'blast'));
  assert.ok(!w.enemies.some((e) => e.id === second.id));
});

// ------------------------------------------------------------- archer

test('an archer shows it is about to fire, then its arrow hits a player in the open', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 18, G);
    }),
  );
  let events = runUntil(w, 200, (_w, seen) => has(seen, 'draw'));
  assert.ok(has(events, 'draw'));
  events = run(w, ARCHER_DRAW - 2);
  assert.ok(!has(events, 'arrow'), 'no arrow before the draw is finished');
  events = runUntil(w, 120, (_w, seen) => has(seen, 'hurt'));
  assert.ok(has(events, 'arrow'));
  assert.ok(has(events, 'hurt'));
  assert.equal(w.hearts, START_HEARTS - 1);
});

test('a wall of blocks stops arrows, and an archer with no view does not shoot', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 18, G);
    }),
  );
  runUntil(w, 300, (_w, seen) => has(seen, 'arrow'));
  // Raise a wall while the first arrow is in the air.
  giveCrates(w, 5);
  const wallTx = Math.ceil((w.player.x + w.player.w) / TILE);
  for (const dy of [1, 2, 3]) run(w, 6, { place: true, aim: { tx: wallTx, ty: G - dy } });
  const before = w.hearts;
  const events = run(w, ARCHER_COOLDOWN * 3);
  assert.ok(has(events, 'arrow-stick'), 'the arrow stuck in the wall');
  assert.equal(w.hearts, before, 'no arrow got through');
  assert.equal(events.filter((e) => e.type === 'arrow').length, 0, 'it holds fire with no view of the player');
});

test('an archer keeps its distance but does not walk off its ledge', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(13, G - 3, 4, 1, Tile.BLOCK);
      b.enemy('archer', 14, G - 3);
    }),
  );
  const e = mob(w, 'archer');
  run(w, 400, { right: true }, () => {
    assert.ok(e.x >= 13 * TILE && e.x + e.w <= 17 * TILE, 'still on its ledge');
  });
});

test("an arrow that hits another mob hurts it, and lights an exploder's fuse", () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 22, G);
      b.enemy('exploder', 30, G);
      b.rect(26, G - 5, 1, 5, Tile.BLOCK).rect(34, G - 5, 1, 5, Tile.BLOCK); // pen the exploder in
    }),
  );
  run(w, 2);
  const ex = mob(w, 'exploder');
  // An arrow in flight, about to reach the exploder.
  w.arrows.push({ x: ex.x - 6, y: ex.y + 6, vx: 3, vy: 0, owner: mob(w, 'archer').id, stuck: 0, alive: true });
  run(w, 4);
  assert.equal(ex.state, 'fuse');
  assert.ok(ex.fuseLocked);
});

// ---------------------------------------------------------- power-ups

test('a flower heals one heart, up to one extra', () => {
  const w = createWorld(flat((b) => b.pickup('flower', 12, G - 1).pickup('flower', 14, G - 1).pickup('flower', 16, G - 1)));
  w.hearts = 1;
  run(w, 3);
  w.hearts = START_HEARTS - 1;
  const events = run(w, 140, { right: true });
  assert.equal(events.filter((e) => e.type === 'pickup').length, 3);
  assert.equal(w.hearts, MAX_HEARTS);
  assert.equal(w.pickups.length, 0);
});

test('a prize block can hold a power-up, which appears on top of it', () => {
  const w = createWorld(flat((b) => b.prize(10, G - 4, 'bolt', 1)));
  run(w, 3);
  const events = run(w, 40, { jump: true });
  assert.ok(has(events, 'item'));
  assert.equal(w.grid.get(10, G - 4), Tile.USED);
  assert.equal(w.pickups.length, 1);
  assert.deepEqual([w.pickups[0]!.x, w.pickups[0]!.y], [10 * TILE, (G - 5) * TILE]);
});

test('the bolt hides the player: mobs lose track, nothing hurts, then it wears off', () => {
  const w = createWorld(
    flat((b) => {
      b.pickup('bolt', 11, G - 1);
      b.enemy('chaser', 15, G).enemy('archer', 24, G).enemy('exploder', 13, G);
    }),
  );
  const events = run(w, 30, { right: true });
  assert.ok(has(events, 'pickup'));
  assert.ok(w.invisible > INVISIBLE_FRAMES - 40);
  const heartsThen = w.hearts;
  // Walk straight through the mobs.
  const during = run(w, INVISIBLE_FRAMES - 60, { right: true });
  assert.equal(w.hearts, heartsThen, 'nothing hurts an invisible player');
  assert.ok(!has(during, 'arrow') && !has(during, 'fuse-start') && !has(during, 'explode'));
  assert.ok(w.player.x > 16 * TILE, 'walked past the chaser');
  const after = runUntil(w, 120, (_w, seen) => has(seen, 'invisible-end'));
  assert.ok(has(after, 'invisible-end'));
  assert.equal(w.invisible, 0);
  assert.ok(w.mercy > 0, 'a moment of safety when it ends');
});

test('picking up the bolt puts out a lit fuse', () => {
  const w = createWorld(flat((b) => b.enemy('exploder', 13, G).pickup('bolt', 9, G - 1)));
  runUntil(w, 200, (_w, seen) => has(seen, 'fuse-start'));
  const events = run(w, 40, { left: true });
  assert.ok(has(events, 'pickup'));
  assert.ok(has(events, 'fuse-cancel'));
});

test('the flame gun is always there: a few shots that refill, and stop at walls', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 22, G).enemy('chaser', 40, G);
      b.rect(30, G - 5, 1, 5, Tile.BLOCK);
    }),
  );
  run(w, 2);
  assert.equal(w.heat, HEAT_MAX);
  assert.equal(w.ammo, 0);
  w.invisible = 100000; // shoot without being shot at
  w.player.facing = 1;
  let events = runUntil(w, 200, (_w, seen) => has(seen, 'enemy-die'), { fire: true });
  assert.ok(has(events, 'shot'));
  assert.ok(events.some((e) => e.type === 'enemy-die' && e.kind === 'archer'), 'one flame shot beats an archer');
  // Emptying it: no more than the shots held, plus the ones that refill meanwhile.
  events = run(w, HEAT_RECHARGE * 3, { fire: true });
  const fired = events.filter((e) => e.type === 'shot').length;
  assert.ok(fired >= 3 && fired <= HEAT_MAX + 3, `fired ${fired}`);
  assert.ok(w.enemies.some((e) => e.kind === 'chaser' && e.hp === 2), 'no shot passed the steel wall');
  // Left alone, it fills back up and stops at the limit.
  run(w, HEAT_RECHARGE * (HEAT_MAX + 2));
  assert.equal(w.heat, HEAT_MAX);
});

test('a chaser takes two flame shots; a shot lights an exploder', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('chaser', 15, G);
      b.rect(17, G - 5, 1, 5, Tile.BLOCK);
    }),
  );
  run(w, 2);
  w.invisible = 100000;
  w.player.facing = 1;
  const chaser = mob(w, 'chaser');
  runUntil(w, 100, () => chaser.hp < 2, { fire: true });
  assert.equal(chaser.hp, 1);
  const events = runUntil(w, 100, (_w, seen) => has(seen, 'enemy-die'), { fire: true });
  assert.ok(has(events, 'enemy-die'));

  const w2 = createWorld(
    flat((b) => {
      b.enemy('exploder', 16, G);
      b.rect(18, G - 5, 1, 5, Tile.BLOCK);
    }),
  );
  run(w2, 2);
  w2.invisible = 100000;
  w2.player.facing = 1;
  const ex = mob(w2, 'exploder');
  runUntil(w2, 100, () => ex.state === 'fuse', { fire: true });
  assert.equal(ex.state, 'fuse');
  assert.ok(ex.fuseLocked);
});

test('the better gun fires first, hits twice as hard, and bursts', () => {
  const w = createWorld(
    flat((b) => {
      b.pickup('blaster', 11, G - 1);
      b.enemy('chaser', 16, G).enemy('archer', 17, G);
      b.rect(15, G - 5, 1, 4, Tile.BLOCK).rect(19, G - 5, 1, 5, Tile.BLOCK); // pen them in, in sight
    }),
  );
  w.invisible = 100000;
  let events = run(w, 30, { right: true });
  assert.ok(has(events, 'pickup'));
  assert.equal(w.ammo, AMMO_PER_PICKUP);
  const heat = w.heat;
  w.player.facing = 1;
  // One press: a single shot.
  events = run(w, 1, { fire: true });
  assert.ok(events.some((e) => e.type === 'shot' && e.big));
  assert.equal(w.ammo, AMMO_PER_PICKUP - 1);
  assert.equal(w.heat, heat, 'the flame gun is not used while the better gun has shots');
  events = runUntil(w, 120, (_w, seen) => seen.filter((e) => e.type === 'enemy-die').length >= 2);
  assert.equal(events.filter((e) => e.type === 'enemy-die').length, 2, 'one shot beat the chaser and its burst caught the archer');
});

// ------------------------------------------------------------ growing

test('the seed makes the player big: taller, feet in place, and able to smash bricks', () => {
  const w = createWorld(flat((b) => b.pickup('grow', 12, G - 1).rect(14, G - 3, 2, 1, Tile.BRICK)));
  run(w, 3);
  const feet = w.player.y + w.player.h;
  const events = run(w, 40, { right: true });
  assert.ok(has(events, 'grow'));
  assert.ok(w.big);
  assert.equal(w.player.h, BIG_H);
  assert.equal(w.player.y + w.player.h, feet);
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
  // Walk under the bricks and jump: the brick breaks.
  const under = standAt(14, G);
  w.player.x = under.x;
  w.player.vx = 0;
  const smash = run(w, 20, { jump: true });
  assert.ok(has(smash, 'mined'));
  assert.equal(w.grid.get(14, G - 3), Tile.EMPTY);
  assert.equal(blockCount(w), 0, 'smashed bricks are not collected');
});

test('a small player only bumps a brick', () => {
  const w = createWorld(flat((b) => b.rect(10, G - 3, 1, 1, Tile.BRICK)));
  run(w, 3);
  run(w, 20, { jump: true });
  assert.equal(w.grid.get(10, G - 3), Tile.BRICK);
});

test('being big absorbs one hit: the player shrinks and keeps their hearts', () => {
  const w = createWorld(flat((b) => b.pickup('grow', 11, G - 1).enemy('chaser', 16, G)));
  runUntil(w, 60, (ww) => ww.big, { right: true });
  assert.ok(w.big);
  const events = runUntil(w, 600, (_w, seen) => has(seen, 'shrink'));
  assert.ok(has(events, 'shrink'));
  assert.ok(!has(events, 'hurt'));
  assert.equal(w.hearts, START_HEARTS);
  assert.ok(!w.big);
  assert.equal(w.player.h, PLAYER_H);
  assert.ok(w.mercy > 0, 'safe for a moment after');
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
});

test('growing waits for headroom', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(8, G - 2, 8, 1, Tile.BLOCK); // a ceiling one tile above the head
      b.pickup('grow', 12, G - 1);
    }),
  );
  run(w, 3);
  let events = run(w, 40, { right: true });
  assert.ok(has(events, 'pickup'));
  assert.ok(!w.big, 'no room to grow under the ceiling');
  assert.equal(w.player.h, PLAYER_H);
  events = runUntil(w, 300, (ww) => ww.big, { right: true });
  assert.ok(w.big, 'grows once clear of the ceiling');
  assert.ok(w.player.x > 15 * TILE);
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
});

test('a big player who loses a life comes back small', () => {
  const w = createWorld(flat((b) => b.pickup('grow', 11, G - 1).rect(20, G, 4, 4, Tile.EMPTY)));
  runUntil(w, 60, (ww) => ww.big, { right: true });
  runUntil(w, 900, (ww) => ww.mode === 'dying', { right: true });
  run(w, DYING_FRAMES + 1);
  assert.equal(w.mode, 'play');
  assert.ok(!w.big);
  assert.equal(w.player.h, PLAYER_H);
});

// ------------------------------------------------------ hearts, lives

test('losing the last heart costs a life; the retry starts with full hearts', () => {
  const w = createWorld(flat((b) => b.enemy('chaser', 16, G)));
  w.hearts = 1;
  const events = runUntil(w, 600, (ww) => ww.mode === 'dying');
  assert.ok(has(events, 'die'));
  run(w, DYING_FRAMES + 1);
  assert.equal(w.mode, 'play');
  assert.equal(w.lives, START_LIVES - 1);
  assert.equal(w.hearts, START_HEARTS);
  assert.equal(w.enemies.length, 1, 'the chaser is back where it started');
});

test('a checkpoint remembers which mobs were beaten before it, and revives the ones after', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 13, G).checkpoint(18, G).enemy('archer', 30, G);
      b.rect(40, G, 4, 4, Tile.EMPTY);
    }),
  );
  run(w, 2);
  // Beat the first archer, then reach the checkpoint.
  const first = w.enemies[0]!;
  w.player.x = first.x;
  w.player.y = first.y - PLAYER_H - 10;
  runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  run(w, 40);
  assert.equal(w.enemies.length, 1);
  const at = standAt(17, G);
  w.player.x = at.x;
  w.player.y = at.y;
  w.player.vx = 0;
  w.player.vy = 0;
  runUntil(w, 100, (_w, seen) => has(seen, 'checkpoint'), { right: true });
  assert.equal(w.checkpoint, 0);
  // Beat the second archer, then fall in the pit.
  const second = w.enemies[0]!;
  w.player.x = second.x;
  w.player.y = second.y - PLAYER_H - 10;
  runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  run(w, 40);
  assert.equal(w.enemies.length, 0);
  const edge = standAt(41, G - 2);
  w.player.x = edge.x;
  w.player.y = edge.y;
  runUntil(w, 300, (ww) => ww.mode === 'dying');
  run(w, DYING_FRAMES + 1);
  assert.equal(w.enemies.length, 1, 'only the mob beaten after the checkpoint returns');
  assert.equal(w.enemies[0]!.kind, 'archer');
  assert.ok(w.enemies[0]!.x > 25 * TILE);
});

test('blocks cannot be placed on top of a mob', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('archer', 12, G);
      b.rect(11, G - 5, 1, 5, Tile.BLOCK).rect(13, G - 5, 1, 5, Tile.BLOCK); // boxed in, out of sight
    }),
  );
  run(w, 3);
  giveCrates(w, 3);
  run(w, 10, { place: true, aim: { tx: 12, ty: G - 1 } });
  assert.equal(w.grid.get(12, G - 1), Tile.EMPTY);
  assert.equal(blockCount(w), 3);
});

// --------------------------------------------------------------- fuzz

test('fuzz: random play among mobs never breaks the world', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = rng(seed * 7919);
    const W = 90;
    const w = createWorld(() => {
      const b = new LevelBuilder(W, 20);
      b.ground(0, W - 1, 16).spawn(6, 16);
      for (let i = 0; i < 200; i++) {
        const id = [Tile.BRICK, Tile.BLOCK, Tile.SOIL, Tile.STONE, Tile.PLATFORM, Tile.COIN, Tile.CRATE][Math.floor(r() * 7)]!;
        b.rect(Math.floor(r() * W), Math.floor(r() * 16), 1, 1, id);
      }
      b.rect(4, 11, 5, 5, Tile.EMPTY);
      b.rect(50, 16, 3, 4, Tile.EMPTY);
      const kinds = ['chaser', 'exploder', 'archer'] as const;
      for (let i = 0; i < 14; i++) {
        const tx = 10 + Math.floor(r() * (W - 14));
        b.rect(tx, 14, 1, 2, Tile.EMPTY).rect(tx, 16, 1, 1, Tile.GROUND);
        b.enemy(kinds[i % 3]!, tx, 16, r() < 0.5 ? 1 : -1);
      }
      for (let i = 0; i < 8; i++) {
        b.prize(Math.floor(r() * W), 5 + Math.floor(r() * 8), (['flower', 'bolt', 'blaster', 'grow'] as const)[i % 4]!, 1);
      }
      b.pickup('blaster', 9, 15).pickup('bolt', 20, 15).pickup('grow', 7, 15).pickup('grow', 26, 15);
      b.checkpoint(30, 16).rect(30, 15, 1, 1, Tile.EMPTY);
      return b.build('fuzz');
    });
    giveCrates(w, 12);
    let held: Partial<WorldInput> = {};
    let prevJump = false;
    for (let f = 0; f < 6000; f++) {
      if (f % 9 === 0) {
        const p = w.player;
        const aim = r() < 0.5 ? null : { tx: Math.floor(p.x / TILE) + Math.floor(r() * 9) - 4, ty: Math.floor(p.y / TILE) + Math.floor(r() * 9) - 4 };
        held = { left: r() < 0.35, right: r() < 0.55, run: r() < 0.6, jump: r() < 0.5, down: r() < 0.2, up: r() < 0.15, mine: r() < 0.4, place: r() < 0.4, fire: r() < 0.5, aim };
      }
      const jump = held.jump === true;
      stepWorld(w, wi({ ...held, jumpPressed: jump && !prevJump }));
      prevJump = jump;
      const p = w.player;
      const where = `seed ${seed} frame ${f} mode ${w.mode}`;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy), where);
      assert.ok(w.hearts >= 0 && w.hearts <= MAX_HEARTS && w.lives >= 0 && w.ammo >= 0 && w.invisible >= 0, where);
      if (w.mode === 'play') {
        assert.ok(w.hearts > 0, `alive with no hearts: ${where}`);
        assert.ok(!w.grid.boxHitsSolid(p.x, p.y, p.w, p.h), `player inside a solid tile: ${where} at ${p.x},${p.y}`);
      }
      for (const e of w.enemies) {
        assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y), `${e.kind} position: ${where}`);
        assert.ok(!inSolid(w, e), `${e.kind} inside a solid tile: ${where} at ${e.x},${e.y}`);
      }
      assert.ok(w.arrows.length < 80 && w.shots.length < 20 && w.enemies.length <= 14, `runaway objects: ${where}`);
      assert.ok(w.heat >= 0 && w.heat <= HEAT_MAX, `heat ${w.heat}: ${where}`);
      assert.equal(w.player.h, w.big ? BIG_H : PLAYER_H, `size and hitbox agree: ${where}`);
      if (w.mode === 'gameover' && r() < 0.05) held = { ...held, jump: !jump };
    }
  }
});

test('a chaser standing on a ledge just above the player steps down to them', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(12, G - 1, 2, 1, Tile.BLOCK);
      b.enemy('chaser', 12, G - 1);
    }),
  );
  // The player stands on the ground right beside the block.
  const beside = standAt(14, G);
  w.player.x = beside.x - 2;
  w.player.y = beside.y;
  const events = runUntil(w, 300, (_w, seen) => has(seen, 'hurt'));
  assert.ok(has(events, 'hurt'), 'it came down and reached the player');
});
