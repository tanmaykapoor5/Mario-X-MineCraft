import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  GUIDE,
  GUIDE_BODY_LINES,
  GUIDE_CHAR_W,
  GUIDE_LINE_CHARS,
  GUIDE_MAX_LINES,
  GUIDE_SIDE_CHARS,
  GUIDE_SIDE_LINES,
  GUIDE_STAGE_W,
  guideBottom,
  guideLines,
  planGuide,
  wrapText,
} from '../src/game/guide.ts';
import { LEVELS } from '../src/levels/index.ts';

// The pixel font module needs a browser, so its glyph table is read from the
// source instead of imported (as in text.test.ts).
const source = readFileSync(new URL('../src/game/pixelfont.ts', import.meta.url), 'utf8');
const table = source.slice(source.indexOf('const GLYPHS'), source.indexOf('};', source.indexOf('const GLYPHS')));
const glyphs = new Set<string>();
for (const m of table.matchAll(/^\s+(?:'(.)'|"(.)"|([A-Za-z0-9])):/gm)) glyphs.add((m[1] ?? m[2] ?? m[3])!);
const undrawable = (text: string): string[] => [...text].filter((ch) => ch !== 'x' && !glyphs.has(ch.toUpperCase()));

test('the guide has an entry for every mob and every pickup found in the levels', () => {
  const mobs = new Set<string>();
  const pickups = new Set<string>();
  for (const build of LEVELS) {
    const level = build();
    for (const e of level.enemies) mobs.add(e.kind);
    for (const p of level.pickups) pickups.add(p.kind);
    for (const p of level.prizes.values()) if (p.kind !== 'coin' && p.kind !== 'blocks') pickups.add(p.kind);
  }
  assert.ok(mobs.size >= 5, `the levels hold ${mobs.size} kinds of mob`);
  for (const kind of mobs) assert.ok(GUIDE.some((g) => g.mob === kind), `no guide entry for the mob "${kind}"`);
  for (const kind of pickups) assert.ok(GUIDE.some((g) => g.pickup === kind), `no guide entry for the pickup "${kind}"`);
  // Drops are made in play, not placed in a level.
  for (const kind of ['powder', 'arrows']) assert.ok(GUIDE.some((g) => g.pickup === kind), `no guide entry for "${kind}"`);
});

test('every guide entry has a name, a description and a tip that fit the page', () => {
  const ids = new Set<string>();
  for (const g of GUIDE) {
    assert.ok(!ids.has(g.id), `"${g.id}" is listed twice`);
    ids.add(g.id);
    assert.ok(g.name.length >= 3 && g.name.length <= 16, `name "${g.name}"`);
    for (const text of [g.name, g.group, g.what, g.whatTouch ?? '', g.tip, g.tipTouch ?? '']) {
      assert.deepEqual(undrawable(text), [], `"${text}" has letters the font cannot draw`);
      assert.equal(text, text.toUpperCase(), `"${text}" is not in capitals`);
    }
    for (const text of [g.what, g.whatTouch ?? g.what, g.tip, g.tipTouch ?? g.tip]) {
      assert.ok(wrapText(text, GUIDE_SIDE_CHARS).length <= GUIDE_SIDE_LINES, `"${text}" is too long for the side layout`);
      const lines = wrapText(text, GUIDE_LINE_CHARS);
      assert.ok(lines.length >= 1 && lines.length <= GUIDE_MAX_LINES, `"${text}" takes ${lines.length} lines`);
      for (const line of lines) assert.ok(line.length <= GUIDE_LINE_CHARS, `"${line}" is too long`);
    }
    // A touch screen has no keys to name.
    const namesKey = /\bWITH [A-Z]\b|\bHOLD E\b|\b[A-Z] PUTS\b|\bKEYS?\b/;
    if (namesKey.test(g.tip)) assert.ok(g.tipTouch, `"${g.name}" names a key in its tip but has no touch wording`);
    if (namesKey.test(g.what)) assert.ok(g.whatTouch, `"${g.name}" names a key in its description but has no touch wording`);
    for (const text of [g.tipTouch, g.whatTouch]) if (text) assert.ok(!namesKey.test(text), `touch wording of "${g.name}" names a key: "${text}"`);
  }
});

test('wrapping keeps every word, in order, within the width', () => {
  const text = 'ONE TWO THREE FOUR FIVE SIX SEVEN EIGHT NINE TEN';
  const lines = wrapText(text, 12);
  assert.equal(lines.join(' '), text);
  for (const line of lines) assert.ok(line.length <= 12);
  assert.deepEqual(wrapText('', 10), []);
  assert.deepEqual(wrapText('SUPERCALIFRAGILISTIC', 5), ['SUPERCALIFRAGILISTIC']);
});

test('every guide entry fits on the page in every shape of window', () => {
  // Desktop windows, short wide ones (developer tools docked below), and
  // phones held sideways with and without the browser's bars.
  const windows: Array<[number, number]> = [
    [1920, 1080], [1440, 900], [1366, 650], [1280, 600], [1000, 500], [1500, 600], [1920, 600], [800, 600], [1024, 768],
    [844, 390], [844, 340], [800, 310], [667, 375], [640, 360], [600, 300], [568, 320], [932, 430], [740, 360], [512, 360], [256, 180],
  ];
  // And a sweep, so no size in between slips through.
  for (let w = 480; w <= 2000; w += 76) for (let h = 280; h <= 1200; h += 52) windows.push([w, h]);
  let sideSeen = 0;
  for (const [W, H] of windows) {
    const plan = planGuide(W, H);
    const where = `${W}x${H} (zoom ${plan.zoom}, ${plan.side ? 'side' : 'stacked'})`;
    assert.ok(plan.zoom >= 1 && Number.isInteger(plan.zoom), where);
    assert.ok(plan.chars >= GUIDE_SIDE_CHARS, `${where}: lines of ${plan.chars} letters`);
    assert.ok(plan.textX >= 0 && plan.textX + plan.chars * GUIDE_CHAR_W <= plan.viewW, `${where}: the words fit across`);
    assert.ok(plan.stageX >= 0 && plan.stageX + GUIDE_STAGE_W <= plan.viewW, `${where}: the stage fits across`);
    if (plan.side) {
      sideSeen++;
      assert.ok(plan.textX >= plan.stageX + GUIDE_STAGE_W, `${where}: the words clear the stage`);
    }
    for (const g of GUIDE) {
      for (const touch of [false, true]) {
        const full = wrapText((touch ? g.whatTouch : undefined) ?? g.what, plan.chars).length + wrapText((touch ? g.tipTouch : undefined) ?? g.tip, plan.chars).length;
        const { what, tip } = guideLines(g, plan, touch);
        assert.equal(what.length + tip.length, full, `${where}: "${g.name}" loses a line`);
        assert.ok(what.length + tip.length <= GUIDE_BODY_LINES, `${where}: "${g.name}" has too many lines`);
        assert.ok(guideBottom(plan, what.length, tip.length) <= plan.viewH, `${where}: "${g.name}" runs off the bottom (${guideBottom(plan, what.length, tip.length)} of ${plan.viewH})`);
      }
    }
  }
  assert.ok(sideSeen > 0, 'some short window uses the side-by-side layout');
});
