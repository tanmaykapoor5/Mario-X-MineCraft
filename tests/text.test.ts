import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LEVELS } from '../src/levels/index.ts';

// The pixel font module needs a browser, so its glyph table is read from the
// source instead of imported.
const source = readFileSync(new URL('../src/game/pixelfont.ts', import.meta.url), 'utf8');
const table = source.slice(source.indexOf('const GLYPHS'), source.indexOf('};', source.indexOf('const GLYPHS')));
const glyphs = new Set<string>();
for (const m of table.matchAll(/^\s+(?:'(.)'|"(.)"|([A-Za-z0-9])):/gm)) glyphs.add((m[1] ?? m[2] ?? m[3])!);

function drawable(text: string): string[] {
  const missing: string[] = [];
  for (const ch of text) {
    if (ch === 'x') continue;
    if (!glyphs.has(ch.toUpperCase())) missing.push(ch);
  }
  return missing;
}

test('the pixel font has letters, digits and the punctuation the game uses', () => {
  assert.ok(glyphs.size >= 45, `only found ${glyphs.size} glyphs`);
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .,!?:-+/\'>') assert.ok(glyphs.has(ch), `missing "${ch}"`);
  for (const [, rows] of table.matchAll(/:\s*'([.#|]+)'/g)) {
    const lines = rows!.split('|');
    assert.equal(lines.length, 7, `glyph "${rows}" has 7 rows`);
    for (const l of lines) assert.equal(l.length, 5, `glyph row "${l}" is 5 wide`);
  }
});

test('every hint and level name can be drawn', () => {
  for (const build of LEVELS) {
    const level = build();
    assert.deepEqual(drawable(level.name), [], `level name "${level.name}"`);
    for (const a of level.areas) assert.deepEqual(drawable(a.name), [], `area name "${a.name}"`);
    for (const h of level.hints) assert.deepEqual(drawable(h.text), [], `hint "${h.text}"`);
  }
});

test('every fixed line of text in the screens can be drawn', () => {
  // Pull the plain quoted strings out of the scene sources and check the
  // ones shown to the player (all capitals, so easy to tell apart).
  let checked = 0;
  for (const file of ['HudScene.ts', 'TitleScene.ts', 'PlayScene.ts', 'GuideScene.ts', 'WardrobeScene.ts']) {
    const text = readFileSync(new URL(`../src/game/${file}`, import.meta.url), 'utf8');
    for (const m of text.matchAll(/'([A-Z0-9!][^'\n$]*)'/g)) {
      const str = m[1]!;
      if (!/[A-Z]{3}/.test(str) || /[a-z]{2}/.test(str)) continue;
      assert.deepEqual(drawable(str), [], `"${str}" in ${file}`);
      checked++;
    }
  }
  assert.ok(checked > 25, `only ${checked} strings were checked`);
});

test('the touch-screen wording of every tip can be drawn and stays short', () => {
  // The rewording lives in the HUD; apply the same replacements here.
  const touchHint = (text: string): string =>
    text.startsWith('ARROWS:')
      ? 'ARROWS MOVE. JUMP AND RUN ARE ON THE RIGHT'
      : text
          .replace('PRESS F TO', 'PRESS FIRE TO')
          .replace('HOLD E: MINE', 'HOLD THE MINE BUTTON')
          .replace('DOWN + Q:', 'DOWN + BUILD:')
          .replace('C: CRAFT.', 'CRAFT:')
          .replace('DOWN: ENTER', 'PRESS DOWN: ENTER');
  for (const build of LEVELS) {
    for (const h of build().hints) {
      const t = touchHint(h.text);
      assert.deepEqual(drawable(t), [], `touch tip "${t}"`);
      assert.ok(t.length <= 44, `touch tip "${t}" is short enough`);
      // No bare key letters are left for a player with no keyboard.
      assert.ok(!/\b[EQFC]:|\bPRESS F\b/.test(t), `touch tip "${t}" names a key`);
    }
  }
});
