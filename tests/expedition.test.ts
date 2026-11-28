import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP_HZ, TILE } from '../src/sim/constants.ts';
import { buildLevel2 } from '../src/levels/level2.ts';
import { BOSS_INVULN, STALKER_FAR, STALKER_HP, STALKER_NEAR, type Enemy } from '../src/sim/enemy.ts';
import { Tile } from '../src/sim/grid.ts';
import { LevelBuilder, type Level } from '../src/sim/level.ts';
import {
  BOMBS_PER_PICKUP,
  BOMB_THROW_COOLDOWN,
  HEAT_MAX,
  NO_WORLD_INPUT,
  START_HEARTS,
  SWORD_SWINGS,
  TREASURE_ALL_COINS,
  TREASURE_COINS,
  blockCount,
  createWorld,
  nearestTreasure,
  stepWorld,
  treasureTotal,
  type World,
  type WorldEvent,
  type WorldInput,
} from '../src/sim/world.ts';
import { rng } from './helpers.ts';

// The sword, thrown bombs, buried items, treasure and the stalker.

const G = 14;

function arena(extra?: (b: LevelBuilder) => void, w = 60): () => Level {
  return () => {
    const b = new LevelBuilder(w, 18);
    b.ground(0, w - 1, G).spawn(6, G);
    extra?.(b);
    return b.build('expedition');
  };
}

function run(w: World, frames: number, held: Partial<WorldInput> = {}, each?: (w: World, f: number) => void): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, { ...NO_WORLD_INPUT, ...held, jumpPressed: f === 0 && held.jump === true });
    seen.push(...w.events);
    each?.(w, f);
  }
  return seen;
}

const has = (events: WorldEvent[], type: WorldEvent['type']): boolean => events.some((e) => e.type === type);
const mob = (w: World, kind: Enemy['kind']): Enemy => w.enemies.find((e) => e.kind === kind)!;
const cx = (b: { x: number; w: number }): number => b.x + b.w / 2;

// ------------------------------------------------------------- buried items

test('an item buried in ore cannot be taken until the ore is mined, and the ore gives no block', () => {
  const w = createWorld(arena((b) => b.bury('sword', 9, G - 1)));
  assert.equal(w.grid.get(9, G - 1), Tile.ORE);
  assert.equal(w.pickups[0]!.buried, true);
  // Walking into the ore does nothing.
  let events = run(w, 90, { right: true });
  assert.equal(w.sword, 0);
  assert.ok(!has(events, 'pickup') && !has(events, 'unearth'));
  // Mining it brings the sword out; walking on takes it.
  events = run(w, 60, { mine: true });
  assert.ok(has(events, 'mined'));
  assert.ok(has(events, 'unearth'));
  assert.equal(w.grid.get(9, G - 1), Tile.EMPTY);
  assert.equal(blockCount(w), 0, 'ore is not a building block');
  assert.equal(w.pickups[0]!.buried, false);
  events = run(w, 40, { right: true });
  assert.ok(has(events, 'pickup'));
  assert.equal(w.sword, SWORD_SWINGS);
});

test('a blast that breaks the block brings out what was buried in it', () => {
  const w = createWorld(arena((b) => b.bury('treasure', 11, G - 1, Tile.STONE)));
  assert.equal(w.grid.get(11, G - 1), Tile.STONE, 'hidden in plain stone');
  run(w, 5);
  w.grenades = 1;
  const events = run(w, 90, { bomb: true });
  assert.ok(has(events, 'bomb-explode'));
  assert.equal(w.grid.get(11, G - 1), Tile.EMPTY, 'the bomb broke the stone');
  const out = events.find((e) => e.type === 'unearth') as { kind: string } | undefined;
  assert.equal(out?.kind, 'treasure');
  assert.ok(events.findIndex((e) => e.type === 'unearth') > events.findIndex((e) => e.type === 'bomb-explode'));
});

test('losing a life puts a dug-up item back in its block', () => {
  const w = createWorld(arena((b) => b.bury('bombs', 9, G - 1)));
  run(w, 90, { right: true });
  run(w, 60, { mine: true });
  run(w, 40, { right: true });
  assert.equal(w.grenades, BOMBS_PER_PICKUP);
  w.player.y = 9999;
  const events = run(w, 200);
  assert.ok(has(events, 'respawn'));
  assert.equal(w.grenades, 0, 'the bombs are not kept');
  assert.equal(w.grid.get(9, G - 1), Tile.ORE, 'the ore is back');
  assert.equal(w.pickups.find((k) => k.kind === 'bombs')?.buried, true, 'with the bombs inside it');
});

