import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER_H, STEP_HZ, TILE } from '../src/sim/constants.ts';
import { KICK_GRACE, SHELL_WAKE, type Enemy } from '../src/sim/enemy.ts';
import { Tile } from '../src/sim/grid.ts';
import { LevelBuilder, standAt, type Level } from '../src/sim/level.ts';
import {
  CRATE_SLOT,
  DYING_FRAMES,
  HURRY_SECONDS,
  MAX_AMMO,
  MAX_BLOCKS,
  MAX_ITEM,
  NO_WORLD_INPUT,
  RECIPES,
  SCORE,
  START_HEARTS,
  START_LIVES,
  TNT_FUSE,
  TNT_SLOT,
  blockCount,
  canCraft,
  craft,
  createWorld,
  giveCrates,
  nightness,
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

/** Put the player in the air above a mob, so they land on it. */
function dropOnto(w: World, e: Enemy): void {
  w.player.x = e.x + e.w / 2 - w.player.w / 2;
  w.player.y = e.y - w.player.h - 12;
  w.player.vx = 0;
  w.player.vy = 0;
  w.mercy = 0;
}

function standPlayer(w: World, tx: number, groundTy: number): void {
  const at = standAt(tx, groundTy);
  w.player.x = at.x;
  w.player.y = at.y + PLAYER_H - w.player.h;
  w.player.vx = 0;
  w.player.vy = 0;
}

// -------------------------------------------------------- score, clock

test('points are scored for coins, prize blocks, stomps and checkpoints', () => {
  const w = createWorld(flat((b) => b.coins(12, G - 1, 2).checkpoint(15, G).prize(18, G - 3, 'coin', 1).enemy('archer', 26, G)));
  assert.equal(w.score, 0);
  runUntil(w, 300, (_w, seen) => has(seen, 'checkpoint'), { right: true });
  assert.equal(w.score, 2 * SCORE.coin + SCORE.checkpoint);
  standPlayer(w, 18, G);
  let before = w.score;
  run(w, 30, { jump: true });
  assert.equal(w.score, before + SCORE.prize + SCORE.coin);
  before = w.score;
  w.invisible = 100000;
  dropOnto(w, mob(w, 'archer'));
  runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  assert.equal(w.score, before + SCORE.stomp);
});

test('the score carries into the next level and rewinds with a lost life', () => {
  const w = createWorld(flat((b) => b.coins(12, G - 1, 3).rect(20, G, 4, 4, Tile.EMPTY)), { score: 5000 });
  assert.equal(w.score, 5000);
  runUntil(w, 900, (ww) => ww.mode === 'dying', { right: true });
  assert.equal(w.score, 5000 + 3 * SCORE.coin);
  run(w, DYING_FRAMES + 1);
  assert.equal(w.mode, 'play');
  assert.equal(w.score, 5000, 'back to the score at the last checkpoint');
});

test('the clock runs down, warns in the last minute, and costs a life at zero', () => {
  const w = createWorld(() => {
    const b = new LevelBuilder(40, 18);
    b.ground(0, 39, G).spawn(5, G).time(HURRY_SECONDS + 2);
    return b.build('short');
  });
  assert.equal(w.timeLeft, (HURRY_SECONDS + 2) * STEP_HZ);
  let events = run(w, 2 * STEP_HZ);
  assert.ok(has(events, 'hurry'));
  assert.equal(events.filter((e) => e.type === 'hurry').length, 1);
  events = runUntil(w, HURRY_SECONDS * STEP_HZ + 10, (ww) => ww.mode !== 'play');
  assert.ok(has(events, 'time-up'));
  assert.equal(w.mode, 'dying');
  run(w, DYING_FRAMES + 1);
  assert.equal(w.lives, START_LIVES - 1);
  assert.equal(w.timeLeft > (HURRY_SECONDS + 1) * STEP_HZ, true, 'the clock starts again for the next try');
});

test('the clock stops at the flag, and the time left is paid as points', () => {
  const w = createWorld(flat((b) => b.flag(14, G, 8).time(100)));
  const events = runUntil(w, 600, (_w, seen) => has(seen, 'flag'), { right: true });
  const flag = events.find((e) => e.type === 'flag') as { timeBonus: number; bonus: number };
  const seconds = Math.floor(w.timeLeft / STEP_HZ);
  assert.equal(flag.timeBonus, seconds * SCORE.timeBonusPerSecond);
  assert.ok(w.score >= flag.timeBonus);
  const left = w.timeLeft;
  run(w, 200);
  assert.equal(w.timeLeft, left, 'the clock does not run after the flag');
});

// ------------------------------------------------------------- hazards

test('spikes hurt and knock back, then leave a moment of safety', () => {
  const w = createWorld(flat((b) => b.rect(13, G - 1, 2, 1, Tile.SPIKE)));
  const events = runUntil(w, 200, (_w, seen) => has(seen, 'hurt'), { right: true });
  assert.ok(has(events, 'hurt'));
  assert.equal(w.hearts, START_HEARTS - 1);
  assert.ok(w.mercy > 0);
  assert.ok(w.player.vx < 0, 'knocked back, away from the spikes');
});

test('spikes can be jumped, and are not solid', () => {
  const w = createWorld(flat((b) => b.rect(13, G - 1, 1, 1, Tile.SPIKE)));
  run(w, 3);
  standPlayer(w, 11, G);
  run(w, 14, { right: true, run: true });
  const events = run(w, 60, { right: true, run: true, jump: true });
  assert.ok(!has(events, 'hurt'));
  assert.ok(w.player.x > 14 * TILE);
  assert.ok(!w.grid.isSolid(13, G - 1));
});

test('lava ends the attempt at once, whatever the hearts', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(14, G, 3, 1, Tile.LAVA);
    }),
  );
  w.hearts = 4;
  const events = runUntil(w, 300, (ww) => ww.mode !== 'play', { right: true });
  assert.ok(has(events, 'burn'));
  assert.equal(w.mode, 'dying');
  run(w, DYING_FRAMES + 1);
  assert.equal(w.lives, START_LIVES - 1);
});

