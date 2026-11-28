import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildLevel1 } from '../src/levels/level1.ts';
import { buildLevel2 } from '../src/levels/level2.ts';
import { buildLevel3 } from '../src/levels/level3.ts';
import { PLAYER_H, STEP_HZ, TILE } from '../src/sim/constants.ts';
import { BOSS_CHARGE_MAX, BOSS_CHARGE_SPEED, BOSS_HP, BOSS_W, bossPhase, type Enemy } from '../src/sim/enemy.ts';
import { Grid, Tile } from '../src/sim/grid.ts';
import { LevelBuilder, standAt, type Level } from '../src/sim/level.ts';
import {
  COINS_PER_LIFE,
  DYING_FRAMES,
  END_SCREEN_LOCK,
  NO_WORLD_INPUT,
  SCORE,
  START_HEARTS,
  START_LIVES,
  createWorld,
  giveCrates,
  giveUp,
  stepWorld,
  type World,
  type WorldEvent,
  type WorldInput,
} from '../src/sim/world.ts';

// Each test here pins down a fault found in review, so it cannot return.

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

function standPlayer(w: World, tx: number, groundTy: number): void {
  const at = standAt(tx, groundTy);
  w.player.x = at.x;
  w.player.y = at.y + PLAYER_H - w.player.h;
  w.player.vx = 0;
  w.player.vy = 0;
}

function boss(w: World): Enemy {
  const e = w.enemies.find((x) => x.kind === 'boss');
  assert.ok(e, 'the boss is in the world');
  return e;
}

// ------------------------------------------------------- over the top

test('the top of the map is a ceiling', () => {
  const g = new Grid(10, 10);
  assert.ok(g.isSolid(3, -1));
  assert.ok(g.isSolid(3, -50));
  assert.ok(!g.isSolid(3, 0));
});

test('a wall that reaches the top of the map cannot be climbed over with blocks', () => {
  const w = createWorld(flat((b) => b.rect(20, 0, 1, G, Tile.BLOCK)));
  run(w, 3);
  standPlayer(w, 19, G);
  giveCrates(w, 30);
  // Build a pillar under each jump, then try to hop the wall, over and over.
  for (let i = 0; i < 40; i++) {
    run(w, 34, { jump: true, down: true, place: true });
    run(w, 30, { jump: true, right: true });
    assert.ok(w.player.y >= 0, `the player went above the map (y ${w.player.y})`);
    assert.ok(w.player.x + w.player.w <= 20 * TILE, `the player got past the wall (x ${w.player.x})`);
  }
});

test('in Level 3 the boss gate cannot be passed while the boss lives', () => {
  const w = createWorld(buildLevel3);
  run(w, 3);
  const gate = w.level.gate!;
  w.invisible = 100000; // nothing interferes with the attempt
  standPlayer(w, gate.tx - 1, 15);
  giveCrates(w, 30);
  for (let i = 0; i < 40; i++) {
    w.invisible = 100000;
    run(w, 34, { jump: true, down: true, place: true });
    run(w, 30, { jump: true, right: true });
    assert.ok(w.player.x + w.player.w <= gate.tx * TILE, `the player got past the gate (x ${w.player.x})`);
  }
  assert.equal(w.mode, 'play');
  assert.equal(boss(w).hp, BOSS_HP);
});

// ------------------------------------------------------------ the boss

test('the boss cannot be shot dead from the door: it comes for whoever hurts it', () => {
  const w = createWorld(buildLevel3);
  run(w, 3);
  standPlayer(w, 47, 15);
  w.player.facing = 1;
  w.ammo = 12;
  const e = boss(w);
  const x0 = e.x;
  const seen: WorldEvent[] = [];
  // One shot a second, standing still, as in the report.
  for (let f = 0; f < 12 * STEP_HZ && w.mode === 'play' && e.state !== 'dead'; f++) {
    stepWorld(w, wi({ fire: f % STEP_HZ === 0 }));
    seen.push(...w.events);
  }
  assert.ok(has(seen, 'boss-hit'), 'the shots do reach it');
  assert.ok(e.provoked);
  assert.ok(has(seen, 'boss-windup'), 'it fights back');
  assert.ok(e.x < x0 - 2 * TILE || has(seen, 'hurt') || has(seen, 'shrink'), 'it closes in or lands a hit');
});

