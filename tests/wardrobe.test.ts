import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  BANK_MAX,
  ITEMS,
  SHOP_H,
  SHOP_W,
  SLOTS,
  SLOT_NAME,
  buy,
  canBuy,
  defaultOf,
  deposit,
  earnedIn,
  findItem,
  forgetWardrobeStore,
  freshWardrobe,
  itemsIn,
  loadWardrobe,
  owns,
  parseWardrobe,
  planShop,
  saveWardrobe,
  serialise,
  styleOf,
  wear,
  type Slot,
} from '../src/game/wardrobe.ts';

// The pixel font module needs a browser, so its glyph table is read from the
// source instead of imported (as in text.test.ts).
const source = readFileSync(new URL('../src/game/pixelfont.ts', import.meta.url), 'utf8');
const table = source.slice(source.indexOf('const GLYPHS'), source.indexOf('};', source.indexOf('const GLYPHS')));
const glyphs = new Set<string>();
for (const m of table.matchAll(/^\s+(?:'(.)'|"(.)"|([A-Za-z0-9])):/gm)) glyphs.add((m[1] ?? m[2] ?? m[3])!);
const undrawable = (text: string): string[] => [...text].filter((ch) => ch !== 'x' && !glyphs.has(ch.toUpperCase()));

test('the wardrobe has outfits, hats, armour and looks, each with a free one to start', () => {
  const ids = new Set<string>();
  for (const item of ITEMS) {
    assert.ok(!ids.has(item.id), `"${item.id}" is listed twice`);
    ids.add(item.id);
    assert.ok(item.id.startsWith(`${item.slot}-`), `"${item.id}" is filed under ${item.slot}`);
    assert.ok(Number.isInteger(item.price) && item.price >= 0 && item.price <= 500, `${item.id} costs ${item.price}`);
    assert.deepEqual(undrawable(item.name), [], `"${item.name}" has letters the font cannot draw`);
    assert.ok(item.name.length >= 3 && item.name.length <= 12, `"${item.name}" fits its row`);
  }
  for (const slot of SLOTS) {
    const items = itemsIn(slot);
    assert.ok(items.length >= 4, `${slot} has ${items.length} to choose from`);
    assert.equal(items[0]!.price, 0, `the first ${slot} is free`);
    assert.ok(items.slice(1).every((i) => i.price > 0), `every other ${slot} costs something`);
    assert.equal(new Set(items.map((i) => i.name)).size, items.length, `no two ${slot} items share a name`);
    assert.deepEqual(undrawable(SLOT_NAME[slot]), []);
    // The longest row must fit the page: "ARMOUR  < GOLD PLATE >".
    for (const i of items) assert.ok((SLOT_NAME[slot].length + 6 + i.name.length) * 6 <= SHOP_W - 94, `the row for ${i.name} is too wide`);
  }
});

test('a new player owns and wears the free items and has no coins', () => {
  const w = freshWardrobe();
  assert.equal(w.bank, 0);
  for (const slot of SLOTS) {
    assert.equal(w.worn[slot], defaultOf(slot).id);
    assert.ok(owns(w, defaultOf(slot).id));
  }
  assert.equal(w.owned.length, SLOTS.length);
});

test('buying takes the price from the bank, once, and only when there are coins enough', () => {
  const w = freshWardrobe();
  const crown = findItem('hat-crown')!;
  assert.equal(canBuy(w, crown.id), false);
  assert.equal(buy(w, crown.id), false, 'no coins');
  assert.equal(w.bank, 0);
  assert.ok(!owns(w, crown.id));

  deposit(w, crown.price - 1);
  assert.equal(buy(w, crown.id), false, 'one coin short');
  deposit(w, 1);
  assert.equal(buy(w, crown.id), true);
  assert.equal(w.bank, 0);
  assert.ok(owns(w, crown.id));

  deposit(w, 500);
  assert.equal(buy(w, crown.id), false, 'already owned');
  assert.equal(w.bank, 500, 'and not charged twice');
  assert.equal(buy(w, 'hat-of-nothing'), false, 'no such item');
  assert.equal(buy(w, defaultOf('hat').id), false, 'the free item is already owned');
  assert.equal(w.bank, 500);
});

