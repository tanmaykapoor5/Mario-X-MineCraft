import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER_H, TILE } from '../src/sim/constants.ts';
import { BOSS_CHARGE_WINDUP, BOSS_HP, BOSS_INVULN, BOSS_THROW_WINDUP, bossPhase, type Enemy } from '../src/sim/enemy.ts';
import { Tile } from '../src/sim/grid.ts';
import { LevelBuilder, standAt, type Level } from '../src/sim/level.ts';
import { NO_WORLD_INPUT, START_HEARTS, createWorld, giveCrates, stepWorld, type World, type WorldEvent, type WorldInput } from '../src/sim/world.ts';
import { rng } from './helpers.ts';

const G = 14;

function wi(partial: Partial<WorldInput> = {}): WorldInput {
  return { ...NO_WORLD_INPUT, ...partial };
}

function run(w: World, frames: number, held: Partial<WorldInput> = {}): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, wi({ ...held, jumpPressed: f === 0 && held.jump === true }));
    seen.push(...w.events);
  }
  return seen;
}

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

/** A walled arena 24 tiles wide with the boss on the right and a gate beyond it. */
function arena(extra?: (b: LevelBuilder) => void): () => Level {
  return () => {
    const b = new LevelBuilder(50, 18);
    b.ground(0, 49, G).spawn(12, G);
    b.rect(4, G - 8, 1, 8, Tile.BLOCK);
    b.gate(29, G - 8, 1, 8);
    b.enemy('boss', 24, G);
    b.flag(40, G, 8);
    extra?.(b);
    return b.build('arena');
  };
}

function boss(w: World): Enemy {
  const e = w.enemies.find((x) => x.kind === 'boss');
  assert.ok(e, 'the boss is in the world');
  return e;
}

/** Drop the player onto the boss's head and run until the stomp lands. */
function stompBoss(w: World): WorldEvent[] {
  const e = boss(w);
  w.player.x = e.x + e.w / 2 - w.player.w / 2;
  w.player.y = e.y - PLAYER_H - 12;
  w.player.vx = 0;
  w.player.vy = 0;
  w.mercy = 0;
  return runUntil(w, 40, (_w, seen) => has(seen, 'stomp'));
}

test('the boss shows a bomb throw first, then the bomb bursts and hurts in the open', () => {
  const w = createWorld(arena());
  let events = runUntil(w, 400, (_w, seen) => has(seen, 'boss-windup'));
  assert.ok(has(events, 'boss-windup'));
  events = run(w, BOSS_THROW_WINDUP - 2);
  assert.ok(!has(events, 'boss-throw'), 'nothing is thrown before the wind-up ends');
  events = runUntil(w, 200, (_w, seen) => has(seen, 'bomb-explode'));
  assert.ok(has(events, 'boss-throw'));
  assert.ok(has(events, 'bomb-explode'));
  assert.equal(w.hearts, START_HEARTS - 1, 'a player who stands still is caught');
});

test('a bomb breaks crates but not steel, and a wall between shields the player', () => {
  const w = createWorld(arena());
  run(w, 2);
  const p = w.player;
  const col = Math.floor((p.x + p.w / 2) / TILE);
  w.grid.set(col + 3, G - 1, Tile.CRATE);
  w.grid.set(col + 2, G - 1, Tile.BLOCK);
  w.grid.set(col + 2, G - 2, Tile.BLOCK);
  // A bomb about to land on the far side of the steel.
  w.bombs.push({ x: (col + 4) * TILE, y: (G - 1) * TILE - 6, vx: -1, vy: 2, alive: true });
  const events = runUntil(w, 30, (_w, seen) => has(seen, 'bomb-explode'));
  assert.ok(has(events, 'bomb-explode'));
  assert.equal(w.grid.get(col + 3, G - 1), Tile.EMPTY, 'the crate is gone');
  assert.equal(w.grid.get(col + 2, G - 1), Tile.BLOCK, 'steel stays');
  assert.equal(w.hearts, START_HEARTS, 'the steel wall shielded the player');
});

test('stomping the boss costs it one point, then it is safe for a moment', () => {
  const w = createWorld(arena());
  run(w, 2);
  let events = stompBoss(w);
  assert.ok(has(events, 'boss-hit'));
  assert.equal(boss(w).hp, BOSS_HP - 1);
  assert.ok(w.player.vy < -4, 'a big bounce off its head');
  assert.equal(w.hearts, START_HEARTS, 'the stomp did not hurt the player');
  // A second stomp straight away bounces but does no damage.
  events = stompBoss(w);
  assert.ok(has(events, 'stomp'));
  assert.ok(!has(events, 'boss-hit'));
  assert.equal(boss(w).hp, BOSS_HP - 1);
  run(w, BOSS_INVULN);
  stompBoss(w);
  assert.equal(boss(w).hp, BOSS_HP - 2);
});

test('touching the boss from the side hurts', () => {
  const w = createWorld(arena());
  run(w, 2);
  const e = boss(w);
  w.player.x = e.x - w.player.w + 2;
  w.player.y = e.y + e.h - PLAYER_H;
  const events = run(w, 3);
  assert.ok(has(events, 'hurt'));
});