// ------------------------------------------------------------------- sword

test('with a sword, fire cuts down a mob within reach instead of shooting', () => {
  const w = createWorld(arena((b) => b.enemy('chaser', 7, G)));
  run(w, 3);
  w.sword = 3;
  const e = mob(w, 'chaser');
  e.x = w.player.x + w.player.w + 6;
  const events = run(w, 2, { fire: true });
  assert.ok(has(events, 'slash'));
  assert.ok(!has(events, 'shot'), 'no flame was fired');
  assert.equal(w.sword, 2);
  assert.equal(w.heat, HEAT_MAX);
  assert.ok(has(events, 'enemy-die'), 'a two-hit zombie falls to one swing');
});

test('with nothing in reach the sword is not used and the gun fires as usual', () => {
  const w = createWorld(arena((b) => b.enemy('archer', 40, G)));
  run(w, 3);
  w.sword = 3;
  const events = run(w, 2, { fire: true });
  assert.ok(has(events, 'shot'));
  assert.ok(!has(events, 'slash'));
  assert.equal(w.sword, 3);
  // A mob behind the player is not in reach either.
  const behind = createWorld(arena((b) => b.enemy('chaser', 3, G)));
  run(behind, 3);
  behind.sword = 3;
  mob(behind, 'chaser').x = behind.player.x - 20;
  assert.ok(!has(run(behind, 2, { fire: true }), 'slash'));
});

test('a sword cuts down an exploder before it can go off, and it leaves its powder', () => {
  const w = createWorld(arena((b) => b.enemy('exploder', 7, G)));
  run(w, 3);
  w.sword = 1;
  mob(w, 'exploder').x = w.player.x + w.player.w + 4;
  const events = run(w, 80, { fire: true });
  assert.ok(has(events, 'slash'));
  assert.ok(!has(events, 'explode'), 'no blast');
  assert.equal(w.hearts, START_HEARTS);
  assert.ok(w.pickups.some((k) => k.kind === 'powder') || w.powder > 0, 'the powder is left behind');
  assert.equal(w.sword, 0);
});

test('the sword takes two points off the boss, and wears out', () => {
  const w = createWorld(arena((b) => b.enemy('boss', 20, G)));
  run(w, 3);
  w.sword = 1;
  const boss = mob(w, 'boss');
  const before = boss.hp;
  boss.x = w.player.x + w.player.w + 8;
  run(w, 1, { fire: true });
  assert.equal(boss.hp, before - 2);
  assert.equal(w.sword, 0);
});

// ------------------------------------------------------------------- bombs

test('a thrown bomb arcs ahead, breaks blocks and beats mobs, and leaves the thrower alone', () => {
  const w = createWorld(arena((b) => b.rect(12, G - 2, 1, 2, Tile.STONE).enemy('chaser', 13, G)));
  run(w, 3);
  w.grenades = 2;
  w.invisible = 600; // so the zombie stays put behind its wall
  const events = run(w, 90, { bomb: true }, (ww) => (ww.invisible = 600));
  assert.ok(has(events, 'bomb-throw'));
  assert.ok(has(events, 'bomb-explode'));
  assert.equal(w.grid.get(12, G - 1), Tile.EMPTY, 'the wall is broken');
  assert.ok(has(events, 'enemy-die'), 'the zombie behind it is beaten');
  assert.equal(w.hearts, START_HEARTS, 'the thrower is unhurt at that range');
});

