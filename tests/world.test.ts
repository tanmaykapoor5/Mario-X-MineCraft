import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER_H, TILE } from '../src/sim/constants.ts';
import { Tile, mineFrames } from '../src/sim/grid.ts';
import { LevelBuilder, lodgeDoorX, standAt, type Level } from '../src/sim/level.ts';
import {
  restartLevel,
  BUMP_FRAMES,
  COINS_PER_LIFE,
  DYING_FRAMES,
  END_SCREEN_LOCK,
  MAX_BLOCKS,
  NO_WORLD_INPUT,
  START_LIVES,
  canPlace,
  blockCount,
  createWorld,
  giveCrates,
  giveUp,
  stepWorld,
  type World,
  type WorldEvent,
  type WorldInput,
} from '../src/sim/world.ts';
import { rng } from './helpers.ts';

const G = 14; // ground row in the small test levels

function wi(partial: Partial<WorldInput> = {}): WorldInput {
  return { ...NO_WORLD_INPUT, ...partial };
}

/** Run frames with buttons held; the jump press only counts on the first frame. */
function run(w: World, frames: number, held: Partial<WorldInput> = {}, each?: (w: World, f: number) => void): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, wi({ ...held, jumpPressed: f === 0 && held.jump === true }));
    seen.push(...w.events);
    each?.(w, f);
  }
  return seen;
}

function has(events: WorldEvent[], type: WorldEvent['type']): boolean {
  return events.some((e) => e.type === type);
}

function flat(extra?: (b: LevelBuilder) => void, w = 60, h = 18): () => Level {
  return () => {
    const b = new LevelBuilder(w, h);
    b.ground(0, w - 1, G).spawn(5, G);
    extra?.(b);
    return b.build('test');
  };
}

function settle(w: World): void {
  run(w, 3);
  assert.ok(w.player.onGround, 'player should start on the ground');
}

test('coins are collected on touch and counted once', () => {
  const w = createWorld(flat((b) => b.coins(8, G - 1, 3)));
  settle(w);
  const events = run(w, 200, { right: true });
  assert.equal(w.coins, 3);
  assert.equal(events.filter((e) => e.type === 'coin').length, 3);
  assert.equal(w.grid.get(8, G - 1), Tile.EMPTY);
});

test('every hundredth coin gives a life', () => {
  const w = createWorld(flat((b) => b.coins(8, G - 1, 1)));
  settle(w);
  w.coins = COINS_PER_LIFE - 1;
  const events = run(w, 120, { right: true });
  assert.equal(w.coins, COINS_PER_LIFE);
  assert.equal(w.lives, START_LIVES + 1);
  assert.ok(has(events, 'life'));
});

test('a prize block pays out when hit from below, then is used up', () => {
  const w = createWorld(flat((b) => b.prize(5, G - 4, 'coin', 2)));
  settle(w);
  let events = run(w, 60, { jump: true });
  assert.ok(has(events, 'bump'));
  assert.equal(w.coins, 1);
  assert.equal(w.grid.get(5, G - 4), Tile.PRIZE, 'still has one coin left');
  events = run(w, 60, { jump: true });
  assert.equal(w.coins, 2);
  assert.equal(w.grid.get(5, G - 4), Tile.USED);
  events = run(w, 60, { jump: true });
  assert.equal(w.coins, 2, 'a used block gives nothing');
  assert.ok(!has(events, 'bump'));
});

test('a blocks prize fills the inventory, up to the limit', () => {
  const w = createWorld(flat((b) => b.prize(5, G - 4, 'blocks', 5)));
  settle(w);
  giveCrates(w, MAX_BLOCKS - 2);
  run(w, 60, { jump: true });
  assert.equal(blockCount(w), MAX_BLOCKS);
  assert.equal(w.grid.get(5, G - 4), Tile.USED);
});

test('a bumped brick bounces but stays, and knocks loose a coin resting on it', () => {
  const w = createWorld(flat((b) => b.rect(5, G - 4, 1, 1, Tile.BRICK).coins(5, G - 5)));
  settle(w);
  const events = run(w, 10, { jump: true });
  assert.ok(has(events, 'bump'));
  assert.equal(w.bumps.length, 1);
  assert.equal(w.coins, 1);
  run(w, BUMP_FRAMES + 2);
  assert.equal(w.bumps.length, 0);
  assert.equal(w.grid.get(5, G - 4), Tile.BRICK);
});