test('the boss gets faster and starts charging as it is worn down', () => {
  const w = createWorld(arena());
  run(w, 2);
  const e = boss(w);
  assert.equal(bossPhase(e), 1);
  e.hp = Math.floor((BOSS_HP * 2) / 3);
  assert.equal(bossPhase(e), 2);
  e.hp = Math.floor(BOSS_HP / 3);
  assert.equal(bossPhase(e), 3);
  // In the last phase every second attack is a charge.
  const events = runUntil(w, 1200, (_w, seen) => seen.some((x) => x.type === 'boss-windup' && x.attack === 'charge'));
  assert.ok(events.some((x) => x.type === 'boss-windup' && x.attack === 'charge'));
});

test('a charge that ends in a wall leaves the boss dazed and safe to touch', () => {
  const w = createWorld(arena());
  run(w, 2);
  const e = boss(w);
  e.hp = 2;
  e.state = 'windup';
  e.timer = 0;
  e.facing = -1;
  // Stand clear, up on a ledge, so the charge runs to the wall.
  w.grid.set(20, G - 6, Tile.BLOCK);
  const perch = standAt(20, G - 6);
  w.player.x = perch.x;
  w.player.y = perch.y;
  let events = run(w, BOSS_CHARGE_WINDUP + 2);
  assert.ok(has(events, 'boss-charge'));
  events = runUntil(w, 300, (_w, seen) => has(seen, 'boss-stun'));
  assert.ok(has(events, 'boss-stun'));
  assert.equal(e.state, 'stunned');
  assert.equal(e.x, 5 * TILE, 'stopped at the wall');
  const hearts = w.hearts;
  w.player.x = e.x + e.w - 2;
  w.player.y = e.y + e.h - PLAYER_H;
  w.player.vy = 0;
  events = run(w, 3);
  assert.ok(!has(events, 'hurt'));
  assert.equal(w.hearts, hearts);
});

test('beating the boss opens the gate, and the flag can then be reached', () => {
  const w = createWorld(arena());
  run(w, 2);
  assert.equal(w.grid.get(29, G - 1), Tile.BLOCK);
  let seen: WorldEvent[] = [];
  // This test is about the gate, not the fight: the player is hidden, so
  // the boss stands still to be stomped.
  for (let i = 0; i < BOSS_HP; i++) {
    w.invisible = 100000;
    seen = seen.concat(stompBoss(w));
    seen = seen.concat(run(w, BOSS_INVULN + 1));
  }
  w.invisible = 0;
  assert.ok(seen.some((e) => e.type === 'enemy-die' && e.kind === 'boss'));
  assert.ok(has(seen, 'gate-open'));
  for (let ty = G - 8; ty < G; ty++) assert.equal(w.grid.get(29, ty), Tile.EMPTY);
  assert.ok(!w.enemies.some((e) => e.kind === 'boss' && e.state !== 'dead'));
  const start = standAt(27, G);
  w.player.x = start.x;
  w.player.y = start.y;
  w.player.vx = 0;
  w.player.vy = 0;
  runUntil(w, 900, (ww) => ww.mode === 'complete', { right: true });
  assert.equal(w.mode, 'complete');
});

test('the flame gun hurts the boss by one, the better gun by two', () => {
  const flame = createWorld(arena());
  run(flame, 2);
  let e = boss(flame);
  flame.player.x = e.x - 5 * TILE;
  flame.player.facing = 1;
  let events = runUntil(flame, 120, (_w, seen) => has(seen, 'boss-hit'), { fire: true });
  assert.ok(has(events, 'boss-hit'));
  assert.equal(e.hp, BOSS_HP - 1);

  const inferno = createWorld(arena());
  run(inferno, 2);
  inferno.ammo = 4;
  e = boss(inferno);
  inferno.player.x = e.x - 5 * TILE;
  inferno.player.facing = 1;
  events = runUntil(inferno, 120, (_w, seen) => has(seen, 'boss-hit'), { fire: true });
  assert.ok(has(events, 'boss-hit'));
  assert.equal(e.hp, BOSS_HP - 2);
});

test('in its second phase the boss slams, sending a shock wave each way along the floor', () => {
  const w = createWorld(arena());
  run(w, 2);
  const e = boss(w);
  e.hp = Math.floor((BOSS_HP * 2) / 3);
  e.phaseSeen = 2;
  e.state = 'slam';
  e.timer = 0;
  // Watch from a ledge, out of the way.
  w.grid.set(20, G - 6, Tile.BLOCK);
  const perch = standAt(20, G - 6);
  w.player.x = perch.x;
  w.player.y = perch.y;
  const events = runUntil(w, 200, (_w, seen) => has(seen, 'boss-slam'));
  assert.ok(has(events, 'boss-slam'));
  assert.equal(w.waves.length, 2);
  assert.ok(w.waves[0]!.vx < 0 && w.waves[1]!.vx > 0);
  // With the boss gone there are no new waves; these run out or stop at the walls.
  w.enemies = [];
  run(w, 120);
  assert.equal(w.waves.length, 0);
});