test('bombs are thrown one at a time, only while there are some', () => {
  const w = createWorld(arena());
  run(w, 3);
  assert.ok(!has(run(w, 30, { bomb: true }), 'bomb-throw'), 'none held');
  run(w, 2); // the button is let go
  w.grenades = 3;
  // Holding the button throws one, not the bagful.
  const held = run(w, BOMB_THROW_COOLDOWN * 4, { bomb: true });
  assert.equal(held.filter((e) => e.type === 'bomb-throw').length, 1);
  assert.equal(w.grenades, 2);
  // A fresh press throws the next, but not before the last has left the hand.
  run(w, 2);
  const quick: WorldEvent[] = [];
  for (let i = 0; i < 6; i++) quick.push(...run(w, 1, { bomb: i % 2 === 0 }));
  assert.equal(quick.filter((e) => e.type === 'bomb-throw').length, 1, 'presses faster than the cooldown throw one');
  run(w, BOMB_THROW_COOLDOWN + 2);
  assert.ok(has(run(w, 1, { bomb: true }), 'bomb-throw'));
  assert.equal(w.grenades, 0);
  run(w, BOMB_THROW_COOLDOWN + 2);
  assert.ok(!has(run(w, 3, { bomb: true }), 'bomb-throw'), 'none left');
});

test('a bomb thrown at a wall you are standing against catches you too', () => {
  const w = createWorld(arena((b) => b.rect(7, G - 3, 1, 3, Tile.BLOCK)));
  run(w, 30, { right: true });
  w.grenades = 1;
  const events = run(w, 40, { bomb: true });
  assert.ok(has(events, 'bomb-explode'));
  assert.equal(w.hearts, START_HEARTS - 1);
});

// ----------------------------------------------------------------- treasure

test('each treasure pays coins, the compass points to the next, and finding all pays a bonus', () => {
  const w = createWorld(arena((b) => b.pickup('treasure', 10, G - 1).pickup('treasure', 16, G - 1)));
  run(w, 3);
  assert.equal(treasureTotal(w), 2);
  const first = nearestTreasure(w)!;
  assert.ok(first.dx > 0 && Math.abs(first.tiles - 4) < 1.5, `the nearer one, about four tiles right (${first.tiles})`);
  let events = run(w, 70, { right: true });
  const found = events.find((e) => e.type === 'treasure') as { found: number; total: number };
  assert.deepEqual([found.found, found.total], [1, 2]);
  assert.equal(w.coins, TREASURE_COINS);
  assert.ok(!has(events, 'treasure-all'));
  assert.ok(nearestTreasure(w)!.dx > 0, 'now it points at the second');
  events = run(w, 80, { right: true });
  assert.ok(has(events, 'treasure-all'));
  assert.equal(w.coins, TREASURE_COINS * 2 + TREASURE_ALL_COINS);
  assert.equal(w.treasure, 2);
  assert.equal(nearestTreasure(w), null);
});

test('treasure taken is given back up with a lost life, so it cannot be farmed', () => {
  const w = createWorld(arena((b) => b.pickup('treasure', 9, G - 1)));
  run(w, 80, { right: true });
  assert.equal(w.treasure, 1);
  const lives = w.lives;
  w.player.y = 9999;
  run(w, 200);
  assert.equal(w.lives, lives - 1);
  assert.equal(w.treasure, 0);
  assert.equal(w.coins, 0);
  assert.ok(w.pickups.some((k) => k.kind === 'treasure'), 'it is back where it was');
});

test('the compass ignores treasure in another area', () => {
  const build = (): Level => {
    const b = new LevelBuilder(60, 40);
    b.area('Top', 'sky', 0, 0, 60, 18).area('Below', 'cave', 0, 22, 60, 18);
    b.ground(0, 59, G).ground(0, 59, 36).spawn(6, G).pickup('treasure', 12, 35);
    return b.build('two');
  };
  const w = createWorld(build);
  run(w, 3);
  assert.equal(nearestTreasure(w), null);
  assert.equal(treasureTotal(w), 1);
});

// ------------------------------------------------------------------ stalker

test('a stalker keeps its distance from a player who is watching it, for a while', () => {
  const w = createWorld(arena((b) => b.enemy('stalker', 16, G)));
  run(w, 3);
  assert.equal(mob(w, 'stalker').hp, STALKER_HP);
  let nearest = Infinity;
  const events = run(w, 120, {}, (ww) => {
    const e = ww.enemies[0];
    if (e) nearest = Math.min(nearest, Math.abs(cx(e) - cx(ww.player)));
  });
  const settled = Math.abs(cx(mob(w, 'stalker')) - cx(w.player));
  assert.ok(nearest > STALKER_NEAR - TILE, `it never crowded in (${nearest} px)`);
  assert.ok(settled >= STALKER_NEAR - 4 && settled <= STALKER_FAR + 22, `it holds its range (${settled} px)`);
  assert.ok(!has(events, 'hurt'));
  assert.equal(mob(w, 'stalker').state, 'stalk');
});