test('mining takes time, gives a block, and stops if the button is released', () => {
  const w = createWorld(flat((b) => b.rect(7, G - 2, 1, 2, Tile.SOIL)));
  settle(w);
  run(w, 60, { right: true }); // walk up to the soil
  assert.equal(w.player.x + w.player.w, 7 * TILE);
  const need = mineFrames(Tile.SOIL);
  run(w, need - 1, { mine: true });
  assert.equal(w.grid.get(7, G - 1), Tile.SOIL, 'not broken yet');
  run(w, 1); // let go
  assert.equal(w.mining, null);
  run(w, need - 1, { mine: true });
  assert.equal(w.grid.get(7, G - 1), Tile.SOIL, 'progress was lost on release');
  const events = run(w, 1, { mine: true });
  assert.equal(w.grid.get(7, G - 1), Tile.EMPTY);
  assert.equal(blockCount(w), 1);
  assert.ok(has(events, 'mined'));
});

test('ground, steel, tubes and prize blocks cannot be mined', () => {
  for (const id of [Tile.GROUND, Tile.BLOCK, Tile.PIPE, Tile.PRIZE, Tile.USED]) {
    const w = createWorld(flat((b) => b.rect(7, G - 1, 1, 1, id)));
    settle(w);
    run(w, 60, { right: true });
    run(w, 200, { mine: true });
    assert.equal(w.grid.get(7, G - 1), id);
    assert.equal(blockCount(w), 0);
  }
});

test('mouse aim: tiles out of reach cannot be mined or built on', () => {
  const w = createWorld(flat((b) => b.rect(12, G - 1, 1, 1, Tile.SOIL)));
  settle(w);
  giveCrates(w, 5);
  run(w, 200, { mine: true, aim: { tx: 12, ty: G - 1 } });
  assert.equal(w.grid.get(12, G - 1), Tile.SOIL);
  run(w, 20, { place: true, aim: { tx: 11, ty: G - 1 } });
  assert.equal(w.grid.get(11, G - 1), Tile.EMPTY);
  assert.equal(blockCount(w), 5);
});

test('placing needs a block in hand, an empty supported cell, and room', () => {
  const w = createWorld(flat());
  settle(w);
  const px = Math.floor((w.player.x + w.player.w / 2) / TILE);
  run(w, 20, { place: true, aim: { tx: px + 1, ty: G - 1 } });
  assert.equal(w.grid.get(px + 1, G - 1), Tile.EMPTY, 'no blocks in hand');

  giveCrates(w, 3);
  run(w, 20, { place: true, aim: { tx: px, ty: G - 1 } });
  assert.equal(w.grid.get(px, G - 1), Tile.EMPTY, 'cannot build inside yourself');
  run(w, 20, { place: true, aim: { tx: px + 1, ty: G - 3 } });
  assert.equal(w.grid.get(px + 1, G - 3), Tile.EMPTY, 'cannot build in mid-air');

  const events = run(w, 1, { place: true, aim: { tx: px + 1, ty: G - 1 } });
  assert.equal(w.grid.get(px + 1, G - 1), Tile.CRATE);
  assert.equal(blockCount(w), 2);
  assert.ok(has(events, 'placed'));
  run(w, 20, { place: true, aim: { tx: px + 1, ty: G - 2 } });
  assert.equal(w.grid.get(px + 1, G - 2), Tile.CRATE, 'can stack on a placed block');
  assert.equal(blockCount(w), 1);
});

test('keyboard bridge: down + place extends the floor across a gap', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(10, G, 6, 4, Tile.EMPTY); // a 6-tile pit
    }),
  );
  settle(w);
  giveCrates(w, 10);
  run(w, 900, { right: true, down: true, place: true });
  assert.ok(!w.player.dead && w.mode === 'play', 'should not fall in');
  assert.ok(w.player.x > 16 * TILE, `crossed to ${w.player.x}`);
  for (let tx = 10; tx < 16; tx++) assert.equal(w.grid.get(tx, G), Tile.CRATE);
  assert.equal(blockCount(w), 4);
});

