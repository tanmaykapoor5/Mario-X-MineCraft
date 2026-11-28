import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PLAYER_H, PLAYER_W, TILE } from '../src/sim/constants.ts';
import { createEnemy } from '../src/sim/enemy.ts';
import { Tile, mineFrames } from '../src/sim/grid.ts';
import { LEVELS as GAME_LEVELS, LEVEL_NAMES } from '../src/levels/index.ts';
import { buildLevel1 } from '../src/levels/level1.ts';
import { buildLevel2 } from '../src/levels/level2.ts';
import { buildLevel3 } from '../src/levels/level3.ts';
import { buildTestYard } from '../src/levels/testyard.ts';
import { LODGE_H, LODGE_OFFSET, LODGE_W, type Level } from '../src/sim/level.ts';
import { NO_WORLD_INPUT, createWorld, stepWorld } from '../src/sim/world.ts';

const LEVELS: Array<[string, () => Level]> = [
  ['Level 1', buildLevel1],
  ['Level 2', buildLevel2],
  ['Level 3', buildLevel3],
  ['Test yard', buildTestYard],
];

function areaOf(level: Level, tx: number, ty: number): number {
  return level.areas.findIndex((a) => tx >= a.tx && tx < a.tx + a.tw && ty >= a.ty && ty < a.ty + a.th);
}