test('a stalker lunges when the player turns away, after a crouch that warns of it', () => {
  const w = createWorld(arena((b) => b.enemy('stalker', 10, G)));
  run(w, 3);
  w.player.facing = -1;
  const events = run(w, 150, {}, (ww) => (ww.player.facing = -1));
  const order = events.map((e) => e.type).filter((t) => t === 'stalker-windup' || t === 'stalker-lunge' || t === 'hurt');
  assert.deepEqual(order.slice(0, 3), ['stalker-windup', 'stalker-lunge', 'hurt']);
  const at = (type: string): number => events.findIndex((e) => e.type === type);
  assert.ok(at('stalker-lunge') > at('stalker-windup'));
});

test('a stalker jumps the first shot, but cannot jump them all', () => {
  const w = createWorld(arena((b) => b.enemy('stalker', 11, G)));
  run(w, 3);
  const events = run(w, 100, { fire: true });
  assert.ok(has(events, 'stalker-dodge'), 'it dodged');
  const e = w.enemies[0];
  assert.ok(!e || e.hp < STALKER_HP, 'but a later shot found it');
  // The very first shot did not land.
  const firstDodge = events.findIndex((x) => x.type === 'stalker-dodge');
  const firstHit = events.findIndex((x) => x.type === 'shot-hit');
  assert.ok(firstHit < 0 || firstDodge < firstHit, 'the dodge came before any hit');
});

test('a stalker steps out from under a player dropping on it, unless it is busy', () => {
  const w = createWorld(arena((b) => b.enemy('stalker', 12, G)));
  run(w, 3);
  const e = mob(w, 'stalker');
  // Dropped from straight overhead.
  w.player.x = e.x + 1;
  w.player.y = e.y - 60;
  w.player.vy = 0;
  w.player.onGround = false;
  let events = run(w, 40);
  assert.ok(!has(events, 'stomp'), 'the stomp missed');
  assert.ok(Math.abs(cx(e) - cx(w.player)) > 10, 'it stepped aside');

  // Caught while it recovers from a lunge, it cannot get away.
  const busy = createWorld(arena((b) => b.enemy('stalker', 12, G)));
  run(busy, 3);
  const b2 = mob(busy, 'stalker');
  b2.state = 'recover';
  b2.timer = 0;
  busy.player.x = b2.x + 1;
  busy.player.y = b2.y - 40;
  busy.player.vy = 0;
  busy.player.onGround = false;
  events = run(busy, 30);
  assert.ok(has(events, 'stomp'));
  assert.ok(has(events, 'enemy-die'));
});

test('a sword or a bomb finishes a stalker at once, and a shot makes it reel', () => {
  const slash = createWorld(arena((b) => b.enemy('stalker', 7, G)));
  run(slash, 3);
  slash.sword = 1;
  mob(slash, 'stalker').x = slash.player.x + slash.player.w + 5;
  assert.ok(has(run(slash, 2, { fire: true }), 'enemy-die'));

  const boom = createWorld(arena((b) => b.enemy('stalker', 11, G)));
  run(boom, 3);
  boom.grenades = 1;
  assert.ok(has(run(boom, 90, { bomb: true }), 'enemy-die'));

  const shot = createWorld(arena((b) => b.enemy('stalker', 9, G)));
  run(shot, 3);
  const e = mob(shot, 'stalker');
  e.dodge = 999; // it has just jumped, so this one lands
  let reeled = false;
  run(shot, 30, { fire: true }, (ww) => {
    const s = ww.enemies[0];
    if (s && s.state === 'hurt') reeled = true;
    if (s && s.state !== 'hurt') s.dodge = 999;
  });
  assert.ok(e.hp < STALKER_HP);
  assert.ok(reeled, 'it reeled back from the hit');
});