test('a shock wave catches a player on the floor but passes under a jump', () => {
  const grounded = createWorld(arena());
  run(grounded, 2);
  grounded.enemies = [];
  const p = grounded.player;
  grounded.waves.push({ x: p.x + 40, y: G * TILE, vx: -2.4, life: 80, alive: true });
  let events = run(grounded, 40);
  assert.ok(has(events, 'hurt'));

  const jumping = createWorld(arena());
  run(jumping, 2);
  jumping.enemies = [];
  jumping.waves.push({ x: jumping.player.x + 40, y: G * TILE, vx: -2.4, life: 80, alive: true });
  run(jumping, 4);
  events = run(jumping, 40, { jump: true });
  assert.ok(!has(events, 'hurt'), 'a jump clears the wave');
  assert.equal(jumping.hearts, START_HEARTS);
});

test('the boss calls in helpers when it reaches a new phase, once each', () => {
  const w = createWorld(arena());
  run(w, 2);
  const e = boss(w);
  e.hp = Math.floor((BOSS_HP * 2) / 3);
  w.invisible = 100000; // watch without being attacked
  let events = run(w, 5);
  assert.ok(has(events, 'boss-phase'));
  assert.equal(events.filter((x) => x.type === 'summon').length, 2);
  assert.equal(w.enemies.filter((x) => x.kind === 'chaser').length, 2);
  events = run(w, 120);
  assert.ok(!has(events, 'boss-phase'), 'announced only once');
  for (const m of w.enemies) assert.ok(!w.grid.boxHitsSolid(m.x, m.y, m.w, m.h), `${m.kind} is in the open`);
  e.hp = Math.floor(BOSS_HP / 3);
  events = run(w, 5);
  assert.equal(events.filter((x) => x.type === 'summon').length, 2);
  assert.ok(w.enemies.some((x) => x.kind === 'exploder'));
});

test('fuzz: a long random fight never breaks the arena', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const r = rng(seed * 311);
    const w = createWorld(
      arena((b) => {
        b.rect(10, G - 3, 3, 1, Tile.PLATFORM).rect(18, G - 3, 3, 1, Tile.PLATFORM);
        b.prize(14, G - 4, 'blaster', 1).prize(16, G - 4, 'flower', 1);
        b.rect(7, G - 1, 2, 1, Tile.SOIL);
      }),
    );
    giveCrates(w, 10);
    let held: Partial<WorldInput> = {};
    let prevJump = false;
    for (let f = 0; f < 7000; f++) {
      if (f % 11 === 0) {
        held = { left: r() < 0.45, right: r() < 0.5, run: r() < 0.5, jump: r() < 0.55, down: r() < 0.15, mine: r() < 0.3, place: r() < 0.4, fire: r() < 0.5 };
      }
      const jump = held.jump === true;
      stepWorld(w, wi({ ...held, jumpPressed: jump && !prevJump }));
      prevJump = jump;
      const where = `seed ${seed} frame ${f} mode ${w.mode}`;
      const p = w.player;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), where);
      if (w.mode === 'play') assert.ok(!w.grid.boxHitsSolid(p.x, p.y, p.w, p.h), `player in a wall: ${where}`);
      for (const e of w.enemies) {
        assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `${e.kind} in a wall: ${where} at ${e.x},${e.y}`);
        assert.ok(e.hp <= BOSS_HP && e.invuln >= 0, where);
      }
      assert.ok(w.bombs.length < 12 && w.waves.length < 12 && w.enemies.length < 12, `runaway objects: ${where}`);
      if (w.mode === 'gameover' && r() < 0.05) held = { ...held, jump: !jump };
    }
  }
});

test('bouncing on the boss again and again pays no coins', () => {
  const w = createWorld(arena());
  run(w, 2);
  const coins = w.coins;
  for (let i = 0; i < 8; i++) {
    // Come down on its head each time without ever landing on the floor.
    const e = boss(w);
    w.player.x = e.x + e.w / 2 - w.player.w / 2;
    w.player.y = e.y - PLAYER_H - 12;
    w.player.vy = 0;
    w.mercy = 0;
    w.hearts = START_HEARTS;
    runUntil(w, 40, (_w, seen) => has(seen, 'stomp'));
  }
  assert.equal(w.coins, coins);
  assert.equal(w.lives, 3);
});

test('the boss has eight health, split three, three and two across its phases', () => {
  assert.equal(BOSS_HP, 8);
  const w = createWorld(arena());
  const e = boss(w);
  const hits = [0, 0, 0];
  for (let hp = BOSS_HP; hp >= 1; hp--) {
    e.hp = hp;
    hits[bossPhase(e) - 1]++;
  }
  assert.deepEqual(hits, [3, 3, 2]);
});

test('the boss shows each attack for at least two thirds of a second before it lands', () => {
  assert.ok(BOSS_THROW_WINDUP >= 40);
  assert.ok(BOSS_CHARGE_WINDUP >= 40);
});