for (const [name, build] of LEVELS) {
  test(`${name}: everything is placed somewhere valid`, () => {
    const level = build();
    const g = level.grid;
    const standable = (tx: number, ty: number): boolean => g.isSolid(tx, ty) || g.isOneWay(tx, ty);

    assert.ok(level.areas.length > 0);
    for (const a of level.areas) {
      assert.ok(a.tx >= 0 && a.ty >= 0 && a.tx + a.tw <= g.w && a.ty + a.th <= g.h, `area ${a.name} is inside the map`);
      // Tall enough that the widest view never shows past it.
      assert.ok(a.th * TILE >= 270, `area ${a.name} is at least one screen tall`);
    }

    // The player starts in the open, standing on something.
    assert.ok(!g.boxHitsSolid(level.spawnX, level.spawnY, PLAYER_W, PLAYER_H), 'spawn is clear');
    const sx = Math.floor((level.spawnX + PLAYER_W / 2) / TILE);
    const sy = Math.round((level.spawnY + PLAYER_H) / TILE);
    assert.ok(standable(sx, sy), 'spawn is on the ground');
    assert.ok(areaOf(level, sx, sy - 1) >= 0, 'spawn is inside an area');

    for (const e of level.enemies) {
      const made = createEnemy(e);
      assert.ok(!g.boxHitsSolid(made.x, made.y, made.w, made.h), `${e.kind} at ${e.tx},${e.ty} is not inside a block`);
      assert.ok(standable(e.tx, e.ty), `${e.kind} at ${e.tx},${e.ty} stands on something`);
      assert.ok(areaOf(level, e.tx, e.ty - 1) >= 0, `${e.kind} at ${e.tx},${e.ty} is inside an area`);
    }

    for (const k of level.pickups) {
      // A pickup floats in the open, or is hidden inside something that can be mined.
      const id = g.get(k.tx, k.ty);
      assert.ok(id === Tile.EMPTY || mineFrames(id) > 0, `${k.kind} at ${k.tx},${k.ty} can be reached`);
    }
    assert.ok(level.timeLimit >= 120 && level.timeLimit <= 900, 'a sensible time limit');
    // Hazards sit on something, so they read as part of the floor.
    for (let ty = 0; ty < g.h; ty++) {
      for (let tx = 0; tx < g.w; tx++) {
        if (g.get(tx, ty) === Tile.SPIKE) assert.ok(standable(tx, ty + 1), `spikes at ${tx},${ty} stand on something`);
      }
    }

    for (const [key, prize] of level.prizes) {
      const tx = key % g.w;
      const ty = Math.floor(key / g.w);
      assert.equal(g.get(tx, ty), Tile.PRIZE, `prize at ${tx},${ty} is a prize block`);
      assert.ok(prize.count > 0);
      assert.ok(!g.isSolid(tx, ty + 1), `prize at ${tx},${ty} can be hit from below`);
      if (prize.kind !== 'coin' && prize.kind !== 'blocks') {
        assert.equal(g.get(tx, ty - 1), Tile.EMPTY, `the power-up from ${tx},${ty} has room to appear`);
        // The power-up sits on top of its block, so the block must be an
        // easy jump: no more than three tiles above somewhere to stand.
        let drop = 1;
        while (drop <= 6 && !standable(tx, ty + drop)) drop++;
        assert.ok(drop <= 3, `the power-up block at ${tx},${ty} is ${drop} tiles up: too high to climb onto`);
      }
    }
    // Every prize block on the map has contents.
    for (let ty = 0; ty < g.h; ty++) {
      for (let tx = 0; tx < g.w; tx++) {
        if (g.get(tx, ty) === Tile.PRIZE) assert.ok(level.prizes.has(g.index(tx, ty)), `prize block at ${tx},${ty} has contents`);
      }
    }

    for (const c of level.checkpoints) {
      assert.ok(standable(c.tx, c.ty), `checkpoint at ${c.tx} stands on the ground`);
      assert.ok(!g.isSolid(c.tx, c.ty - 1) && !g.isSolid(c.tx, c.ty - 2), `checkpoint at ${c.tx} is in the open`);
    }

    if (level.gate) {
      assert.ok(level.enemies.some((e) => e.kind === 'boss'), 'a gate needs a boss to open it');
      assert.equal(g.get(level.gate.tx, level.gate.ty), Tile.BLOCK);
    }
    for (const d of level.decor) assert.ok(g.inBounds(d.tx, d.ty), `${d.kind} at ${d.tx},${d.ty} is on the map`);

    if (level.flag) {
      const f = level.flag;
      assert.ok(standable(f.tx, f.ty), 'the flag stands on the ground');
      for (let ty = f.ty - f.height; ty < f.ty; ty++) assert.ok(!g.isSolid(f.tx, ty), 'the flag pole is clear');
    }

    for (const p of level.pipes) {
      const tile = p.enter === 'right' ? Tile.PIPE_H : Tile.PIPE;
      assert.equal(g.get(p.tx, p.ty), tile, `tube ${p.id} is where it says`);
      assert.equal(g.get(p.tx + 1, p.ty), tile);
      if (p.enter === 'right') {
        assert.ok(!g.isSolid(p.tx - 1, p.ty) && !g.isSolid(p.tx - 1, p.ty + 1), `the mouth of ${p.id} is open`);
        assert.ok(standable(p.tx - 1, p.ty + 2), `there is floor in front of ${p.id}`);
      } else {
        assert.ok(!g.isSolid(p.tx, p.ty - 1) && !g.isSolid(p.tx + 1, p.ty - 1), `the top of ${p.id} is open`);
      }
      if (p.to) {
        const dest = level.pipes.find((q) => q.id === p.to);
        assert.ok(dest && dest.enter !== 'right', `${p.id} leads to an upright tube`);
      }
    }

    for (const h of level.hints) {
      assert.ok(h.area >= 0 && h.area < level.areas.length && h.tx0 <= h.tx1 && h.text.length > 0);
      assert.ok(h.text.length <= 40, `hint "${h.text}" is short enough to fit a narrow screen`);
    }
  });

  test(`${name}: an idle player survives the first ten seconds, and the world stays sound`, () => {
    const w = createWorld(build);
    for (let f = 0; f < 600; f++) {
      stepWorld(w, { ...NO_WORLD_INPUT });
      assert.equal(w.mode, 'play');
      for (const e of w.enemies) assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `${e.kind} inside a block at frame ${f}`);
    }
    assert.equal(w.lives, 3);
    assert.equal(w.hearts, 3);
  });
}

