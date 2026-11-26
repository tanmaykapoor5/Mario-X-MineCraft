import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LEVELS } from '../src/levels/index.ts';
import { buildLevel1 } from '../src/levels/level1.ts';
import { STEP_HZ, TILE } from '../src/sim/constants.ts';
import { LevelBuilder, type Level } from '../src/sim/level.ts';
import {
  FOG_SIGHT,
  LIGHTNING_WINDOW,
  SNOW_PACE,
  WEATHER_FADE,
  fuseHeldBy,
  lightningAt,
  runsInto,
  paceIn,
  scheduleFrames,
  sightIn,
  weatherAt,
  type WeatherKind,
  type WeatherSpan,
} from '../src/sim/weather.ts';
import { NO_WORLD_INPUT, createWorld, restartLevel, stepWorld, weatherNow, type World, type WorldEvent } from '../src/sim/world.ts';

const G = 14;

function arena(kind: 'chaser' | 'exploder' | 'archer', tx: number, ...spells: WeatherSpan[]): () => Level {
  return () => {
    const b = new LevelBuilder(60, 18);
    b.ground(0, 59, G).spawn(6, G).enemy(kind, tx, G).weather(...spells);
    return b.build('weather');
  };
}

function watch(w: World, frames: number): WorldEvent[] {
  const seen: WorldEvent[] = [];
  for (let f = 0; f < frames; f++) {
    stepWorld(w, { ...NO_WORLD_INPUT });
    seen.push(...w.events);
  }
  return seen;
}

test('with no schedule the sky is always clear', () => {
  for (const tick of [0, 1, 999, 123456]) assert.deepEqual(weatherAt([], tick), { kind: 'clear', strength: 0 });
  assert.equal(scheduleFrames([]), 0);
  assert.equal(lightningAt([], 500), false);
});

test('a spell of weather builds up, holds, eases off, and the schedule repeats', () => {
  const schedule: WeatherSpan[] = [['clear', 5], ['rain', 20], ['snow', 10]];
  const total = scheduleFrames(schedule);
  assert.equal(total, 35 * STEP_HZ);
  assert.deepEqual(weatherAt(schedule, 0), { kind: 'clear', strength: 0 });
  const rain = 5 * STEP_HZ;
  assert.deepEqual(weatherAt(schedule, rain), { kind: 'rain', strength: 0 });
  assert.equal(weatherAt(schedule, rain + WEATHER_FADE / 2).strength, 0.5);
  assert.deepEqual(weatherAt(schedule, rain + WEATHER_FADE), { kind: 'rain', strength: 1 });
  assert.deepEqual(weatherAt(schedule, rain + 10 * STEP_HZ), { kind: 'rain', strength: 1 });
  assert.equal(weatherAt(schedule, rain + 20 * STEP_HZ - WEATHER_FADE / 4).strength, 0.25);
  assert.equal(weatherAt(schedule, 25 * STEP_HZ + WEATHER_FADE).kind, 'snow');
  // Round again.
  assert.deepEqual(weatherAt(schedule, total + rain + WEATHER_FADE), { kind: 'rain', strength: 1 });
  // Strength never leaves 0..1, and never jumps.
  let last = 0;
  for (let t = 0; t < total * 2; t++) {
    const s = weatherAt(schedule, t).strength;
    assert.ok(s >= 0 && s <= 1);
    assert.ok(Math.abs(s - last) <= 1 / WEATHER_FADE + 1e-9, `a jump at frame ${t}`);
    last = s;
  }
});

test('lightning comes only in a strong storm, about once every three seconds, on fixed frames', () => {
  const schedule: WeatherSpan[] = [['rain', 20], ['storm', 40]];
  let strikes = 0;
  for (let t = 0; t < scheduleFrames(schedule); t++) {
    if (!lightningAt(schedule, t)) continue;
    strikes++;
    const now = weatherAt(schedule, t);
    assert.equal(now.kind, 'storm');
    assert.ok(now.strength >= 0.7);
    assert.equal(lightningAt(schedule, t), true, 'the same answer when asked again');
  }
  const expected = (40 * STEP_HZ) / LIGHTNING_WINDOW;
  assert.ok(strikes >= expected - 3 && strikes <= expected, `${strikes} strikes, about ${expected} expected`);
});