test('a mob that wades into lava is lost', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(14, G, 4, 1, Tile.LAVA);
      b.enemy('chaser', 22, G);
    }),
  );
  w.invisible = 100000;
  const e = mob(w, 'chaser');
  e.x = 15 * TILE;
  e.y = G * TILE - e.h + 6; // sinking into the lava
  const events = run(w, 5);
  assert.ok(events.some((x) => x.type === 'enemy-die' && x.by === 'fall'));
});

test('a lava pit can be bridged; blocks cannot be put into the lava itself', () => {
  const pit = (b: LevelBuilder): void => {
    b.rect(14, G, 4, 1, Tile.EMPTY).rect(14, G + 1, 4, 1, Tile.LAVA);
  };
  const walker = createWorld(flat(pit));
  const fell = runUntil(walker, 400, (ww) => ww.mode !== 'play', { right: true });
  assert.ok(has(fell, 'burn'), 'walking in without a bridge means the lava');

  const builder = createWorld(flat(pit));
  run(builder, 3);
  giveCrates(builder, 8);
  run(builder, 500, { right: true, down: true, place: true });
  assert.equal(builder.mode, 'play');
  assert.equal(builder.lives, START_LIVES);
  assert.ok(builder.player.x > 18 * TILE, 'crossed on the bridge');
  for (let tx = 14; tx < 18; tx++) {
    assert.equal(builder.grid.get(tx, G), Tile.CRATE);
    assert.equal(builder.grid.get(tx, G + 1), Tile.LAVA, 'the lava is still there underneath');
  }
  // Aiming a block straight at lava does nothing.
  const before = blockCount(builder);
  run(builder, 6, { place: true, aim: { tx: 17, ty: G + 1 } });
  assert.equal(blockCount(builder), before);
});

test('an extra-life pickup adds a life, even when hidden inside soil', () => {
  const w = createWorld(flat((b) => b.rect(13, G - 1, 1, 1, Tile.SOIL).pickup('life', 13, G - 1)));
  run(w, 60, { right: true });
  assert.equal(w.lives, START_LIVES, 'out of reach while the soil is there');
  const events = run(w, 120, { right: true, mine: true });
  assert.ok(has(events, 'pickup'));
  assert.ok(has(events, 'life'));
  assert.equal(w.lives, START_LIVES + 1);
});