for (const [name, build] of LEVELS) test(`${name}: every mob can be woken without ending up in a wall`, () => {
  // Stand the player near each mob in turn and let the world run.
  const base = build();
  for (const def of base.enemies) {
    const w = createWorld(build);
    const area = areaOf(w.level, def.tx, def.ty - 1);
    w.area = area;
    w.invisible = 100000; // watch without being attacked
    w.player.x = (def.tx - 4) * TILE;
    w.player.y = def.ty * TILE - PLAYER_H - 64;
    for (let f = 0; f < 900; f++) {
      w.player.vx = 0;
      w.player.vy = 0;
      w.player.y = def.ty * TILE - PLAYER_H - 64;
      w.player.onGround = false;
      stepWorld(w, { ...NO_WORLD_INPUT });
      if (w.mode !== 'play') break;
      for (const e of w.enemies) {
        assert.ok(!w.grid.boxHitsSolid(e.x, e.y, e.w, e.h), `${e.kind} from ${def.tx},${def.ty} inside a block at frame ${f}`);
      }
    }
  }
});

test('the title screen lists the levels by their real names', () => {
  assert.equal(LEVEL_NAMES.length, GAME_LEVELS.length);
  GAME_LEVELS.forEach((build, i) => assert.equal(build().name.toUpperCase(), LEVEL_NAMES[i]));
});

test('Level 1 shows every mob, power-up and core tool in its opening stretch', () => {
  // About ninety seconds of play covers roughly the first ninety columns.
  const level = buildLevel1();
  const EARLY = 90;
  const g = level.grid;
  for (const kind of ['chaser', 'beetle', 'exploder', 'archer'] as const) {
    assert.ok(level.enemies.some((e) => e.kind === kind && e.tx < EARLY && e.ty < 18), `${kind} appears early`);
  }
  const early = [...level.prizes].filter(([key]) => key % g.w < EARLY && Math.floor(key / g.w) < 18).map(([, p]) => p.kind);
  for (const kind of ['coin', 'blocks', 'grow', 'flower', 'bolt', 'blaster'] as const) assert.ok(early.includes(kind), `${kind} appears early`);
  const tileEarly = (id: number): boolean => {
    for (let ty = 0; ty < 18; ty++) for (let tx = 0; tx < EARLY; tx++) if (g.get(tx, ty) === id) return true;
    return false;
  };
  assert.ok(tileEarly(Tile.SOIL), 'something to mine');
  assert.ok(tileEarly(Tile.SPIKE), 'a hazard');
  assert.ok(level.dayNight, 'day turns to night');
  assert.ok(level.pickups.some((k) => k.kind === 'life'), 'a hidden extra life');
  assert.ok(level.hints.some((h) => /CRAFT/.test(h.text)), 'crafting is taught');
  assert.ok(tileEarly(Tile.COIN), 'coins');
  assert.ok(level.checkpoints.some((c) => c.tx < EARLY), 'a checkpoint');
  assert.ok(level.pipes.some((p) => p.enter === 'down' && p.tx < EARLY), 'a tube to enter');
  // Each new idea comes with a tip.
  assert.ok(level.hints.filter((h) => h.area === 0 && h.tx0 < EARLY).length >= 10, 'tips for the new ideas');
  assert.ok(level.hints.some((h) => h.tx0 < 30 && /\bF\b/.test(h.text)), 'the fire key is taught early');
  // And they come one at a time, in a fixed order.
  const first = (kind: string): number => Math.min(...level.enemies.filter((e) => e.kind === kind && e.ty < 18).map((e) => e.tx));
  assert.ok(first('chaser') < first('exploder') && first('exploder') < first('archer'));
});

test('Level 1 also shows digging for a prize, and the clever mob before the flag', () => {
  const level = buildLevel1();
  const g = level.grid;
  const sword = level.pickups.find((k) => k.kind === 'sword');
  assert.ok(sword?.buried && sword.tx < 90, 'a sword is buried early');
  assert.equal(g.get(sword!.tx, sword!.ty), Tile.ORE, 'in ore that shows it is worth digging');
  assert.ok(level.pickups.some((k) => k.kind === 'bombs' && k.buried), 'bombs are buried too');
  assert.ok(level.hints.some((h) => /ORE/.test(h.text)) && level.hints.some((h) => /BOMB/.test(h.text)), 'with tips for both');
  const stalker = level.enemies.find((e) => e.kind === 'stalker');
  assert.ok(stalker && stalker.tx < level.flag!.tx, 'a stalker stands before the flag');
  // It comes after the three mobs of the opening, not among them.
  assert.ok(stalker!.tx > 90);
});

