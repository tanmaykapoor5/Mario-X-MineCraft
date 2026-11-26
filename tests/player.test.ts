import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  COYOTE_FRAMES,
  JUMP_BUFFER_FRAMES,
  MAX_FALL,
  MAX_RUN,
  MAX_WALK,
  PLAYER_H,
  TILE,
} from '../src/sim/constants.ts';
import { Grid, Tile } from '../src/sim/grid.ts';
import { createPlayer, stepPlayer, type Player } from '../src/sim/player.ts';
import { flatWorld, input, rng, run, standingPlayer } from './helpers.ts';

const GROUND_Y = 16 * TILE - PLAYER_H;

function jumpApex(p: Player, grid: Grid, held: number, extra: Parameters<typeof input>[0] = {}): number {
  const startY = p.y;
  let minY = p.y;
  for (let i = 0; i < 200; i++) {
    stepPlayer(p, input({ ...extra, jump: i < held, jumpPressed: i === 0 }), grid);
    minY = Math.min(minY, p.y);
    if (i > 2 && p.onGround) break;
  }
  return startY - minY;
}

test('a standing player stays put and grounded', () => {
  const grid = flatWorld();
  const p = standingPlayer(grid, 5);
  const x = p.x;
  run(p, grid, 300, input());
  assert.equal(p.x, x);
  assert.equal(p.y, GROUND_Y);
  assert.equal(p.vy, 0);
  assert.ok(p.onGround);
});

test('walking tops out at walk speed, running at run speed', () => {
  const grid = flatWorld(400);
  const walker = standingPlayer(grid, 2);
  let peak = 0;
  run(walker, grid, 240, input({ right: true }), (p) => (peak = Math.max(peak, p.vx)));
  assert.equal(peak, MAX_WALK);

  const runner = standingPlayer(grid, 2);
  peak = 0;
  run(runner, grid, 400, input({ right: true, run: true }), (p) => (peak = Math.max(peak, p.vx)));
  assert.equal(peak, MAX_RUN);
});

test('left and right are symmetric', () => {
  const grid = flatWorld(400);
  const a = standingPlayer(grid, 200);
  const b = standingPlayer(grid, 200);
  const x0 = a.x;
  run(a, grid, 90, input({ right: true, run: true }));
  run(b, grid, 90, input({ left: true, run: true }));
  assert.ok(Math.abs(a.x - x0 - (x0 - b.x)) < 1e-9);
  assert.equal(a.vx, -b.vx);
});

test('releasing the stick slides to a stop; reversing skids and turns', () => {
  const grid = flatWorld(400);
  const p = standingPlayer(grid, 100);
  run(p, grid, 200, input({ right: true, run: true }));
  run(p, grid, 1, input({ left: true }));
  assert.ok(p.skidding, 'reversing at speed should skid');
  assert.ok(p.vx > 0, 'still moving right during the skid');
  run(p, grid, 120, input());
  assert.equal(p.vx, 0);
});

test('a standing full jump clears four tiles, a running one five', () => {
  const grid = flatWorld(400);
  const standing = jumpApex(standingPlayer(grid, 5), grid, 200);
  assert.ok(standing >= 4 * TILE && standing <= 4 * TILE + 4, `standing apex ${standing}`);

  const p = standingPlayer(grid, 5);
  run(p, grid, 200, input({ right: true, run: true }));
  const running = jumpApex(p, grid, 200, { right: true, run: true });
  assert.ok(running >= 5 * TILE && running <= 5 * TILE + 5, `running apex ${running}`);
});

test('a tap jump is much lower than a held jump', () => {
  const grid = flatWorld();
  const tap = jumpApex(standingPlayer(grid, 5), grid, 2);
  const full = jumpApex(standingPlayer(grid, 5), grid, 200);
  assert.ok(tap > TILE * 0.8, `tap apex ${tap}`);
  assert.ok(tap < full * 0.5, `tap ${tap} vs full ${full}`);
});

test('holding jump does not auto-repeat', () => {
  const grid = flatWorld();
  const p = standingPlayer(grid, 5);
  let jumps = 0;
  for (let i = 0; i < 400; i++) {
    stepPlayer(p, input({ jump: true, jumpPressed: i === 0 }), grid);
    if (p.events.jumped) jumps++;
  }
  assert.equal(jumps, 1);
});

test('fall speed is capped', () => {
  const grid = new Grid(10, 200);
  const p = createPlayer(40, 0);
  let peak = 0;
  run(p, grid, 300, input(), (q) => (peak = Math.max(peak, q.vy)));
  assert.equal(peak, MAX_FALL);
});

