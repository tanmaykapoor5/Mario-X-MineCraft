import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCamera, stepCamera } from '../src/sim/camera.ts';
import { stepPlayer } from '../src/sim/player.ts';
import type { Grid } from '../src/sim/grid.ts';
import { flatWorld, input, rng, standingPlayer } from './helpers.ts';

const whole = (g: Grid) => ({ x: 0, y: 0, w: g.pixelWidth, h: g.pixelHeight });

const VIEW_W = 400;
const VIEW_H = 225;

test('the camera never shows outside a level that is larger than the view', () => {
  const grid = flatWorld(200, 24, 22);
  const p = standingPlayer(grid, 5, 22);
  const cam = createCamera(p, VIEW_W, VIEW_H, whole(grid));
  const r = rng(3);
  let held = { left: false, right: true, run: true, jump: false };
  let prevJump = false;
  for (let f = 0; f < 6000; f++) {
    if (f % 40 === 0) held = { left: r() < 0.3, right: r() < 0.7, run: r() < 0.7, jump: r() < 0.5 };
    stepPlayer(p, input({ ...held, jumpPressed: held.jump && !prevJump }), grid);
    prevJump = held.jump;
    stepCamera(cam, p, VIEW_W, VIEW_H, whole(grid));
    assert.ok(cam.x >= 0 && cam.x <= grid.pixelWidth - VIEW_W, `x ${cam.x} at frame ${f}`);
    assert.ok(cam.y >= 0 && cam.y <= grid.pixelHeight - VIEW_H, `y ${cam.y} at frame ${f}`);
    // The player stays on screen.
    assert.ok(p.x + p.w > cam.x && p.x < cam.x + VIEW_W, `player off screen sideways at frame ${f}`);
    assert.ok(p.y + p.h > cam.y && p.y < cam.y + VIEW_H, `player off screen vertically at frame ${f}`);
  }
});

test('a level shorter than the view sits on the bottom edge; a narrower one is centred', () => {
  const grid = flatWorld(10, 10, 8); // 160 x 160 px
  const p = standingPlayer(grid, 4, 8);
  const cam = createCamera(p, VIEW_W, VIEW_H, whole(grid));
  for (let f = 0; f < 120; f++) stepCamera(cam, p, VIEW_W, VIEW_H, whole(grid));
  assert.equal(cam.y + VIEW_H, grid.pixelHeight);
  assert.equal(cam.x, (grid.pixelWidth - VIEW_W) / 2);
});

test('an ordinary jump on flat ground does not move the camera vertically', () => {
  const grid = flatWorld(200, 40, 38);
  const p = standingPlayer(grid, 50, 38);
  const cam = createCamera(p, VIEW_W, VIEW_H, whole(grid));
  for (let f = 0; f < 60; f++) stepCamera(cam, p, VIEW_W, VIEW_H, whole(grid));
  const y0 = cam.y;
  for (let f = 0; f < 90; f++) {
    stepPlayer(p, input({ jump: true, jumpPressed: f === 0 }), grid);
    stepCamera(cam, p, VIEW_W, VIEW_H, whole(grid));
    assert.ok(Math.abs(cam.y - y0) < 0.01, `camera bobbed to ${cam.y} at frame ${f}`);
  }
});

test('the camera stays inside an area that is only part of the map', () => {
  const grid = flatWorld(200, 40, 38);
  const p = standingPlayer(grid, 60, 38);
  const area = { x: 40 * 16, y: 20 * 16, w: 60 * 16, h: 20 * 16 };
  const cam = createCamera(p, VIEW_W, VIEW_H, area);
  for (let f = 0; f < 900; f++) {
    stepPlayer(p, input({ right: f < 450, left: f >= 450, run: true }), grid);
    stepCamera(cam, p, VIEW_W, VIEW_H, area);
    assert.ok(cam.x >= area.x && cam.x + VIEW_W <= area.x + area.w, `x ${cam.x} at frame ${f}`);
    assert.ok(cam.y >= area.y && cam.y + VIEW_H <= area.y + area.h, `y ${cam.y} at frame ${f}`);
  }
});