// -------------------------------------------------------------- beetle

test('a stomped beetle pulls into its shell, and wakes again if left alone', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 16, G)));
  run(w, 2);
  const e = mob(w, 'beetle');
  dropOnto(w, e);
  const events = runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  assert.ok(has(events, 'stomp'));
  assert.equal(e.state, 'shell');
  assert.ok(w.player.vy < 0, 'the player bounces off');
  assert.equal(w.hearts, START_HEARTS);
  assert.equal(w.enemies.length, 1, 'it is not beaten, only hiding');
  standPlayer(w, 4, G);
  run(w, SHELL_WAKE + 5);
  assert.equal(e.state, 'patrol');
});

test('touching a walking beetle from the side hurts', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 13, G)));
  const events = runUntil(w, 300, (_w, seen) => has(seen, 'hurt'), { right: true });
  assert.ok(has(events, 'hurt'));
});

test('a kicked shell slides, bowls over mobs, and rebounds off walls', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('beetle', 14, G);
      b.enemy('archer', 20, G).enemy('chaser', 24, G);
      b.rect(30, G - 4, 1, 4, Tile.BLOCK);
    }),
  );
  w.invisible = 100000;
  run(w, 2);
  const e = mob(w, 'beetle');
  e.state = 'shell';
  e.timer = 0;
  e.x = 14 * TILE;
  // Walk into it from the left: that is a kick.
  w.invisible = 0;
  standPlayer(w, 12, G);
  let events = runUntil(w, 120, (_w, seen) => has(seen, 'kick'), { right: true });
  assert.ok(has(events, 'kick'));
  assert.equal(e.state, 'slide');
  assert.equal(e.facing, 1, 'it slides away from the kicker');
  assert.equal(w.hearts, START_HEARTS, 'kicking does not hurt');
  w.invisible = 100000; // stand back and watch
  events = runUntil(w, 300, (_w, seen) => has(seen, 'shell-bounce'));
  assert.equal(events.filter((x) => x.type === 'enemy-die').length, 2, 'both mobs in its path went down');
  assert.ok(has(events, 'shell-bounce'));
  assert.equal(e.facing, -1, 'it came back off the wall');
  assert.ok(w.score >= 2 * SCORE.kick);
});

test('a sliding shell hurts whoever is in its way, once the kick is over', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 20, G)));
  run(w, 2);
  const e = mob(w, 'beetle');
  e.state = 'slide';
  e.facing = -1;
  e.invuln = 0;
  const events = runUntil(w, 200, (_w, seen) => has(seen, 'hurt'));
  assert.ok(has(events, 'hurt'));
  assert.equal(w.hearts, START_HEARTS - 1);
});

test('a shell cannot hurt its kicker in the first moment', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 16, G)));
  run(w, 2);
  const e = mob(w, 'beetle');
  e.state = 'slide';
  e.facing = 1;
  e.invuln = KICK_GRACE;
  w.player.x = e.x - 4;
  w.player.y = e.y + e.h - w.player.h;
  const events = run(w, 3);
  assert.ok(!has(events, 'hurt'));
  assert.equal(w.hearts, START_HEARTS);
});

test('stomping a sliding shell stops it', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 16, G)));
  run(w, 2);
  const e = mob(w, 'beetle');
  e.state = 'slide';
  e.facing = 1;
  e.invuln = 0;
  // Come down on it while moving the same way, as a running player would.
  dropOnto(w, e);
  w.player.x += 4;
  w.player.vx = 2.5;
  const events = runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  assert.ok(has(events, 'stomp'));
  assert.equal(e.state, 'shell');
  assert.equal(w.hearts, START_HEARTS);
});