test('coyote time: a jump just after leaving a ledge still works', () => {
  const make = () => {
    const grid = new Grid(40, 18);
    for (let x = 0; x < 10; x++) grid.set(x, 16, Tile.GROUND);
    const p = standingPlayer(grid, 8);
    // Walk right until the ground is gone.
    for (let i = 0; i < 400 && p.onGround; i++) stepPlayer(p, input({ right: true }), grid);
    assert.ok(!p.onGround);
    return { grid, p };
  };

  const late = make();
  run(late.p, late.grid, COYOTE_FRAMES - 2, input({ right: true }));
  stepPlayer(late.p, input({ right: true, jump: true, jumpPressed: true }), late.grid);
  assert.ok(late.p.events.jumped, 'jump inside the coyote window');

  const tooLate = make();
  run(tooLate.p, tooLate.grid, COYOTE_FRAMES + 2, input({ right: true }));
  stepPlayer(tooLate.p, input({ right: true, jump: true, jumpPressed: true }), tooLate.grid);
  assert.ok(!tooLate.p.events.jumped, 'no jump after the coyote window');
});

test('coyote time cannot be used for a double jump', () => {
  const grid = flatWorld();
  const p = standingPlayer(grid, 5);
  stepPlayer(p, input({ jump: true, jumpPressed: true }), grid);
  assert.ok(p.events.jumped);
  stepPlayer(p, input(), grid);
  stepPlayer(p, input({ jump: true, jumpPressed: true }), grid);
  assert.ok(!p.events.jumped);
});

test('jump buffer: pressing just before landing jumps on landing', () => {
  const grid = flatWorld();
  const p = createPlayer(80, GROUND_Y - 40);
  let jumped = false;
  let pressed = false;
  for (let i = 0; i < 200; i++) {
    // Press when the feet are a few frames above the ground.
    const press = !pressed && p.vy > 0 && GROUND_Y - p.y < p.vy * (JUMP_BUFFER_FRAMES - 2);
    if (press) pressed = true;
    stepPlayer(p, input({ jump: pressed, jumpPressed: press }), grid);
    if (p.events.jumped) {
      jumped = true;
      break;
    }
  }
  assert.ok(pressed && jumped);
});

test('a run carries across a one-tile gap; a walk falls in', () => {
  const make = () => {
    const grid = flatWorld(80);
    for (let y = 16; y < 18; y++) grid.set(40, y, Tile.EMPTY);
    return grid;
  };
  const g1 = make();
  const runner = standingPlayer(g1, 10);
  run(runner, g1, 400, input({ right: true, run: true }));
  assert.ok(runner.x > 45 * TILE, `runner stopped at ${runner.x}`);
  assert.ok(!runner.dead);

  // The result must not depend on the sub-pixel position at the gap.
  for (let offset = 0; offset < 16; offset++) {
    const g2 = make();
    const walker = standingPlayer(g2, 30);
    walker.x += offset / 16;
    run(walker, g2, 600, input({ right: true }));
    assert.ok(walker.dead, `walker with offset ${offset}/16 should fall into the gap`);

    const g3 = make();
    const sprinter = standingPlayer(g3, 10);
    sprinter.x += offset / 16;
    run(sprinter, g3, 400, input({ right: true, run: true }));
    assert.ok(!sprinter.dead && sprinter.x > 45 * TILE, `runner with offset ${offset}/16 should cross`);
  }
});

test('one-way platforms: pass up through, land on top, drop with down + jump', () => {
  const grid = flatWorld();
  for (let x = 4; x < 8; x++) grid.set(x, 13, Tile.PLATFORM);
  const p = standingPlayer(grid, 5);
  const top = 13 * TILE - PLAYER_H;
  let landedOnPlatform = false;
  for (let i = 0; i < 200; i++) {
    stepPlayer(p, input({ jump: true, jumpPressed: i === 0 }), grid);
    if (p.onGround && p.y === top) {
      landedOnPlatform = true;
      break;
    }
  }
  assert.ok(landedOnPlatform, 'should land on the platform after jumping up through it');

  stepPlayer(p, input({ down: true, jump: true, jumpPressed: true }), grid);
  assert.ok(!p.events.jumped, 'down + jump drops instead of jumping');
  run(p, grid, 60, input());
  assert.equal(p.y, GROUND_Y);
});