test('a stalker never backs off a ledge or into a wall', () => {
  // A table of ground with a pit on each side, and a wall at one end of it.
  const build = (): Level => {
    const b = new LevelBuilder(40, 18);
    b.ground(0, 9, G).ground(14, 23, G).ground(27, 39, G).spawn(15, G).enemy('stalker', 20, G);
    b.rect(23, G - 3, 1, 3, Tile.BLOCK);
    return b.build('table');
  };
  let frames = 0;
  for (const seed of [7, 8, 9, 10, 11, 12]) {
    const w = createWorld(build);
    const next = rng(seed);
    let last: Enemy | null = null;
    for (let f = 0; f < 1500; f++) {
      const r = next();
      // Walk at it and away from it on the same table, jumping now and then.
      const px = w.player.x / TILE;
      const right = px < 15.5 ? true : px > 20.5 ? false : r < 0.5;
      // The player cannot be hurt or knocked off: this is about where the stalker goes.
      w.mercy = 5;
      stepWorld(w, { ...NO_WORLD_INPUT, right, left: !right, jump: r < 0.12, jumpPressed: r < 0.06 });
      frames++;
      if (w.player.y > G * TILE || w.player.x < 14 * TILE || w.player.x > 22 * TILE) {
        w.player.x = 17 * TILE;
        w.player.y = G * TILE - w.player.h;
        w.player.vx = 0;
        w.player.vy = 0;
      }
      const e = w.enemies[0];
      if (!e) {
        // Gone: it must have been stomped, never lost over the edge.
        assert.equal(last?.deathBy, 'stomp', `seed ${seed}, frame ${f}: it vanished without being beaten`);
        break;
      }
      last = e;
      if (e.state === 'dead') continue;
      assert.ok(e.x >= 14 * TILE - 1 && e.x + e.w <= 23 * TILE + 1, `seed ${seed}, frame ${f}: it left its ground (x ${e.x})`);
      assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `seed ${seed}, frame ${f}: in a wall`);
    }
  }
  assert.ok(frames > 1500, `the runs lasted ${frames} frames in all`);
});

test('fuzz: random play among stalkers, with sword and bombs, never breaks the world', () => {
  const build = arena((b) => {
    b.enemy('stalker', 14, G).enemy('stalker', 30, G).enemy('chaser', 22, G).enemy('exploder', 40, G);
    b.rect(18, G - 1, 2, 1, Tile.STONE).rect(26, G - 3, 3, 1, Tile.PLATFORM).bury('sword', 24, G - 1).bury('bombs', 34, G - 1).bury('treasure', 45, G - 1, Tile.STONE);
  });
  for (const seed of [1, 2, 3, 4]) {
    const w = createWorld(build);
    const next = rng(seed);
    w.sword = 6;
    w.grenades = 4;
    for (let f = 0; f < 4 * 60 * STEP_HZ / 60 * 10 && w.mode !== 'gameover'; f++) {
      const r = (): boolean => next() < 0.5;
      stepWorld(w, { ...NO_WORLD_INPUT, left: next() < 0.3, right: r(), jump: r(), jumpPressed: next() < 0.1, run: r(), fire: r(), bomb: next() < 0.2, mine: next() < 0.2, place: next() < 0.1 });
      const where = `seed ${seed}, frame ${f}`;
      assert.ok(Number.isFinite(w.player.x) && Number.isFinite(w.player.y), where);
      const left = w.pickups.filter((k) => k.kind === 'treasure').length;
      assert.ok(w.sword >= 0 && w.grenades >= 0 && w.treasure + left === 1, `${where}: treasure found ${w.treasure}, left ${left}`);
      for (const e of w.enemies) {
        assert.ok(Number.isFinite(e.x) && Number.isFinite(e.y) && Number.isFinite(e.vx), `${where}: ${e.kind}`);
        if (e.state !== 'dead') assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `${where}: ${e.kind} in a wall`);
      }
    }
  }
});

// ------------------------------------------------- found in review, 2026-11-28

test('Up + Mine digs the block overhead, and on up a shaft, for the small hero and the big', () => {
  for (const big of [false, true]) {
    const w = createWorld(arena((b) => b.rect(6, G - 6, 1, 4, Tile.SOIL)));
    w.growPending = big;
    run(w, 6);
    assert.equal(w.big, big);
    // Soil hangs over the head, from two tiles up for the small hero.
    const events = run(w, 200, { up: true, mine: true });
    const mined = events.filter((e) => e.type === 'mined').length;
    assert.ok(mined >= 2, `${big ? 'big' : 'small'} hero dug ${mined} blocks upward`);
    assert.equal(w.grid.get(6, G - 3), Tile.EMPTY);
    assert.ok(w.inv[0]! >= 2, 'and kept the soil');
  }
});