test('Level 2 has a tunnel down to the Underdeep, with treasure buried along it and a way back up', () => {
  const level = buildLevel2();
  const g = level.grid;
  const deep = level.areas.findIndex((a) => a.name === 'The Underdeep');
  assert.ok(deep > 0);
  const inside = (tx: number, ty: number): boolean => areaOf(level, tx, ty) === deep;
  const pipe = (id: string) => level.pipes.find((p) => p.id === id)!;
  assert.equal(pipe('deep-down').enter, 'down');
  assert.equal(pipe('deep-down').to, 'deep-in');
  assert.equal(areaOf(level, pipe('deep-down').tx, pipe('deep-down').ty - 1), 0, 'the tunnel starts on the ridge');
  assert.ok(inside(pipe('deep-in').tx, pipe('deep-in').ty - 1), 'and comes out in the Underdeep');
  assert.equal(pipe('deep-exit').to, 'deep-up');
  assert.equal(areaOf(level, pipe('deep-up').tx, pipe('deep-up').ty - 1), 0, 'the way out returns to the ridge');
  assert.ok(Math.abs(pipe('deep-up').tx - pipe('deep-down').tx) <= 6, 'beside where it went in: a detour, not a short cut');

  const treasure = level.pickups.filter((k) => k.kind === 'treasure');
  assert.equal(treasure.length, 5);
  for (const k of treasure) {
    assert.ok(inside(k.tx, k.ty), `treasure at ${k.tx},${k.ty} is in the Underdeep`);
    if (k.buried) assert.equal(g.get(k.tx, k.ty), Tile.STONE, 'buried in plain stone, for the compass to find');
    else assert.equal(g.get(k.tx, k.ty), Tile.EMPTY);
  }
  assert.ok(treasure.filter((k) => k.buried).length >= 3, 'most of it has to be dug for');
  for (const k of level.pickups.filter((q) => q.buried)) {
    assert.ok(mineFrames(g.get(k.tx, k.ty)) > 0, `${k.kind} at ${k.tx},${k.ty} is in something that can be mined`);
  }
  const stalkers = level.enemies.filter((e) => e.kind === 'stalker');
  assert.ok(stalkers.length >= 2 && stalkers.every((e) => inside(e.tx, e.ty - 1)), 'the stalkers live down there');
  // Checkpoints only advance in the order listed, so the one underground
  // must be listed where it comes on the way: after the tunnel, before the next on the ridge.
  const order = level.checkpoints.map((c) => (inside(c.tx, c.ty - 1) ? 'deep' : c.tx));
  const at = order.indexOf('deep');
  assert.ok(at > 0 && at < order.length - 1, `the underground checkpoint is listed mid-way (${order.join(', ')})`);
  assert.ok((order[at - 1] as number) < pipe('deep-down').tx && (order[at + 1] as number) > pipe('deep-up').tx);
});

for (const [name, build] of LEVELS) {
  test(`${name}: the lodge past the flag has clear, level ground to stand on`, () => {
    const level = build();
    const f = level.flag;
    if (!f) return;
    const g = level.grid;
    const left = f.tx + LODGE_OFFSET;
    const right = left + LODGE_W - 1;
    const area = level.areas[areaOf(level, f.tx, f.ty - 1)]!;
    assert.ok(right + 1 < area.tx + area.tw, 'the lodge is inside the flag\'s area, with a column to spare');
    for (let tx = f.tx; tx <= right + 1; tx++) {
      assert.ok(g.isSolid(tx, f.ty), `solid ground under column ${tx}`);
      for (let ty: number = f.ty - LODGE_H; ty < f.ty; ty++) {
        if (tx === f.tx) continue; // the pole itself
        assert.equal(g.get(tx, ty), Tile.EMPTY, `(${tx},${ty}) is clear from the flag to the lodge`);
      }
    }
    for (const d of level.decor) {
      const inFront: boolean = d.tx >= left && d.tx <= right && d.ty >= f.ty - LODGE_H - 2 && d.ty <= f.ty;
      assert.ok(!inFront, `scenery "${d.kind}" at ${d.tx} stands on the lodge`);
    }
    for (const e of level.enemies) assert.ok(e.tx < f.tx, `no mob waits past the flag (${e.kind} at ${e.tx})`);
  });
}