test('fire beats a beetle outright', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 15, G).rect(18, G - 3, 1, 3, Tile.BLOCK)));
  run(w, 2);
  w.invisible = 100000;
  w.player.facing = 1;
  const events = runUntil(w, 200, (_w, seen) => has(seen, 'enemy-die'), { fire: true });
  assert.ok(events.some((x) => x.type === 'enemy-die' && x.kind === 'beetle'));
});

// -------------------------------------------------------------- hotbar

test('you keep what you mine, and place what you choose', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(12, G - 1, 1, 1, Tile.SOIL).rect(13, G - 1, 1, 1, Tile.STONE).rect(14, G - 1, 1, 1, Tile.BRICK);
    }),
  );
  run(w, 400, { right: true, mine: true });
  assert.deepEqual(w.inv, [1, 1, 1, 0], 'one each of soil, stone and brick; no crates');
  assert.equal(blockCount(w), 3);
  // Choose stone and build with it.
  standPlayer(w, 20, G);
  const col = Math.ceil((w.player.x + w.player.w) / TILE);
  run(w, 1, { select: 1 });
  assert.equal(w.slot, 1);
  run(w, 2, { place: true, aim: { tx: col, ty: G - 1 } });
  assert.equal(w.grid.get(col, G - 1), Tile.STONE);
  assert.deepEqual(w.inv, [1, 0, 1, 0]);
  // Out of stone: it carries on with whatever is left.
  run(w, 8, { place: true, aim: { tx: col, ty: G - 2 } });
  assert.equal(w.grid.get(col, G - 2), Tile.SOIL);
  assert.equal(blockCount(w), 1);
});

test('choosing a slot ignores nonsense, and the inventory has a limit', () => {
  const w = createWorld(flat());
  run(w, 2);
  for (const bad of [-1, 5, 2.5, Number.NaN]) {
    run(w, 1, { select: bad });
    assert.equal(w.slot, CRATE_SLOT);
  }
  giveCrates(w, MAX_BLOCKS + 50);
  assert.equal(blockCount(w), MAX_BLOCKS);
  // Mining with a full inventory still breaks the block; it is just not kept.
  w.grid.set(12, G - 1, Tile.SOIL);
  run(w, 200, { right: true, mine: true });
  assert.equal(w.grid.get(12, G - 1), Tile.EMPTY);
  assert.equal(blockCount(w), MAX_BLOCKS);
});

// ------------------------------------------------------ drops, crafting

test('an archer drops arrows where it falls, and they drop to the ground', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(14, G - 4, 3, 1, Tile.PLATFORM);
      b.enemy('archer', 15, G - 4);
    }),
  );
  run(w, 2);
  w.invisible = 100000;
  dropOnto(w, mob(w, 'archer'));
  runUntil(w, 60, (_w, seen) => has(seen, 'stomp'));
  const drop = w.pickups.find((k) => k.kind === 'arrows');
  assert.ok(drop, 'arrows were dropped');
  assert.equal(drop.y, (G - 5) * TILE, 'resting on the plank it stood on');
  standPlayer(w, 4, G);
  run(w, 30);
  const still = w.pickups.find((k) => k.kind === 'arrows');
  assert.ok(still && !still.falls);
  // Walk onto the plank and take them.
  standPlayer(w, 15, G - 4);
  const events = run(w, 5);
  assert.ok(has(events, 'pickup'));
  assert.equal(w.quiver, 3);
});

test('a drop over a pit falls away and is gone', () => {
  const w = createWorld(flat((b) => b.rect(20, G, 3, 4, Tile.EMPTY)));
  run(w, 2);
  w.pickups.push({ kind: 'powder', x: 21 * TILE, y: (G - 2) * TILE, taken: false, age: 99, falls: true });
  run(w, 200);
  assert.equal(w.pickups.length, 0);
});

test('an exploder leaves powder behind when it blows', () => {
  const w = createWorld(flat((b) => b.enemy('exploder', 30, G).rect(26, G - 4, 1, 4, Tile.BLOCK).rect(34, G - 4, 1, 4, Tile.BLOCK)));
  run(w, 2);
  standPlayer(w, 22, G);
  const e = mob(w, 'exploder');
  e.state = 'fuse';
  e.fuse = 3;
  e.fuseLocked = true;
  const events = run(w, 30);
  assert.ok(has(events, 'explode'));
  assert.ok(w.pickups.some((k) => k.kind === 'powder'));
});