test('the boss cannot be bounced on to death by holding jump', () => {
  const w = createWorld(buildLevel3);
  run(w, 3);
  const e = boss(w);
  w.player.x = e.x + e.w / 2 - w.player.w / 2;
  w.player.y = e.y - w.player.h - 6;
  w.player.vy = 0;
  const seen: WorldEvent[] = [];
  let prevJump = false;
  // Jump held, steering toward its centre, for the 13 seconds the report took to kill it.
  for (let f = 0; f < 13 * STEP_HZ && w.mode === 'play'; f++) {
    const dx = e.x + e.w / 2 - (w.player.x + w.player.w / 2);
    stepWorld(w, wi({ jump: true, jumpPressed: !prevJump, left: dx < -2, right: dx > 2 }));
    prevJump = true;
    seen.push(...w.events);
  }
  const hits = seen.filter((x) => x.type === 'boss-hit').length;
  assert.ok(e.state !== 'dead', 'the boss is still standing');
  assert.ok(hits <= 4, `it took ${hits} hits in 13 seconds`);
  assert.ok(seen.some((x) => x.type === 'boss-throw' || x.type === 'boss-slam' || x.type === 'boss-charge'), 'it got its attacks off');
});

test('a hit does not interrupt an attack the boss has begun', () => {
  const w = createWorld(buildLevel3);
  run(w, 3);
  const e = boss(w);
  standPlayer(w, 58, 15);
  e.state = 'throw';
  e.timer = 0;
  w.ammo = 2;
  w.player.facing = 1;
  const seen = runUntil(w, 120, (_w, s) => has(s, 'boss-throw'), { fire: true });
  assert.ok(has(seen, 'boss-hit'));
  assert.ok(has(seen, 'boss-throw'), 'the bomb is still thrown');
});

test('the boss never leaves its hall, whatever it is doing', () => {
  const w = createWorld(buildLevel3);
  run(w, 3);
  const e = boss(w);
  e.hp = Math.floor((BOSS_HP * 2) / 3); // second phase: it slams
  e.phaseSeen = 2;
  assert.equal(bossPhase(e), 2);
  e.x = 50 * TILE;
  // The player taunts it from the approach, just outside.
  for (let f = 0; f < 3000; f++) {
    w.hearts = START_HEARTS;
    w.mercy = 2;
    if (f % 200 === 0) standPlayer(w, 44, 13);
    stepWorld(w, wi());
    assert.ok(e.x >= 47 * TILE, `the boss left the hall at frame ${f} (x ${e.x / TILE})`);
    assert.ok(e.y + e.h <= 15 * TILE + 0.01, `the boss left the hall floor at frame ${f}`);
  }
  assert.equal(w.grid.get(w.level.gate!.tx, 14), Tile.BLOCK, 'the gate is still shut');
});

test('lava does not take the boss, and a boss that is lost still opens its gate', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(20, G, 3, 1, Tile.LAVA);
      b.enemy('boss', 20, G);
      b.gate(40, G - 8, 1, 8);
    }),
  );
  w.invisible = 100000;
  run(w, 3);
  const e = boss(w);
  e.y = G * TILE - e.h + 8; // waist-deep in the lava
  run(w, 30);
  assert.ok(e.alive && e.state !== 'dead', 'the boss shrugs off lava');
  // If it does somehow fall out of the level, the way on must open.
  e.y = 18 * TILE + 40;
  const events = run(w, 3);
  assert.ok(has(events, 'gate-open'));
  assert.equal(w.grid.get(40, G - 1), Tile.EMPTY);
});

// ---------------------------------------------------------------- lives

test('a hidden life after a checkpoint cannot be taken again on every retry', () => {
  const w = createWorld(flat((b) => b.checkpoint(12, G).coins(14, G - 1, 5).pickup('life', 20, G - 1)));
  let most = w.lives;
  const lives: number[] = [];
  for (let i = 0; i < 12 && w.mode !== 'gameover'; i++) {
    runUntil(w, 600, (ww) => ww.player.x > 22 * TILE || ww.mode !== 'play', { right: true });
    most = Math.max(most, w.lives);
    giveUp(w);
    run(w, DYING_FRAMES + 1);
    lives.push(w.lives);
  }
  assert.equal(most, START_LIVES + 1, 'the life is given once');
  assert.equal(w.mode, 'gameover', `the lives ran out (${lives.join(', ')})`);
  // A full restart puts the life back.
  run(w, END_SCREEN_LOCK + 1);
  run(w, 1, { jump: true });
  assert.equal(w.mode, 'play');
  assert.ok(w.pickups.some((k) => k.kind === 'life'));
  runUntil(w, 600, (ww) => ww.lives > START_LIVES, { right: true });
  assert.equal(w.lives, START_LIVES + 1);
});

