import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../src/levels/index.ts';
import { TILE } from '../src/sim/constants.ts';
import { START_LIVES, createWorld, stepWorld } from '../src/sim/world.ts';
import { think, type Bot } from './bot.ts';

// An automated player that walks each level from start to flag using only
// the real controls. It is not clever: it walks right, jumps what it cannot
// mine, mines what it can, bridges gaps too wide to jump, rides platforms,
// and hops spikes. If it can finish a level, a person can.
//
// The player is made invisible for the run, so mobs ignore it and cannot
// hurt it: this checks the course, not the fights (the mob rules have their
// own tests). Spikes, lava, pits and the clock are all still deadly.

for (const big of [false, true]) {
  LEVELS.forEach((build, index) => {
    test(`Level ${index + 1} can be walked from start to flag${big ? ' as the big hero' : ''}`, () => {
      const w = createWorld(build);
      const bot: Bot = { jumpHold: 0 };
      // The fights are tested elsewhere. Here the boss only needs to fall so
      // its gate opens, which the bot's flame gun sees to.
      for (const e of w.enemies) if (e.kind === 'boss') e.hp = 1;
      w.growPending = big;

      let best = w.player.x;
      let stalled = 0;
      const limit = w.timeLeft - 60;
      for (let f = 0; f < limit && w.mode !== 'complete'; f++) {
        w.invisible = 1000; // topped up every frame, so mobs neither see nor hurt the bot
        stepWorld(w, think(w, bot));
        const where = `frame ${f}, column ${(w.player.x / TILE).toFixed(1)}, row ${(w.player.y / TILE).toFixed(1)}, area ${w.area}`;
        assert.notEqual(w.mode, 'dying', `the bot was lost at ${where}`);
        assert.equal(w.lives, START_LIVES, `a life was lost at ${where}`);
        if (big && f > 5) assert.ok(w.big, `the hero shrank at ${where}`);
        assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h) || w.mode !== 'play', `inside a wall at ${where}`);
        if (w.player.x > best + 0.5) {
          best = w.player.x;
          stalled = 0;
        } else if (w.mode === 'play') {
          stalled++;
        }
        assert.ok(stalled < 900, `the bot made no progress for 15 seconds at ${where}`);
      }
      assert.equal(w.mode, 'complete', `the bot reached column ${(w.player.x / TILE).toFixed(1)} and no further`);
      assert.ok(w.timeLeft > 30 * 60, 'with plenty of time to spare');
      assert.ok(w.entered, 'and walked into the lodge past the flag');
    });
  });
}

// The underground rooms are optional, so the walk above skips them. Here the
// bot is set down on the tube it would arrive by and must find its way out.
for (const big of [false, true]) {
  LEVELS.forEach((build, index) => {
    const probe = build();
    const arrivals = probe.pipes.filter((p) => probe.pipes.some((q) => q.to === p.id) && probe.areas.findIndex((a) => p.tx >= a.tx && p.tx < a.tx + a.tw && p.ty >= a.ty && p.ty < a.ty + a.th) > 0);
    for (const tube of arrivals) {
      test(`Level ${index + 1}: the room reached by tube "${tube.id}" can be left again${big ? ' as the big hero' : ''}`, () => {
        const w = createWorld(build);
        const bot: Bot = { jumpHold: 0 };
        w.growPending = big;
        w.invisible = 1000;
        stepWorld(w, { ...think(w, bot), right: false });
        w.area = w.level.areas.findIndex((a) => tube.tx >= a.tx && tube.tx < a.tx + a.tw && tube.ty >= a.ty && tube.ty < a.ty + a.th);
        w.player.x = (tube.tx + 1) * TILE - w.player.w / 2;
        w.player.y = tube.ty * TILE - w.player.h;
        w.player.vx = 0;
        w.player.vy = 0;
        const room = w.area;
        let stalled = 0;
        let best = w.player.x;
        for (let f = 0; f < 9000 && w.area === room; f++) {
          w.invisible = 1000;
          stepWorld(w, think(w, bot));
          const where = `frame ${f}, column ${(w.player.x / TILE).toFixed(1)}, row ${(w.player.y / TILE).toFixed(1)}`;
          assert.notEqual(w.mode, 'dying', `the bot was lost at ${where}`);
          if (w.player.x > best + 0.5) {
            best = w.player.x;
            stalled = 0;
          } else if (w.mode === 'play') {
            stalled++;
          }
          assert.ok(stalled < 900, `the bot made no progress for 15 seconds at ${where}`);
        }
        assert.notEqual(w.area, room, 'the bot found the way out');
        // Let it finish coming out of the far tube.
        for (let f = 0; f < 200 && w.mode !== 'play'; f++) stepWorld(w, think(w, bot));
        assert.equal(w.mode, 'play');
        assert.equal(w.lives, START_LIVES);
        assert.ok(!w.grid.boxHitsSolid(w.player.x, w.player.y, w.player.w, w.player.h), 'out in the open at the far end');
      });
    }
  });
}