test('crafting: TNT from powder and a crate, fire arrows from arrows, a crate from soil', () => {
  const w = createWorld(flat());
  run(w, 2);
  for (let i = 0; i < RECIPES.length; i++) assert.ok(!canCraft(w, i), `nothing can be made from nothing (${RECIPES[i]!.name})`);
  assert.ok(!craft(w, 0));

  w.powder = 1;
  assert.ok(!canCraft(w, 0), 'TNT needs a crate too');
  giveCrates(w, 2);
  assert.ok(craft(w, 0));
  assert.deepEqual([w.tnt, w.powder, w.inv[CRATE_SLOT]], [1, 0, 1]);
  assert.equal(w.slot, TNT_SLOT, 'the new TNT is ready to place');

  w.quiver = 5;
  assert.ok(craft(w, 1));
  assert.deepEqual([w.ammo, w.quiver], [4, 2]);
  assert.ok(!craft(w, 1), 'not enough arrows for another');

  w.inv[0] = 3;
  assert.ok(craft(w, 2));
  assert.deepEqual(w.inv, [1, 0, 0, 2]);

  assert.ok(!craft(w, 99) && !craft(w, -1), 'an unknown recipe makes nothing');
  // Nothing is made if there is no room for it.
  w.tnt = MAX_ITEM;
  w.powder = 1;
  assert.ok(!canCraft(w, 0));
  w.ammo = MAX_AMMO;
  w.quiver = 3;
  assert.ok(!canCraft(w, 1));
});

// ----------------------------------------------------------------- TNT

test('TNT is placed like a block, lit by fire, and blows after its fuse', () => {
  const w = createWorld(flat((b) => b.rect(17, G - 2, 2, 2, Tile.SOIL).rect(20, G - 1, 1, 1, Tile.BLOCK)));
  run(w, 2);
  w.tnt = 1;
  w.slot = TNT_SLOT;
  run(w, 2, { place: true, aim: { tx: 13, ty: G - 1 } });
  assert.equal(w.grid.get(13, G - 1), Tile.TNT);
  assert.equal(w.tnt, 0);
  // Step back and shoot it.
  standPlayer(w, 6, G);
  w.player.facing = 1;
  let events = runUntil(w, 120, (_w, seen) => has(seen, 'tnt-lit'), { fire: true });
  assert.ok(has(events, 'tnt-lit'));
  assert.equal(w.primed.length, 1);
  events = run(w, TNT_FUSE - 2);
  assert.ok(!has(events, 'tnt-explode'), 'not before the fuse runs out');
  events = run(w, 6);
  assert.ok(has(events, 'tnt-explode'));
  assert.equal(w.grid.get(13, G - 1), Tile.EMPTY);
  assert.equal(w.primed.length, 0);
  assert.equal(w.grid.get(13, G), Tile.GROUND, 'the ground is untouched');
  assert.equal(w.hearts, START_HEARTS, 'far enough away to be safe');
});

test('a TNT blast breaks blocks, beats mobs, hurts a player in the open, and sets off more TNT', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(20, G - 1, 1, 1, Tile.TNT).rect(22, G - 1, 1, 1, Tile.TNT);
      b.rect(19, G - 2, 1, 2, Tile.SOIL).rect(18, G - 1, 1, 1, Tile.BLOCK);
      b.enemy('archer', 24, G);
    }),
  );
  run(w, 2);
  standPlayer(w, 21, G);
  w.primed.push({ tx: 20, ty: G - 1, t: 2 });
  const events = run(w, 40);
  assert.equal(events.filter((e) => e.type === 'tnt-explode').length, 2, 'the second went off from the first');
  assert.equal(w.grid.get(19, G - 1), Tile.EMPTY, 'soil is gone');
  assert.equal(w.grid.get(18, G - 1), Tile.BLOCK, 'steel stays');
  assert.equal(w.grid.get(22, G - 1), Tile.EMPTY);
  assert.ok(events.some((e) => e.type === 'enemy-die' && e.kind === 'archer'));
  assert.ok(has(events, 'hurt') || has(events, 'die'));
});

