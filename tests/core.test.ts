import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GUIDE } from '../src/game/guide.ts';
import { LEVELS } from '../src/levels/index.ts';
import { TILE } from '../src/sim/constants.ts';
import { LevelBuilder, type Level } from '../src/sim/level.ts';
import { NO_WORLD_INPUT, createWorld, stepWorld, type World, type WorldEvent } from '../src/sim/world.ts';

// The core of the game, as checks: a 2D platformer where the
// player runs, jumps across platforms and avoids obstacles to reach a flag,
// with three mobs that behave differently: one approaches and explodes when
// close, one chases, and one shoots arrows from a distance.

const G = 14;

function arena(kind: 'chaser' | 'exploder' | 'archer', tx: number): () => Level {
  return () => {
    const b = new LevelBuilder(60, 18);
    b.ground(0, 59, G).spawn(6, G).enemy(kind, tx, G);
    return b.build('core');
  };
}

/** Lets the world run with the player standing still, and records what happened. */
function watch(w: World, frames: number, each?: (w: World) => void): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, { ...NO_WORLD_INPUT });
    seen.push(...w.events);
    each?.(w);
  }
  return seen;
}

const gap = (w: World): number => Math.abs(w.enemies[0]!.x - w.player.x);

test('core: the exploder approaches the player and explodes when it gets close', () => {
  const w = createWorld(arena('exploder', 14));
  const start = gap(w);
  let fuseGap = -1;
  const events = watch(w, 900, (ww) => {
    if (fuseGap < 0 && ww.events.some((e) => e.type === 'fuse-start')) fuseGap = gap(ww);
  });
  assert.ok(fuseGap >= 0, 'it lit its fuse');
  assert.ok(fuseGap < start - 2 * TILE, `it came closer first (${start} to ${fuseGap} px)`);
  assert.ok(fuseGap < 4 * TILE, `the fuse was lit close up (${fuseGap} px)`);
  const lit = events.findIndex((e) => e.type === 'fuse-start');
  const boom = events.findIndex((e) => e.type === 'explode');
  assert.ok(boom > lit, 'then it exploded');
});

test('core: the zombie chases the player', () => {
  const w = createWorld(arena('chaser', 14));
  const start = gap(w);
  const events = watch(w, 600);
  assert.ok(events.some((e) => e.type === 'hurt'), 'it reached the player');
  assert.ok(!events.some((e) => e.type === 'explode' || e.type === 'draw'), 'by walking, not by blast or bow');
  assert.ok(start > 6 * TILE);
});

test('core: the skeleton shoots arrows from a distance', () => {
  const w = createWorld(arena('archer', 15));
  let closest = Infinity;
  let arrows = 0;
  const events = watch(w, 600, (ww) => {
    closest = Math.min(closest, gap(ww));
    arrows = Math.max(arrows, ww.arrows.length);
  });
  assert.ok(events.some((e) => e.type === 'draw'), 'it drew its bow');
  assert.ok(arrows > 0, 'and loosed an arrow');
  assert.ok(closest > 4 * TILE, `without closing in (nearest ${closest} px)`);
});

test('core: every level ends at a flag, and the first level has all three mobs', () => {
  for (const build of LEVELS) assert.ok(build().flag, 'a flag at the end');
  const kinds = new Set(LEVELS[0]!().enemies.map((e) => e.kind));
  for (const kind of ['chaser', 'exploder', 'archer']) assert.ok(kinds.has(kind as never), `Level 1 has the ${kind}`);
});

test('core: the guide names the three mobs so they can be told apart', () => {
  const of = (mob: string) => GUIDE.find((g) => g.mob === mob)!;
  assert.equal(of('chaser').name, 'ZOMBIE');
  assert.match(of('chaser').what, /CHASES/);
  assert.match(of('exploder').group, /EXPLODER/);
  assert.match(of('exploder').what, /CREEPS UP.*EXPLODES/);
  assert.equal(of('archer').name, 'SKELETON');
  assert.match(of('archer').what, /SHOOTS ARROWS/);
  const answers = new Set(['chaser', 'exploder', 'archer'].map((m) => of(m).tip));
  assert.equal(answers.size, 3, 'each has its own answer');
});