test('keyboard bridge also works at a full run, from any starting position', () => {
  for (let offset = 0; offset < 16; offset += 3) {
    const w = createWorld(flat((b) => b.rect(30, G, 12, 4, Tile.EMPTY), 80));
    settle(w);
    w.player.x += offset;
    giveCrates(w, 20);
    run(w, 700, { right: true, run: true, down: true, place: true });
    assert.equal(w.mode, 'play', `fell in with offset ${offset}`);
    assert.equal(w.lives, START_LIVES, `lost a life with offset ${offset}`);
    assert.ok(w.player.x > 42 * TILE, `crossed with offset ${offset}`);
    assert.equal(blockCount(w), 8);
  }
});

test('keyboard pillar: down + place in the air builds under the feet', () => {
  const w = createWorld(flat());
  settle(w);
  giveCrates(w, 1);
  const tx = Math.floor((w.player.x + w.player.w / 2) / TILE);
  run(w, 70, { jump: true, down: true, place: true });
  assert.equal(w.grid.get(tx, G - 1), Tile.CRATE);
  assert.ok(w.player.onGround);
  assert.equal(w.player.y, (G - 1) * TILE - PLAYER_H, 'standing on the new block');

  // Holding the buttons through a jump stacks a taller pillar.
  giveCrates(w, 3);
  run(w, 90, { jump: true, down: true, place: true });
  assert.equal(blockCount(w), 0);
  assert.ok(w.player.onGround);
  assert.ok(w.player.y < (G - 2) * TILE - PLAYER_H + 1, 'higher than before');
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
});

test('falling in a pit costs a life and returns to the start', () => {
  const w = createWorld(flat((b) => b.rect(9, G, 4, 4, Tile.EMPTY)));
  settle(w);
  const start = { x: w.player.x, y: w.player.y };
  const events: WorldEvent[] = [];
  for (let f = 0; f < 600 && !has(events, 'respawn'); f++) {
    stepWorld(w, wi({ right: true }));
    events.push(...w.events);
  }
  assert.ok(has(events, 'die'));
  assert.ok(has(events, 'respawn'));
  assert.equal(w.lives, START_LIVES - 1);
  assert.equal(w.mode, 'play');
  assert.deepEqual({ x: w.player.x, y: w.player.y }, start);
});

test('the last life leads to game over, and the button restarts the level', () => {
  const w = createWorld(flat((b) => b.rect(9, G, 4, 4, Tile.EMPTY).coins(6, G - 1)));
  settle(w);
  for (let i = 0; i < 4000 && w.mode !== 'gameover'; i++) stepWorld(w, wi({ right: true }));
  assert.equal(w.mode, 'gameover');
  assert.equal(w.lives, 0);

  run(w, 5, { jump: true });
  assert.equal(w.mode, 'gameover', 'the end screen cannot be skipped at once');
  run(w, END_SCREEN_LOCK);
  const events = run(w, 1, { jump: true });
  assert.ok(has(events, 'restart'));
  assert.equal(w.mode, 'play');
  assert.equal(w.lives, START_LIVES);
  assert.equal(w.coins, 0);
  assert.equal(w.grid.get(6, G - 1), Tile.COIN, 'the level is as new');
});

test('a checkpoint saves progress; dying rewinds the level to that moment', () => {
  const w = createWorld(
    flat((b) => {
      b.coins(7, G - 1).checkpoint(10, G).coins(13, G - 1).rect(15, G - 1, 1, 1, Tile.SOIL);
      b.rect(20, G, 4, 4, Tile.EMPTY);
    }),
  );
  settle(w);
  let events: WorldEvent[] = [];
  for (let f = 0; f < 300 && !has(events, 'checkpoint'); f++) {
    stepWorld(w, wi({ right: true }));
    events.push(...w.events);
  }
  assert.ok(has(events, 'checkpoint'));
  assert.equal(w.checkpoint, 0);
  const coinsAtCheckpoint = w.coins;
  assert.equal(coinsAtCheckpoint, 1);

  // Past the checkpoint: take a coin, mine the soil, then fall in the pit.
  for (let i = 0; i < 2000 && w.mode === 'play'; i++) stepWorld(w, wi({ right: true, mine: true }));
  assert.equal(w.mode, 'dying');
  assert.ok(w.coins > coinsAtCheckpoint && blockCount(w) > 0, 'made progress before falling');
  events = run(w, DYING_FRAMES + 1);
  assert.equal(w.lives, START_LIVES - 1);
  assert.equal(w.coins, coinsAtCheckpoint, 'coins rewind');
  assert.equal(blockCount(w), 0, 'blocks rewind');
  assert.equal(w.grid.get(13, G - 1), Tile.COIN, 'the later coin is back');
  assert.equal(w.grid.get(15, G - 1), Tile.SOIL, 'the mined soil is back');
  assert.equal(w.grid.get(7, G - 1), Tile.EMPTY, 'the earlier coin stays collected');
  const at = standAt(10, G);
  assert.deepEqual({ x: w.player.x, y: w.player.y }, at, 'respawned at the checkpoint');
});