test('only an owned item can be worn, and it takes the place of the last in its slot', () => {
  const w = freshWardrobe();
  assert.equal(wear(w, 'armour-gold'), false, 'not owned');
  assert.equal(w.worn.armour, 'armour-none');
  deposit(w, 1000);
  buy(w, 'armour-gold');
  buy(w, 'armour-iron');
  assert.equal(w.worn.armour, 'armour-none', 'buying does not put it on');
  assert.equal(wear(w, 'armour-gold'), true);
  assert.equal(w.worn.armour, 'armour-gold');
  assert.equal(wear(w, 'armour-iron'), true);
  assert.equal(w.worn.armour, 'armour-iron');
  assert.equal(w.worn.hat, defaultOf('hat').id, 'other slots are left alone');
  assert.equal(wear(w, 'nothing'), false);
});

test('the bank only ever takes whole coins above zero, up to its limit', () => {
  const w = freshWardrobe();
  for (const bad of [0, -5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) assert.equal(deposit(w, bad), 0);
  assert.equal(w.bank, 0);
  assert.equal(deposit(w, 7.9), 7);
  assert.equal(deposit(w, BANK_MAX), BANK_MAX - 7);
  assert.equal(w.bank, BANK_MAX);
  assert.equal(deposit(w, 10), 0);
});

test('a cleared level banks the coins picked up in it, not those carried in', () => {
  assert.equal(earnedIn(37, 0), 37);
  assert.equal(earnedIn(120, 80), 40);
  assert.equal(earnedIn(80, 80), 0);
  assert.equal(earnedIn(10, 80), 0, 'never less than nothing');
  assert.equal(earnedIn(12.7, -3), 12);
});

test('a saved wardrobe comes back as it was', () => {
  const w = freshWardrobe();
  deposit(w, 300);
  for (const id of ['hat-wizard', 'outfit-royal', 'armour-leather', 'look-frost']) {
    buy(w, id);
    wear(w, id);
  }
  const back = parseWardrobe(serialise(w));
  assert.deepEqual(back, w);
});

test('a missing, broken or doctored save always gives a sound wardrobe', () => {
  const fresh = freshWardrobe();
  for (const text of [null, undefined, '', 'not json', '42', 'null', '[]', '{"bank":"lots"}', '{"owned":7,"worn":"hat"}']) {
    assert.deepEqual(parseWardrobe(text), fresh, `from ${JSON.stringify(text)}`);
  }
  const odd = parseWardrobe(
    JSON.stringify({
      bank: -50,
      owned: ['hat-crown', 'hat-crown', 'no-such-thing', 12, null],
      worn: { hat: 'armour-gold', outfit: 'outfit-midnight', armour: 'armour-gold', look: 'look-classic', extra: 'x' },
    }),
  );
  assert.equal(odd.bank, 0, 'no debts');
  assert.deepEqual(odd.owned.filter((id) => id === 'hat-crown').length, 1, 'no doubles');
  assert.ok(!odd.owned.includes('no-such-thing'));
  for (const slot of SLOTS) assert.ok(owns(odd, defaultOf(slot).id), `the free ${slot} is always owned`);
  assert.equal(odd.worn.hat, defaultOf('hat').id, 'an armour is not a hat');
  assert.equal(odd.worn.outfit, defaultOf('outfit').id, 'nothing is worn that is not owned');
  assert.equal(odd.worn.armour, defaultOf('armour').id);
  assert.equal(parseWardrobe('{"bank":1e12}').bank, BANK_MAX);
  assert.equal(parseWardrobe('{"bank":12.9}').bank, 12);
});

test('every item changes how the hero is drawn, and every style is complete', () => {
  const colour = /^#[0-9a-f]{6}$/;
  const base = freshWardrobe().worn;
  const plain = JSON.stringify(styleOf(base));
  for (const item of ITEMS) {
    const style = styleOf({ ...base, [item.slot]: item.id } as Record<Slot, string>);
    for (const [key, value] of Object.entries(style)) {
      if (key === 'hat' || key === 'armour') assert.ok(typeof value === 'string' && value.length > 0);
      else assert.match(value as string, colour, `${item.id}: ${key}`);
    }
    if (item.price > 0) assert.notEqual(JSON.stringify(style), plain, `${item.id} looks no different from the free one`);
  }
  // No two items of a slot look the same.
  for (const slot of SLOTS) {
    const looks = itemsIn(slot).map((i) => JSON.stringify(styleOf({ ...base, [slot]: i.id } as Record<Slot, string>)));
    assert.equal(new Set(looks).size, looks.length, `two ${slot} items look alike`);
  }
  // An id that is not in the list falls back to the free item, without failing.
  assert.equal(JSON.stringify(styleOf({ outfit: 'x', hat: 'x', armour: 'x', look: 'x' })), plain);
});

test('the shop page fits every shape of window', () => {
  const windows: Array<[number, number]> = [[1920, 1080], [1366, 650], [1000, 400], [1500, 600], [844, 340], [800, 310], [640, 360], [600, 300], [568, 320], [256, 180], [300, 150]];
  for (let w = 300; w <= 2000; w += 68) for (let h = 150; h <= 1200; h += 47) windows.push([w, h]);
  for (const [W, H] of windows) {
    const plan = planShop(W, H);
    const where = `${W}x${H} at zoom ${plan.zoom}`;
    assert.ok(Number.isInteger(plan.zoom) && plan.zoom >= 1, where);
    assert.ok(plan.x >= 0 && plan.x + SHOP_W <= plan.viewW + 1e-9, `${where}: fits across`);
    assert.ok(plan.y >= 0 && plan.y + SHOP_H <= plan.viewH + 1e-9, `${where}: fits down`);
  }
});

// A stand-in for the browser's storage, which node does not have.
function withStorage(storage: { getItem(key: string): string | null; setItem(key: string, value: string): void } | undefined, run: () => void): void {
  const g = globalThis as { localStorage?: unknown };
  const had = Object.getOwnPropertyDescriptor(g, 'localStorage');
  Object.defineProperty(g, 'localStorage', { value: storage, configurable: true, writable: true });
  forgetWardrobeStore();
  try {
    run();
  } finally {
    if (had) Object.defineProperty(g, 'localStorage', had);
    else delete g.localStorage;
    forgetWardrobeStore();
  }
}

/** What a level cleared with some coins does, then what a later screen reads. */
function bankAndReadBack(coins: number): number {
  const w = loadWardrobe();
  deposit(w, coins);
  saveWardrobe(w);
  return loadWardrobe().bank;
}

test('coins banked are still there on the next screen, whatever the browser storage does', () => {
  // Working storage: saved and read back.
  const kept = new Map<string, string>();
  withStorage({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) }, () => {
    assert.equal(bankAndReadBack(40), 40);
    assert.equal(bankAndReadBack(5), 45);
    assert.ok(kept.size === 1);
  });
  // No storage at all.
  withStorage(undefined, () => {
    assert.equal(bankAndReadBack(40), 40);
    assert.equal(bankAndReadBack(5), 45);
  });
  // Storage that refuses everything (blocked site data, a sandboxed frame).
  const refuse = (): never => {
    throw new Error('blocked');
  };
  withStorage({ getItem: refuse, setItem: refuse }, () => {
    assert.equal(loadWardrobe().bank, 0);
    assert.equal(bankAndReadBack(40), 40, 'held in memory');
    assert.equal(bankAndReadBack(5), 45);
  });
  // Storage that can be read but is full: an old save must not win over what was just earned.
  const old = serialise({ ...freshWardrobe(), bank: 7 });
  withStorage({ getItem: () => old, setItem: refuse }, () => {
    assert.equal(loadWardrobe().bank, 7);
    assert.equal(bankAndReadBack(40), 47, 'the new total, not the stale 7');
    const w = loadWardrobe();
    assert.equal(buy(w, 'look-amber'), true);
    wear(w, 'look-amber');
    saveWardrobe(w);
    assert.equal(loadWardrobe().worn.look, 'look-amber', 'a purchase holds too');
    assert.equal(loadWardrobe().bank, 37);
  });
});

test('every read of the wardrobe is a fresh copy', () => {
  withStorage(undefined, () => {
    const a = loadWardrobe();
    deposit(a, 99);
    assert.equal(loadWardrobe().bank, 0, 'coins added but not saved do not leak');
    saveWardrobe(a);
    const b = loadWardrobe();
    b.owned.push('hat-crown');
    assert.ok(!loadWardrobe().owned.includes('hat-crown'));
  });
});