test('hitting a block from below reports the block and stops the rise', () => {
  const grid = flatWorld();
  grid.set(5, 12, Tile.BRICK);
  const p = createPlayer(5 * TILE + 2, GROUND_Y);
  stepPlayer(p, input(), grid);
  let bonk: [number, number] | null = null;
  for (let i = 0; i < 100; i++) {
    stepPlayer(p, input({ jump: true, jumpPressed: i === 0 }), grid);
    if (p.events.bonked) {
      bonk = [p.events.bonkTx, p.events.bonkTy];
      assert.equal(p.vy, 0);
      assert.equal(p.y, 13 * TILE);
      break;
    }
  }
  assert.deepEqual(bonk, [5, 12]);
});

test('corner correction slides the head around a block edge', () => {
  const grid = flatWorld();
  grid.set(5, 12, Tile.BLOCK);
  // Only 3 px of the hitbox is under the block's right edge.
  const p = createPlayer(6 * TILE - 3, GROUND_Y);
  stepPlayer(p, input(), grid);
  let bonked = false;
  let apex = p.y;
  for (let i = 0; i < 100; i++) {
    stepPlayer(p, input({ jump: true, jumpPressed: i === 0 }), grid);
    bonked ||= p.events.bonked;
    apex = Math.min(apex, p.y);
    if (i > 2 && p.onGround) break;
  }
  assert.ok(!bonked, 'should slide around the corner, not bonk');
  assert.ok(apex < 12 * TILE, 'should rise past the block');
});

test('walls stop the player exactly at the wall face', () => {
  const grid = flatWorld();
  for (let y = 10; y < 16; y++) grid.set(20, y, Tile.BLOCK);
  const p = standingPlayer(grid, 10);
  run(p, grid, 600, input({ right: true, run: true }));
  assert.equal(p.x + p.w, 20 * TILE);
  assert.equal(p.vx, 0);

  const q = standingPlayer(grid, 2);
  run(q, grid, 600, input({ left: true, run: true }));
  assert.equal(q.x, 0, 'the left edge of the world is a wall');
});

test('falling out of the level is reported once', () => {
  const grid = new Grid(10, 18);
  const p = createPlayer(40, 0);
  let fells = 0;
  run(p, grid, 600, input(), (q) => {
    if (q.events.fell) fells++;
  });
  assert.ok(p.dead);
  assert.equal(fells, 1);
});

test('the simulation is deterministic', () => {
  const play = () => {
    const grid = flatWorld(200);
    const r = rng(7);
    const p = standingPlayer(grid, 50);
    let prevJump = false;
    for (let i = 0; i < 3000; i++) {
      const jump = r() < 0.3;
      stepPlayer(p, input({ left: r() < 0.4, right: r() < 0.5, run: r() < 0.5, jump, jumpPressed: jump && !prevJump }), grid);
      prevJump = jump;
    }
    return [p.x, p.y, p.vx, p.vy];
  };
  assert.deepEqual(play(), play());
});

test('fuzz: random play in random terrain never enters a wall or breaks', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const r = rng(seed);
    const W = 60;
    const H = 24;
    const grid = new Grid(W, H);
    for (let x = 0; x < W; x++) for (let y = H - 2; y < H; y++) grid.set(x, y, Tile.GROUND);
    for (let i = 0; i < 260; i++) {
      const id = [Tile.GROUND, Tile.BRICK, Tile.BLOCK, Tile.PLATFORM][Math.floor(r() * 4)]!;
      grid.set(Math.floor(r() * W), Math.floor(r() * (H - 2)), id);
    }
    // Clear a pocket so the start is not inside a wall.
    for (let y = H - 6; y < H - 2; y++) for (let x = 28; x < 32; x++) grid.set(x, y, Tile.EMPTY);

    const p = createPlayer(30 * TILE, (H - 2) * TILE - PLAYER_H);
    let held = { left: false, right: false, run: false, jump: false, down: false };
    let prevJump = false;
    for (let f = 0; f < 4000; f++) {
      if (f % 7 === 0) {
        held = { left: r() < 0.45, right: r() < 0.45, run: r() < 0.6, jump: r() < 0.5, down: r() < 0.15 };
      }
      stepPlayer(p, input({ ...held, jumpPressed: held.jump && !prevJump }), grid);
      prevJump = held.jump;
      const where = `seed ${seed} frame ${f} at ${p.x},${p.y}`;
      assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.vx) && Number.isFinite(p.vy), where);
      assert.ok(!grid.boxHitsSolid(p.x, p.y, p.w, p.h), `inside a solid tile: ${where}`);
      assert.ok(p.x >= 0 && p.x + p.w <= grid.pixelWidth, `outside the world: ${where}`);
      assert.ok(Math.abs(p.vx) <= MAX_RUN + 1e-9 && p.vy <= MAX_FALL, `speed out of range: ${where}`);
    }
  }
});