test('giving up costs a life and cannot be used to skip a loss', () => {
  const w = createWorld(flat());
  settle(w);
  giveUp(w);
  assert.equal(w.mode, 'dying');
  giveUp(w); // a second press changes nothing
  run(w, DYING_FRAMES + 1);
  assert.equal(w.lives, START_LIVES - 1);
  assert.equal(w.mode, 'play');
});

function tubeLevel(): Level {
  // Upper area rows 0-17, lower area rows 22-39.
  const b = new LevelBuilder(40, 40);
  b.area('Top', 'sky', 0, 0, 40, 18).area('Below', 'cave', 0, 22, 40, 18);
  b.ground(0, 39, G, 21).spawn(3, G);
  b.rect(0, 22, 40, 2, Tile.BLOCK); // cave ceiling
  b.ground(0, 39, 36);
  b.pipe('in', 8, G, 2, 'down', 'cave-out');
  b.pipe('cave-out', 4, 36, 2);
  b.pipeSide('cave-exit', 30, 36, 4, 'top-out');
  b.pipe('top-out', 20, G, 3);
  return b.build('tubes');
}

/** Put the player on top of the entry tube (2 tiles high at columns 8-9). */
function standOnFirstTube(w: World): void {
  const at = standAt(8, G - 2);
  // Feet on the tube top, whatever the player's height.
  const y = at.y + PLAYER_H - w.player.h;
  w.player.x = at.x + 8;
  w.player.y = y;
  run(w, 2);
  assert.ok(w.player.onGround && w.player.y === y, 'standing on the tube');
}

test('standing on a tube without pressing down does nothing', () => {
  const w = createWorld(tubeLevel);
  settle(w);
  standOnFirstTube(w);
  run(w, 60);
  assert.equal(w.mode, 'play');
  // Standing only half on the tube is not enough either.
  w.player.x = 8 * TILE - 8;
  run(w, 30, { down: true });
  assert.equal(w.mode, 'play');
});

test('tubes: down on a tube leads below, the side tube leads back up', () => {
  const w = createWorld(tubeLevel);
  settle(w);
  standOnFirstTube(w);

  let events = run(w, 1, { down: true });
  assert.ok(has(events, 'pipe-in'));
  assert.equal(w.mode, 'pipe');
  events = run(w, 200);
  assert.ok(has(events, 'area'));
  assert.equal(w.mode, 'play');
  assert.equal(w.area, 1);
  assert.equal(w.player.y, 34 * TILE - PLAYER_H, 'standing on the cave tube');
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));

  // Walk right along the cave floor into the side tube.
  for (let i = 0; i < 1500 && w.mode === 'play'; i++) stepWorld(w, wi({ right: true }));
  assert.equal(w.mode, 'pipe');
  run(w, 200);
  assert.equal(w.mode, 'play');
  assert.equal(w.area, 0);
  assert.equal(w.player.y, (G - 3) * TILE - PLAYER_H, 'standing on the exit tube');
  assert.equal(w.lives, START_LIVES);
});

test('blocks stacked on a tube mouth are cleared when the player comes out of it', () => {
  const w = createWorld(tubeLevel);
  settle(w);
  w.grid.set(4, 33, Tile.CRATE);
  w.grid.set(5, 33, Tile.CRATE);
  standOnFirstTube(w);
  run(w, 1, { down: true });
  run(w, 200);
  assert.equal(w.mode, 'play');
  assert.equal(w.grid.get(4, 33), Tile.EMPTY);
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
  giveCrates(w, 5);
  assert.ok(!canPlace(w, 4, 33), 'a tube mouth cannot be built over');
});