test('a hundred-coin mark pays its life once, however often it is crossed', () => {
  const w = createWorld(
    flat((b) => b.checkpoint(12, G).coins(14, G - 1, 5)),
    { coins: COINS_PER_LIFE - 4 },
  );
  const seenLives: number[] = [];
  for (let i = 0; i < 6 && w.mode !== 'gameover'; i++) {
    runUntil(w, 600, (ww) => ww.player.x > 20 * TILE || ww.mode !== 'play', { right: true });
    seenLives.push(w.lives);
    giveUp(w);
    run(w, DYING_FRAMES + 1);
  }
  assert.equal(seenLives[0], START_LIVES + 1, 'the mark pays the first time');
  assert.equal(w.mode, 'gameover', `lives then only fall (${seenLives.join(', ')})`);
});

// ---------------------------------------------------------- checkpoints

test('a checkpoint pays once, and an earlier one never replaces a later one', () => {
  const w = createWorld(flat((b) => b.checkpoint(14, G).checkpoint(20, G)));
  runUntil(w, 900, (ww) => ww.checkpoint === 1, { right: true });
  assert.equal(w.checkpoint, 1);
  const score = w.score;
  assert.equal(score, 2 * SCORE.checkpoint);
  // Back and forth across both, many times.
  for (let i = 0; i < 6; i++) {
    runUntil(w, 600, (ww) => ww.player.x < 12 * TILE, { left: true });
    runUntil(w, 600, (ww) => ww.player.x > 22 * TILE, { right: true });
  }
  assert.equal(w.checkpoint, 1);
  assert.equal(w.score, score);
  giveUp(w);
  run(w, DYING_FRAMES + 1);
  assert.deepEqual({ x: w.player.x, y: w.player.y }, standAt(20, G), 'the retry starts at the later checkpoint');
});

// ----------------------------------------------------------- time bonus

test('losing a life to restart the clock does not raise the time bonus', () => {
  const make = (): World => createWorld(flat((b) => b.checkpoint(12, G).flag(40, G, 8).time(120)));
  const bonusAfter = (w: World, giveUpFirst: boolean): number => {
    runUntil(w, 300, (ww) => ww.checkpoint === 0, { right: true });
    run(w, 60 * STEP_HZ); // a minute goes by
    if (giveUpFirst) {
      giveUp(w);
      run(w, DYING_FRAMES + 1);
    }
    const events = runUntil(w, 3000, (_w, seen) => has(seen, 'flag'), { right: true });
    return (events.find((e) => e.type === 'flag') as { timeBonus: number }).timeBonus;
  };
  const honest = bonusAfter(make(), false);
  const cheat = bonusAfter(make(), true);
  assert.ok(honest > 0);
  assert.ok(cheat <= honest, `giving up paid ${cheat} against ${honest}`);
});

// ------------------------------------------------------------- the shell

test('a kicked shell pays once for each mob it meets, an exploder included', () => {
  const w = createWorld(
    flat((b) => {
      b.enemy('beetle', 20, G).enemy('exploder', 24, G);
      b.rect(30, G - 3, 1, 3, Tile.BLOCK);
    }),
  );
  w.invisible = 100000;
  run(w, 3);
  standPlayer(w, 14, G); // near enough that everything on screen is awake
  const shell = w.enemies.find((e) => e.kind === 'beetle')!;
  shell.state = 'slide';
  shell.facing = 1;
  const before = w.score;
  const events = runUntil(w, 120, (_w, seen) => has(seen, 'shell-bounce'));
  assert.ok(has(events, 'shell-bounce'), 'the shell passed the exploder and reached the wall');
  assert.equal(w.score - before, SCORE.kick);
});

// ------------------------------------------------------------------ mobs