test('lit TNT that is mined in time does not go off, and is kept', () => {
  const w = createWorld(flat((b) => b.rect(12, G - 1, 1, 1, Tile.TNT)));
  run(w, 2);
  w.primed.push({ tx: 12, ty: G - 1, t: 200 });
  const events = run(w, 120, { right: true, mine: true });
  assert.ok(!has(events, 'tnt-explode'));
  assert.equal(w.grid.get(12, G - 1), Tile.EMPTY);
  assert.equal(w.tnt, 1);
  assert.equal(w.primed.length, 0);
  run(w, 300);
  assert.equal(w.hearts, START_HEARTS);
});

test('an exploder next to TNT sets it off', () => {
  const w = createWorld(flat((b) => b.enemy('exploder', 30, G).rect(31, G - 1, 1, 1, Tile.TNT).rect(26, G - 4, 1, 4, Tile.BLOCK).rect(35, G - 4, 1, 4, Tile.BLOCK)));
  run(w, 2);
  standPlayer(w, 22, G);
  const e = mob(w, 'exploder');
  e.state = 'fuse';
  e.fuse = 3;
  e.fuseLocked = true;
  const events = run(w, 60);
  assert.ok(has(events, 'explode'));
  assert.ok(has(events, 'tnt-explode'));
});

// ----------------------------------------------------------- day, night

test('levels without a cycle are always day; with one, night comes and mobs quicken', () => {
  const plain = createWorld(flat());
  run(plain, 3000);
  assert.equal(nightness(plain), 0);

  const make = (cycle: boolean) =>
    createWorld(() => {
      const b = new LevelBuilder(200, 18);
      b.ground(0, 199, G).spawn(5, G).enemy('beetle', 100, G).time(900);
      if (cycle) b.dayNight();
      return b.build('cycle');
    });
  const w = make(true);
  assert.equal(nightness(w), 0);
  const events = runUntil(w, 6000, (_w, seen) => has(seen, 'nightfall'));
  assert.ok(has(events, 'nightfall'));
  assert.ok(nightness(w) > 0.5);
  run(w, 600);
  assert.equal(nightness(w), 1);
  const later = runUntil(w, 6000, (_w, seen) => has(seen, 'daybreak'));
  assert.ok(has(later, 'daybreak'));

  // The same mob covers more ground in the dark.
  const speedAt = (ww: World, tick: number): number => {
    ww.tick = tick;
    const e = mob(ww, 'beetle');
    ww.player.x = e.x - 10 * TILE; // near enough to be awake, too far to touch
    ww.invisible = 100000;
    run(ww, 5);
    const x0 = e.x;
    run(ww, 20);
    return Math.abs(e.x - x0);
  };
  const day = speedAt(make(true), 10);
  const night = speedAt(make(true), 50 * 60);
  assert.ok(night > day * 1.2, `night ${night} vs day ${day}`);
});

// ---------------------------------------------------------------- fuzz