test('a big player comes out of a tube with room for their full height', () => {
  const w = createWorld(tubeLevel);
  settle(w);
  // Stack blocks two high on the far mouth.
  for (const tx of [4, 5]) for (const ty of [33, 32]) w.grid.set(tx, ty, Tile.CRATE);
  w.growPending = true;
  run(w, 2);
  assert.ok(w.big);
  standOnFirstTube(w);
  run(w, 1, { down: true });
  assert.equal(w.mode, 'pipe');
  run(w, 300);
  assert.equal(w.mode, 'play');
  assert.ok(w.big);
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
  assert.equal(w.grid.get(4, 32), Tile.EMPTY);
});

test('touching the flag ends the level; a higher grab gives a bigger bonus', () => {
  const low = createWorld(flat((b) => b.flag(15, G, 9)));
  settle(low);
  let events = run(low, 600, { right: true });
  assert.ok(has(events, 'flag'));
  assert.ok(has(events, 'complete'));
  assert.equal(low.mode, 'complete');
  const lowBonus = (events.find((e) => e.type === 'flag') as { bonus: number }).bonus;

  const high = createWorld(flat((b) => b.flag(15, G, 9).stairs(9, G - 1, 5)));
  settle(high);
  events = [];
  // Climb the stairs by jumping and leap at the pole.
  for (let f = 0; f < 900 && high.mode !== 'complete'; f++) {
    stepWorld(high, wi({ right: true, run: true, jump: f % 20 < 14, jumpPressed: f % 20 === 0 }));
    events.push(...high.events);
  }
  assert.equal(high.mode, 'complete');
  const highBonus = (events.find((e) => e.type === 'flag') as { bonus: number }).bonus;
  assert.ok(highBonus > lowBonus, `high ${highBonus} vs low ${lowBonus}`);
  assert.equal(high.coins, highBonus);

  // After the lock, the button asks to move on, once.
  const early = run(high, 3, { jump: true });
  assert.ok(!has(early, 'advance'), 'the clear screen cannot be skipped at once');
  run(high, END_SCREEN_LOCK + 1);
  const pressed = run(high, 1, { jump: true });
  assert.ok(has(pressed, 'advance'));
  assert.equal(high.mode, 'complete');
  run(high, 2);
  const again = run(high, 1, { jump: true });
  assert.ok(!has(again, 'advance'), 'only asked once');
});

test('lives and coins carry into the next level', () => {
  const w = createWorld(flat(), { lives: 5, coins: 42 });
  assert.equal(w.lives, 5);
  assert.equal(w.coins, 42);
  // A game over starts the level again with the coins it began with.
  w.lives = 1;
  giveUp(w);
  run(w, DYING_FRAMES + 1);
  assert.equal(w.mode, 'gameover');
  run(w, END_SCREEN_LOCK + 1);
  run(w, 1, { jump: true });
  assert.equal(w.mode, 'play');
  assert.equal(w.lives, START_LIVES);
  assert.equal(w.coins, 42);
});

test('moving platforms carry the player and never push them into a wall', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(0, G, 60, 4, Tile.EMPTY);
      // The platform's right end travels into the columns where the wall is.
      b.mover(4, G, 24, G, 3, 240);
      b.rect(26, G - 4, 2, 4, Tile.BLOCK);
      b.spawn(6, G);
    }),
  );
  run(w, 3);
  assert.ok(w.player.ride >= 0, 'starts on the platform');
  let stoppedAtWall = false;
  for (let f = 0; f < 600; f++) {
    stepWorld(w, wi());
    assert.equal(w.mode, 'play');
    assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h), `in a wall at frame ${f}`);
    stoppedAtWall ||= w.player.x + w.player.w === 26 * TILE;
  }
  assert.ok(stoppedAtWall, 'the wall held the rider back while the platform slid on');
});

test('a rider is carried sideways at the platform speed', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(0, G, 60, 4, Tile.EMPTY);
      b.rect(3, G, 6, 1, Tile.GROUND);
      b.mover(4, G - 1, 30, G - 1, 4, 300);
      b.spawn(5, G - 1);
    }),
  );
  run(w, 3);
  assert.ok(w.player.ride >= 0, 'starts on the platform');
  const offset = w.player.x - w.platforms[0]!.x;
  run(w, 140, {}, (ww, f) => {
    assert.ok(Math.abs(ww.player.x - ww.platforms[0]!.x - offset) < 1e-6, `slipped at frame ${f}`);
    assert.ok(ww.player.onGround, `left the platform at frame ${f}`);
  });
  assert.ok(w.player.x > 12 * TILE, 'was carried a long way');
});