test('the three rules: fog shortens sight, snow slows mobs, rain holds a fuse', () => {
  assert.equal(sightIn({ kind: 'fog', strength: 1 }), FOG_SIGHT);
  assert.equal(sightIn({ kind: 'fog', strength: 0 }), 1);
  assert.equal(paceIn({ kind: 'snow', strength: 1 }), SNOW_PACE);
  for (const kind of ['clear', 'rain', 'storm', 'snow'] as WeatherKind[]) assert.equal(sightIn({ kind, strength: 1 }), 1);
  for (const kind of ['clear', 'rain', 'storm', 'fog'] as WeatherKind[]) assert.equal(paceIn({ kind, strength: 1 }), 1);
  let held = 0;
  for (let t = 0; t < 300; t++) if (fuseHeldBy({ kind: 'rain', strength: 1 }, t)) held++;
  assert.equal(held, 100);
  for (let t = 0; t < 30; t++) {
    assert.equal(fuseHeldBy({ kind: 'clear', strength: 0 }, t), false);
    assert.equal(fuseHeldBy({ kind: 'snow', strength: 1 }, t), false);
    assert.equal(fuseHeldBy({ kind: 'rain', strength: 0.2 }, t), false, 'a drizzle does nothing');
  }
});

test('in fog a zombie does not notice a player it would see on a clear day', () => {
  // Nine tiles off: inside its normal sight, outside its sight in fog.
  const clear = createWorld(arena('chaser', 15));
  const foggy = createWorld(arena('chaser', 15, ['fog', 600]));
  foggy.tick = 20 * STEP_HZ;
  assert.equal(weatherNow(foggy).strength, 1);
  watch(clear, 40);
  watch(foggy, 40);
  assert.equal(clear.enemies[0]!.state, 'chase');
  assert.notEqual(foggy.enemies[0]!.state, 'chase');
});

test('in snow a chasing zombie covers less ground', () => {
  const run = (...spells: WeatherSpan[]): number => {
    const w = createWorld(arena('chaser', 15, ...spells));
    w.tick = 20 * STEP_HZ;
    const from = w.enemies[0]!.x;
    watch(w, 120);
    return from - w.enemies[0]!.x;
  };
  const clear = run();
  const snow = run(['snow', 600]);
  assert.ok(clear > 2 * TILE, `it gave chase (${clear} px)`);
  const ratio = snow / clear;
  assert.ok(ratio > SNOW_PACE - 0.08 && ratio < SNOW_PACE + 0.08, `it went ${ratio.toFixed(2)} as far in snow`);
});

test('in rain a lit fuse lasts half as long again', () => {
  const fuse = (...spells: WeatherSpan[]): number => {
    const w = createWorld(arena('exploder', 9, ...spells));
    w.tick = 20 * STEP_HZ;
    let lit = -1;
    for (let f = 0; f < 900; f++) {
      stepWorld(w, { ...NO_WORLD_INPUT });
      if (lit < 0 && w.events.some((e) => e.type === 'fuse-start')) lit = f;
      if (w.events.some((e) => e.type === 'explode')) return f - lit;
    }
    return -1;
  };
  const dry = fuse();
  const wet = fuse(['rain', 600]);
  assert.ok(dry > 30, `a dry fuse burns for ${dry} frames`);
  assert.ok(Math.abs(wet - dry * 1.5) <= 3, `a wet one for ${wet}, against ${dry} dry`);
  assert.ok(Math.abs(fuse(['storm', 600]) - wet) <= 2, 'a storm counts as rain');
});