test('all five treasures of the Underdeep can be dug out and taken with the keys alone', () => {
  const w = createWorld(buildLevel2);
  const deep = w.level.areas.findIndex((a) => a.name === 'The Underdeep');
  const X0 = w.level.areas[deep]!.tx;
  const F = 37;
  const seen: WorldEvent[] = [];
  const step = (held: Partial<WorldInput>): void => {
    w.invisible = 1000; // the mobs are another test's business
    stepWorld(w, { ...NO_WORLD_INPUT, ...held });
    seen.push(...w.events);
    assert.notEqual(w.mode, 'dying', `lost at column ${(w.player.x / TILE - X0).toFixed(1)}`);
  };
  /** Stand the hero on the given floor row at a column counted from the Underdeep's wall. */
  const put = (x: number, floorRow: number): void => {
    const p = w.player;
    w.area = deep;
    p.x = (X0 + x) * TILE + 2;
    p.y = floorRow * TILE - p.h;
    p.vx = 0;
    p.vy = 0;
    p.facing = 1;
    step({});
    step({});
  };
  const until = (what: string, held: (f: number) => Partial<WorldInput>, done: () => boolean, limit = 500): void => {
    for (let f = 0; f < limit; f++) {
      if (done()) return;
      step(held(f));
    }
    assert.fail(`${what}: not done after ${limit} frames (column ${(w.player.x / TILE - X0).toFixed(1)}, treasure ${w.treasure})`);
  };
  const col = (): number => (w.player.x + w.player.w / 2) / TILE - X0;
  const unearthed = (): number => seen.filter((e) => e.type === 'unearth' && (e as { kind: string }).kind === 'treasure').length;
  let want = 0;
  const jumpFor = (f: number): Partial<WorldInput> => ({ jump: true, jumpPressed: f % 40 === 0 });

  // 1. In the stone curtain, three rows up: tunnel in under it, dig up, jump.
  put(30, F);
  until('tunnel into the curtain', () => ({ right: true, mine: true }), () => col() >= 33.3);
  until('dig up to the first', () => ({ up: true, mine: true }), () => unearthed() === 1);
  want++;
  until('take the first', jumpFor, () => w.treasure === want, 200);

  // 2. In the lone stone on the island.
  put(62, F);
  until('dig the island stone', () => ({ mine: true }), () => unearthed() === 2);
  want++;
  until('take the second', () => ({ right: true }), () => w.treasure === want, 120);

  // 3. In the rock above the seam.
  put(86, F);
  until('tunnel along the seam', () => ({ right: true, mine: true }), () => col() >= 92.6, 900);
  // Stop under the right column: a walking hero slides a little when the key is let go.
  until(
    'stand under the third',
    () => (col() < 93.35 ? { right: true } : col() > 93.65 ? { left: true } : {}),
    () => col() >= 93.3 && col() <= 93.7 && Math.abs(w.player.vx) < 0.05,
    400,
  );
  until('dig up to the third', () => ({ up: true, mine: true }), () => unearthed() === 3);
  want++;
  until('take the third', jumpFor, () => w.treasure === want, 200);

  // 4. In the stone on the ledge of the den.
  put(110, F - 4);
  until('dig the ledge stone', () => ({ mine: true }), () => unearthed() === 4);
  want++;
  until('take the fourth', () => ({ right: true }), () => w.treasure === want, 120);

  // 5. The hoard, in the open.
  put(131, F);
  want++;
  until('take the hoard', () => ({ right: true }), () => w.treasure === want, 200);

  assert.equal(w.treasure, 5);
  assert.ok(seen.some((e) => e.type === 'treasure-all'));
  assert.ok(w.coins >= 5 * TREASURE_COINS + TREASURE_ALL_COINS);
  assert.equal(nearestTreasure(w), null);
});

test('a stalker climbs a step to reach the player instead of hopping on the spot', () => {
  for (const height of [1, 2]) {
    const w = createWorld(arena((b) => b.rect(15, G - height, 1, height, Tile.BLOCK).enemy('stalker', 22, G)));
    run(w, 3);
    const e = mob(w, 'stalker');
    run(w, 400, {}, (ww) => (ww.mercy = 5));
    assert.ok(e.x < 15 * TILE, `it crossed a wall ${height} high (now at column ${(e.x / TILE).toFixed(1)})`);
  }
});