test('fuzz: random play with every feature never breaks the world', () => {
  for (let seed = 1; seed <= 16; seed++) {
    const r = rng(seed * 4409);
    const W = 90;
    const w = createWorld(() => {
      const b = new LevelBuilder(W, 20);
      b.ground(0, W - 1, 16).spawn(6, 16).dayNight().time(200);
      for (let i = 0; i < 200; i++) {
        const id = [Tile.BRICK, Tile.BLOCK, Tile.SOIL, Tile.STONE, Tile.PLATFORM, Tile.COIN, Tile.CRATE, Tile.TNT, Tile.SPIKE][Math.floor(r() * 9)]!;
        b.rect(Math.floor(r() * W), Math.floor(r() * 16), 1, 1, id);
      }
      b.rect(4, 11, 5, 5, Tile.EMPTY);
      b.rect(50, 16, 3, 4, Tile.EMPTY);
      b.rect(60, 16, 3, 1, Tile.LAVA);
      const kinds = ['chaser', 'exploder', 'archer', 'beetle'] as const;
      for (let i = 0; i < 14; i++) {
        const tx = 10 + Math.floor(r() * (W - 14));
        b.rect(tx, 14, 1, 2, Tile.EMPTY).rect(tx, 16, 1, 1, Tile.GROUND);
        b.enemy(kinds[i % 4]!, tx, 16, r() < 0.5 ? 1 : -1);
      }
      for (let i = 0; i < 8; i++) {
        b.prize(Math.floor(r() * W), 5 + Math.floor(r() * 8), (['flower', 'bolt', 'blaster', 'grow', 'life'] as const)[i % 5]!, 1);
      }
      b.pickup('powder', 9, 15).pickup('arrows', 20, 15).pickup('grow', 7, 15);
      b.checkpoint(30, 16).rect(30, 14, 1, 2, Tile.EMPTY);
      return b.build('fuzz');
    });
    giveCrates(w, 12);
    w.powder = 3;
    let held: Partial<WorldInput> = {};
    let prevJump = false;
    for (let f = 0; f < 6000; f++) {
      if (f % 9 === 0) {
        const p = w.player;
        const aim = r() < 0.5 ? null : { tx: Math.floor(p.x / TILE) + Math.floor(r() * 9) - 4, ty: Math.floor(p.y / TILE) + Math.floor(r() * 9) - 4 };
        held = {
          left: r() < 0.35,
          right: r() < 0.55,
          run: r() < 0.6,
          jump: r() < 0.5,
          down: r() < 0.2,
          up: r() < 0.15,
          mine: r() < 0.4,
          place: r() < 0.4,
          fire: r() < 0.5,
          aim,
          select: r() < 0.3 ? Math.floor(r() * 7) - 1 : null,
        };
        if (r() < 0.2) craft(w, Math.floor(r() * 4));
      }
      const jump = held.jump === true;
      stepWorld(w, wi({ ...held, jumpPressed: jump && !prevJump }));
      prevJump = jump;
      const p = w.player;
      const where = `seed ${seed} frame ${f} mode ${w.mode}`;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(w.score), where);
      for (const n of w.inv) assert.ok(Number.isInteger(n) && n >= 0, `inventory ${w.inv}: ${where}`);
      assert.ok(blockCount(w) <= MAX_BLOCKS, `too many blocks: ${where}`);
      assert.ok(w.tnt >= 0 && w.tnt <= MAX_ITEM && w.powder >= 0 && w.quiver >= 0 && w.ammo <= MAX_AMMO, `items: ${where}`);
      assert.ok(w.slot >= 0 && w.slot <= TNT_SLOT && w.timeLeft >= 0 && w.score >= 0 && w.lives >= 0, where);
      if (w.mode === 'play') assert.ok(!w.grid.boxHitsSolid(p.x, p.y, p.w, p.h), `player inside a solid tile: ${where} at ${p.x},${p.y}`);
      for (const e of w.enemies) assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `${e.kind} inside a solid tile: ${where} at ${e.x},${e.y}`);
      for (const q of w.primed) assert.equal(w.grid.get(q.tx, q.ty), Tile.TNT, `lit TNT that is not there: ${where}`);
      assert.ok(w.pickups.length < 60 && w.primed.length < 60, `runaway objects: ${where}`);
      if (w.mode === 'gameover' && r() < 0.05) held = { ...held, jump: !jump };
    }
  }
});

test('a sliding shell breaks apart after a few wall hits, so it cannot rattle about for ever', () => {
  const w = createWorld(flat((b) => b.enemy('beetle', 30, G).rect(26, G - 2, 1, 2, Tile.BLOCK).rect(34, G - 2, 1, 2, Tile.BLOCK)));
  run(w, 2);
  standPlayer(w, 20, G);
  const e = mob(w, 'beetle');
  e.state = 'slide';
  e.facing = 1;
  const events = run(w, 400);
  assert.equal(events.filter((x) => x.type === 'shell-bounce').length, 3);
  assert.equal(w.enemies.length, 0, 'the shell is gone');
});