test('each change of weather is announced once, and storms bring lightning', () => {
  const w = createWorld(arena('archer', 50, ['clear', 2], ['storm', 30], ['fog', 10]));
  const events = watch(w, 42 * STEP_HZ + 5);
  const kinds = events.filter((e) => e.type === 'weather').map((e) => (e as { kind: WeatherKind }).kind);
  assert.deepEqual(kinds, ['storm', 'fog', 'clear']);
  const strikes = events.filter((e) => e.type === 'lightning').length;
  assert.ok(strikes >= 3, `${strikes} strikes in a half-minute storm`);

  const dull = createWorld(arena('archer', 50));
  assert.ok(!watch(dull, 600).some((e) => e.type === 'weather' || e.type === 'lightning'), 'nothing where there is no schedule');
});

test('there is no weather under a roof', () => {
  const w = createWorld(buildLevel1);
  const schedule = w.level.weather;
  let stormAt = -1;
  for (let t = 0; t < scheduleFrames(schedule) && stormAt < 0; t++) if (weatherAt(schedule, t).kind === 'storm' && weatherAt(schedule, t).strength === 1) stormAt = t;
  assert.ok(stormAt >= 0);
  w.tick = stormAt;
  assert.equal(weatherNow(w).kind, 'storm');
  w.area = w.level.areas.findIndex((a) => a.theme === 'cave');
  assert.ok(w.area > 0);
  assert.deepEqual(weatherNow(w), { kind: 'clear', strength: 0 });
});

test('the weather keeps going when a life is lost', () => {
  const w = createWorld(arena('archer', 50, ['clear', 1], ['snow', 60]));
  watch(w, 8 * STEP_HZ);
  const before = weatherNow(w);
  assert.equal(before.kind, 'snow');
  w.player.y = 9999; // off the bottom of the map
  const events = watch(w, 200);
  assert.ok(events.some((e) => e.type === 'respawn'));
  assert.equal(weatherNow(w).kind, 'snow');
  assert.ok(!events.some((e) => e.type === 'weather'), 'and is not announced again');
});

test('every level has a sound schedule, and Level 1 shows rain, a storm and snow in two minutes', () => {
  const kinds: WeatherKind[] = ['clear', 'rain', 'snow', 'storm', 'fog'];
  LEVELS.forEach((build, i) => {
    const level = build();
    for (const [kind, seconds] of level.weather) {
      assert.ok(kinds.includes(kind), `Level ${i + 1}: "${kind}"`);
      assert.ok(seconds * STEP_HZ >= WEATHER_FADE * 2 || kind === 'clear', `Level ${i + 1}: ${kind} for ${seconds} s is too short to build up`);
    }
    const outdoors = level.areas.some((a) => a.theme === 'sky' || a.theme === 'night');
    if (level.weather.length > 0) assert.ok(outdoors, `Level ${i + 1} has weather but no sky`);
  });
  const seen = new Set<WeatherKind>();
  const first = LEVELS[0]!().weather;
  for (let t = 0; t < 120 * STEP_HZ; t++) {
    const now = weatherAt(first, t);
    if (now.strength === 1) seen.add(now.kind);
  }
  for (const kind of ['rain', 'storm', 'snow'] as WeatherKind[]) assert.ok(seen.has(kind), `Level 1 shows ${kind} at full strength in its first two minutes`);
  // Fog was taken out of the game at the user's request: it did not look good. The
  // rule for it is still in weather.ts, but no level may schedule it.
  LEVELS.forEach((build, i) => assert.ok(!build().weather.some(([kind]) => kind === 'fog'), `Level ${i + 1} schedules fog`));
});