test('a chaser does not throw itself into a gap it cannot clear', () => {
  const w = createWorld(
    flat((b) => {
      b.rect(20, G, 3, 4, Tile.EMPTY); // three tiles: too far for it
      b.enemy('chaser', 26, G);
    }),
  );
  standPlayer(w, 16, G);
  w.mercy = 100000; // watch it without being hurt
  const e = w.enemies[0]!;
  for (let f = 0; f < 900; f++) {
    w.mercy = 100000;
    stepWorld(w, wi());
    assert.ok(w.enemies.includes(e) && e.alive, `the chaser was lost at frame ${f}`);
    assert.ok(e.x >= 23 * TILE - 1, `the chaser went over the edge at frame ${f}`);
  }
});

test('a mob that falls down a pit is removed, not left hanging below the screen', () => {
  const w = createWorld(flat((b) => b.rect(20, G, 4, 4, Tile.EMPTY).enemy('beetle', 26, G)));
  w.invisible = 100000;
  run(w, 3);
  const e = w.enemies[0]!;
  e.x = 21 * TILE; // over the pit
  run(w, 240);
  assert.equal(w.enemies.length, 0);
});

test('mashing jump while grabbing the flag does not hold up the ending', () => {
  // A jump pressed just before the grab used to fire during the walk to the
  // lodge, lift the hero, and restart the slide again and again.
  for (let period = 2; period <= 9; period++) {
    for (let phase = 0; phase < period; phase++) {
      const b = (): Level => {
        const lb = new LevelBuilder(60, 18);
        lb.ground(0, 59, 14).spawn(5, 14).flag(20, 14, 9);
        return lb.build('test');
      };
      const w = createWorld(b);
      let grabbed = -1;
      let done = -1;
      for (let f = 0; f < 900 && done < 0; f++) {
        stepWorld(w, { ...NO_WORLD_INPUT, right: true, run: true, jump: true, jumpPressed: f % period === phase });
        if (grabbed < 0 && w.mode === 'flag') grabbed = f;
        if (w.mode === 'complete') done = f;
      }
      assert.ok(grabbed >= 0 && done >= 0, `period ${period}, phase ${phase}: the level ended`);
      assert.ok(done - grabbed <= 230, `period ${period}, phase ${phase}: the ending took ${done - grabbed} frames`);
      assert.ok(w.entered, `period ${period}, phase ${phase}: the hero went into the lodge`);
    }
  }
});

test('a boss charge is long enough to cross its hall, so it always ends at a wall', () => {
  const level = buildLevel3();
  const def = level.enemies.find((e) => e.kind === 'boss')!;
  const row = def.ty - 1;
  let left = def.tx;
  let right = def.tx;
  const gateTx = level.gate?.tx ?? level.grid.w;
  while (left > 0 && !level.grid.isSolid(left - 1, row)) left--;
  while (right + 1 < gateTx && !level.grid.isSolid(right + 1, row)) right++;
  const travel = (right - left + 1) * TILE - BOSS_W;
  assert.ok(travel > 300, `the hall is ${travel} px of travel`);
  assert.ok(BOSS_CHARGE_SPEED * BOSS_CHARGE_MAX >= travel, `a charge covers ${BOSS_CHARGE_SPEED * BOSS_CHARGE_MAX} px of the ${travel} px hall`);
});

test('mobs in a cave under the level are still there when the player gets down to them', () => {
  // They used to be counted as fallen off the bottom of the area the player
  // was in, and removed on the first step.
  for (const build of [buildLevel1, buildLevel2]) {
    const w = createWorld(build);
    const below = w.enemies.filter((e) => e.y > 20 * TILE).map((e) => e.id);
    run(w, 120);
    for (const id of below) assert.ok(w.enemies.some((e) => e.id === id && e.alive), `a mob below ${w.level.name} is gone`);
    if (build === buildLevel2) assert.ok(below.length >= 5, `Level 2 has ${below.length} mobs underground`);
  }
});

test('a mob that walks into a pit is still removed', () => {
  const b = (): Level => {
    const lb = new LevelBuilder(40, 40);
    lb.area('Top', 'sky', 0, 0, 40, 18).area('Below', 'cave', 0, 22, 40, 18);
    lb.ground(0, 9, 14).ground(20, 39, 14).ground(0, 39, 37).spawn(4, 14).enemy('chaser', 8, 14, 1);
    return lb.build('pit');
  };
  const w = createWorld(b);
  const e = w.enemies[0]!;
  // Pushed off the edge, it falls out of the upper area and is gone before it reaches the cave.
  e.x = 12 * TILE;
  run(w, 200);
  assert.equal(w.enemies.length, 0);
});