test('fuzz: random play with mining and building never breaks the world', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const r = rng(seed * 101);
    const W = 70;
    const w = createWorld(() => {
      const b = new LevelBuilder(W, 20);
      b.ground(0, W - 1, 16).spawn(6, 16);
      for (let i = 0; i < 220; i++) {
        const id = [Tile.BRICK, Tile.BLOCK, Tile.SOIL, Tile.STONE, Tile.PLATFORM, Tile.COIN, Tile.CRATE][Math.floor(r() * 7)]!;
        b.rect(Math.floor(r() * W), Math.floor(r() * 16), 1, 1, id);
      }
      for (let i = 0; i < 12; i++) b.prize(Math.floor(r() * W), Math.floor(r() * 14), r() < 0.5 ? 'coin' : 'blocks', 1 + Math.floor(r() * 4));
      b.rect(4, 11, 5, 5, Tile.EMPTY);
      b.rect(30, 16, 3, 4, Tile.EMPTY); // a pit
      b.mover(29, 15, 34, 12, 3, 200);
      b.checkpoint(40, 16).rect(40, 15, 1, 1, Tile.EMPTY);
      return b.build('fuzz');
    });
    giveCrates(w, 10);
    let held: Partial<WorldInput> = {};
    let prevJump = false;
    for (let f = 0; f < 5000; f++) {
      if (f % 9 === 0) {
        const p = w.player;
        const aim = r() < 0.5 ? null : { tx: Math.floor(p.x / TILE) + Math.floor(r() * 9) - 4, ty: Math.floor(p.y / TILE) + Math.floor(r() * 9) - 4 };
        held = { left: r() < 0.4, right: r() < 0.5, run: r() < 0.6, jump: r() < 0.5, down: r() < 0.25, up: r() < 0.15, mine: r() < 0.5, place: r() < 0.5, aim };
      }
      const jump = held.jump === true;
      stepWorld(w, wi({ ...held, jumpPressed: jump && !prevJump }));
      prevJump = jump;
      const p = w.player;
      const where = `seed ${seed} frame ${f} mode ${w.mode} at ${p.x},${p.y}`;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y), where);
      assert.ok(blockCount(w) >= 0 && blockCount(w) <= MAX_BLOCKS, `blocks ${blockCount(w)}: ${where}`);
      assert.ok(w.lives >= 0 && w.coins >= 0, where);
      if (w.mode === 'play') {
        assert.ok(!w.grid.boxHitsSolid(p.x, p.y, p.w, p.h), `inside a solid tile: ${where}`);
      }
      if (w.mode === 'gameover' && r() < 0.05) held = { ...held, jump: !jump };
    }
  }
});

test('after the flag the hero walks to the lodge and goes in at its door', () => {
  const w = createWorld(flat((b) => b.flag(15, G, 9)));
  settle(w);
  const events = run(w, 600, { right: true });
  assert.equal(w.mode, 'complete');
  assert.ok(w.entered, 'the hero went inside');
  const order = events.map((e) => e.type).filter((t) => t === 'flag' || t === 'enter' || t === 'complete');
  assert.deepEqual(order, ['flag', 'enter', 'complete']);
  const centre = w.player.x + w.player.w / 2;
  const door = lodgeDoorX(15);
  assert.ok(centre >= door && centre < door + 4, `stopped at the door (${centre} vs ${door})`);
  assert.equal(w.player.vx, 0);
});

test('a wall built in front of the lodge does not stop the level from ending', () => {
  // The player can climb over the pole and build beyond it before coming back.
  const w = createWorld(flat((b) => b.flag(15, G, 9).rect(17, G - 4, 1, 4, Tile.CRATE)));
  settle(w);
  const events = run(w, 900, { right: true });
  assert.equal(w.mode, 'complete');
  assert.ok(has(events, 'complete'));
  assert.ok(!w.entered, 'the hero stays outside, in view');
  assert.ok(!has(events, 'enter'));
  assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h));
});

test('restarting a level forgets that the lodge was entered', () => {
  const w = createWorld(flat((b) => b.flag(15, G, 9)));
  settle(w);
  run(w, 600, { right: true });
  assert.ok(w.entered);
  restartLevel(w);
  assert.equal(w.entered, false);
  assert.equal(w.flagWait, 0);
  assert.equal(w.mode, 'play');
});