test('rain runs straight into a storm and back, with no lull between', () => {
  assert.equal(runsInto('rain', 'storm'), true);
  assert.equal(runsInto('storm', 'rain'), true);
  assert.equal(runsInto('rain', 'rain'), true);
  for (const [a, b] of [['rain', 'fog'], ['storm', 'snow'], ['fog', 'snow'], ['clear', 'rain'], ['storm', 'clear'], ['clear', 'clear']] as Array<[WeatherKind, WeatherKind]>) {
    assert.equal(runsInto(a, b), false, `${a} into ${b}`);
  }
  const schedule: WeatherSpan[] = [['clear', 5], ['rain', 10], ['storm', 10], ['rain', 10], ['fog', 10]];
  const s = (seconds: number) => weatherAt(schedule, Math.round(seconds * STEP_HZ));
  assert.deepEqual(s(5), { kind: 'rain', strength: 0 }, 'rain builds from nothing after a clear sky');
  assert.deepEqual(s(14.9), { kind: 'rain', strength: 1 }, 'and is still full as the storm arrives');
  assert.deepEqual(s(15), { kind: 'storm', strength: 1 });
  assert.deepEqual(s(24.99), { kind: 'storm', strength: 1 });
  assert.deepEqual(s(25), { kind: 'rain', strength: 1 });
  assert.ok(s(34.5).strength < 0.2, 'the rain eases off before the fog');
  assert.deepEqual(s(35), { kind: 'fog', strength: 0 });
  // The fuse rule holds right across the join.
  for (let t = 9 * STEP_HZ; t < 31 * STEP_HZ; t += 3) assert.equal(fuseHeldBy(weatherAt(schedule, t), t), true, `frame ${t}`);
  // A level with one kind of weather all the time has it at full strength throughout.
  for (const t of [0, 1, 500, 5000]) assert.deepEqual(weatherAt([['snow', 30]], t), { kind: 'snow', strength: 1 });
});

test('going under a roof is not announced as the sky clearing', () => {
  const w = createWorld(buildLevel1);
  const schedule = w.level.weather;
  let rainAt = -1;
  for (let t = 0; t < scheduleFrames(schedule) && rainAt < 0; t++) if (weatherAt(schedule, t).kind === 'rain' && weatherAt(schedule, t).strength === 1) rainAt = t;
  w.tick = rainAt;
  let events = watch(w, 3);
  assert.deepEqual(events.filter((e) => e.type === 'weather').map((e) => (e as { kind: WeatherKind }).kind), ['rain']);
  // Down into the cave while it rains.
  const cave = w.level.areas.findIndex((a) => a.theme === 'cave');
  const a = w.level.areas[cave]!;
  w.area = cave;
  w.player.x = (a.tx + 3) * TILE;
  w.player.y = (a.ty + 2) * TILE;
  events = watch(w, 30);
  assert.ok(!events.some((e) => e.type === 'weather' || e.type === 'lightning'), 'nothing is said, and no lightning, underground');
  assert.equal(weatherNow(w).kind, 'clear', 'though no rain falls there');
  // The storm arrives while the hero is below: still nothing.
  let stormAt = -1;
  for (let t = w.tick; stormAt < 0; t++) if (weatherAt(schedule, t).kind === 'storm') stormAt = t;
  w.tick = stormAt - 1;
  w.player.y = (a.ty + 2) * TILE;
  w.player.vy = 0;
  events = watch(w, 4);
  assert.ok(!events.some((e) => e.type === 'weather'));
});

test('a level started again begins its weather as a first start does', () => {
  const first = createWorld(arena('archer', 50, ['fog', 30], ['snow', 30]));
  const opening = watch(first, 3).filter((e) => e.type === 'weather').map((e) => (e as { kind: WeatherKind }).kind);
  assert.deepEqual(opening, ['fog']);
  watch(first, 40 * STEP_HZ);
  assert.equal(weatherNow(first).kind, 'snow');
  restartLevel(first);
  assert.equal(first.tick, 0);
  const again = watch(first, 3).filter((e) => e.type === 'weather').map((e) => (e as { kind: WeatherKind }).kind);
  assert.deepEqual(again, opening, 'the same note, and no "sky clears"');

  const plain = createWorld(arena('archer', 50, ['clear', 5], ['rain', 30]));
  watch(plain, 12 * STEP_HZ);
  restartLevel(plain);
  assert.ok(!watch(plain, 3).some((e) => e.type === 'weather'), 'nothing to announce under a clear sky');
});