test('a stalker lunges at a player who only stands and watches, in the end, but never into a wall', () => {
  const open = createWorld(arena((b) => b.enemy('stalker', 10, G)));
  run(open, 3);
  const events = run(open, 260, {}, (ww) => (ww.mercy = 5));
  assert.ok(has(events, 'stalker-lunge'), 'it lost patience');

  // The same, with a wall between them: it waits.
  const walled = createWorld(arena((b) => b.rect(8, G - 4, 1, 4, Tile.BLOCK).enemy('stalker', 10, G)));
  run(walled, 3);
  walled.player.facing = -1;
  const none = run(walled, 400, {}, (ww) => (ww.player.facing = -1));
  assert.ok(!has(none, 'stalker-windup') && !has(none, 'stalker-lunge'));
});

test('the sword does not cut through a wall', () => {
  const w = createWorld(arena((b) => b.rect(7, G - 3, 1, 3, Tile.BLOCK).enemy('chaser', 9, G)));
  run(w, 30, { right: true });
  w.sword = 3;
  const e = mob(w, 'chaser');
  e.x = 8 * TILE + 1; // touching the far side of the wall
  const events = run(w, 3, { fire: true });
  assert.ok(!has(events, 'slash'));
  assert.equal(w.sword, 3);
  assert.equal(e.state === 'dead', false);
});

test('no swing is spent on a boss that cannot be hurt yet', () => {
  const w = createWorld(arena((b) => b.enemy('boss', 20, G)));
  run(w, 3);
  w.sword = 5;
  const boss = mob(w, 'boss');
  const hp = boss.hp;
  for (let f = 0; f < BOSS_INVULN - 5; f++) {
    boss.x = w.player.x + w.player.w + 8;
    boss.state = 'stunned'; // dazed, so it is safe to stand beside
    boss.timer = 0;
    w.mercy = 5;
    run(w, 1, { fire: true });
  }
  assert.equal(boss.hp, hp - 2, 'one stroke landed');
  assert.equal(w.sword, 4, 'and only one swing was used');
});

test('a bomb in the air is dropped when play stops, so it cannot burst somewhere else', () => {
  const w = createWorld(arena());
  run(w, 3);
  w.grenades = 1;
  run(w, 4, { bomb: true });
  assert.equal(w.bombs.length, 1);
  w.player.y = 9999; // a life lost while it is in flight
  const events = run(w, 30);
  assert.ok(has(events, 'die'));
  assert.equal(w.bombs.length, 0);
  assert.ok(!has(events, 'bomb-explode'));
});

test('a checkpoint in another area always counts, and each pays its score once', () => {
  const build = (): Level => {
    const b = new LevelBuilder(60, 40);
    b.area('Top', 'sky', 0, 0, 60, 18).area('Below', 'cave', 0, 22, 60, 18);
    b.ground(0, 59, G).ground(0, 59, 36).spawn(4, G);
    // Listed in the order they come on the way through: top, below, top.
    b.checkpoint(10, G).checkpoint(20, 36).checkpoint(30, G);
    return b.build('two');
  };
  const w = createWorld(build);
  const touch = (i: number): void => {
    const c = w.level.checkpoints[i]!;
    w.area = c.ty > 20 ? 1 : 0;
    w.player.x = c.tx * TILE + 2;
    w.player.y = c.ty * TILE - w.player.h;
    w.player.vy = 0;
    run(w, 2);
  };
  run(w, 3);
  touch(0);
  touch(2); // the tunnel was walked past
  assert.equal(w.checkpoint, 2);
  const score = w.score;
  touch(1); // then gone back for
  assert.equal(w.checkpoint, 1, 'the one below counts, though it is listed earlier');
  assert.ok(w.score > score, 'and pays, the first time');
  w.player.y = 9999;
  run(w, 200);
  assert.equal(w.area, 1, 'a life lost below starts again below');
  const after = w.score;
  touch(2); // back up
  assert.equal(w.checkpoint, 2);
  assert.equal(w.score, after, 'a checkpoint already paid pays nothing more');
  touch(1);
  touch(2);
  assert.equal(w.score, after);
  // Within one area the old rule holds: an earlier one never replaces a later one.
  touch(0);
  assert.equal(w.checkpoint, 2);
});
