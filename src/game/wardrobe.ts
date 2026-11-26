// The wardrobe: outfits, hats, armour and looks for the hero, bought with
// coins. Coins collected in a level are banked when the level is cleared;
// the bank, what is owned and what is worn are kept in the browser between
// visits. Everything here is for show: nothing bought changes the rules.
//
// No Phaser in this file, so tests can read it. `art.ts` turns a HeroStyle
// into pictures, and WardrobeScene is the shop.

export type Slot = 'outfit' | 'hat' | 'armour' | 'look';
export const SLOTS: readonly Slot[] = ['outfit', 'hat', 'armour', 'look'];
export const SLOT_NAME: Record<Slot, string> = { outfit: 'OUTFIT', hat: 'HAT', armour: 'ARMOUR', look: 'LOOK' };

export type HatShape = 'cap' | 'helmet' | 'straw' | 'hood' | 'bowler' | 'wizard' | 'crown';
export type ArmourKind = 'none' | 'leather' | 'iron' | 'gold';

/** Everything the artist needs to draw the hero. Colours are #rrggbb. */
export interface HeroStyle {
  skin: string;
  skinShade: string;
  hair: string;
  shirt: string;
  shirtDark: string;
  shirtLight: string;
  legs: string;
  shoe: string;
  /** The outfit's second colour: the cap and the hood take it. */
  accent: string;
  accentLight: string;
  accentDark: string;
  hat: HatShape;
  armour: ArmourKind;
}

export interface Item {
  id: string;
  slot: Slot;
  name: string;
  /** Coins. The first item of each slot is free and owned from the start. */
  price: number;
}

interface OutfitColours {
  shirt: string;
  shirtDark: string;
  shirtLight: string;
  legs: string;
  shoe: string;
  accent: string;
  accentLight: string;
  accentDark: string;
}

const OUTFITS: Record<string, OutfitColours> = {
  'outfit-explorer': { shirt: '#c05a2e', shirtDark: '#8f3f20', shirtLight: '#d6774a', legs: '#33384d', shoe: '#5a3d2b', accent: '#2f7f78', accentLight: '#58a89e', accentDark: '#1d524f' },
  'outfit-forest': { shirt: '#3f7d4a', shirtDark: '#2a5633', shirtLight: '#5fa06a', legs: '#4a3b2a', shoe: '#2e2219', accent: '#8a6a34', accentLight: '#b08a4c', accentDark: '#5c4520' },
  'outfit-sunny': { shirt: '#e0b23a', shirtDark: '#a87f1e', shirtLight: '#f2d06a', legs: '#3b5a8c', shoe: '#6b4226', accent: '#d9534a', accentLight: '#ee8078', accentDark: '#9c342d' },
  'outfit-crimson': { shirt: '#a8323e', shirtDark: '#742029', shirtLight: '#cf5560', legs: '#2b2b38', shoe: '#1c1c24', accent: '#d9a441', accentLight: '#f0c96e', accentDark: '#9c7222' },
  'outfit-royal': { shirt: '#3d59a8', shirtDark: '#2a3d78', shirtLight: '#6b86cf', legs: '#d8d4c6', shoe: '#3a2a1e', accent: '#b23a48', accentLight: '#d6626f', accentDark: '#7a2530' },
  'outfit-midnight': { shirt: '#2c2f45', shirtDark: '#1c1e30', shirtLight: '#474b6b', legs: '#15161f', shoe: '#0d0e14', accent: '#3aa7c9', accentLight: '#7fd6ff', accentDark: '#236c85' },
};

const LOOKS: Record<string, { skin: string; skinShade: string; hair: string }> = {
  'look-classic': { skin: '#e8b890', skinShade: '#c48f6a', hair: '#1d524f' },
  'look-amber': { skin: '#c98d5e', skinShade: '#a26c44', hair: '#2a1a12' },
  'look-umber': { skin: '#8d5a3b', skinShade: '#6e432a', hair: '#15100c' },
  'look-frost': { skin: '#f3d9c4', skinShade: '#d7b69c', hair: '#dfe3ea' },
  'look-ember': { skin: '#e8b890', skinShade: '#c48f6a', hair: '#c0392b' },
  'look-stone': { skin: '#9aa3ad', skinShade: '#77808a', hair: '#555d68' },
  'look-moss': { skin: '#8fb873', skinShade: '#6c9454', hair: '#3d5a2c' },
};

const HATS: Record<string, HatShape> = {
  'hat-cap': 'cap',
  'hat-helmet': 'helmet',
  'hat-straw': 'straw',
  'hat-hood': 'hood',
  'hat-bowler': 'bowler',
  'hat-wizard': 'wizard',
  'hat-crown': 'crown',
};

const ARMOUR: Record<string, ArmourKind> = {
  'armour-none': 'none',
  'armour-leather': 'leather',
  'armour-iron': 'iron',
  'armour-gold': 'gold',
};

export const ITEMS: readonly Item[] = [
  { id: 'outfit-explorer', slot: 'outfit', name: 'EXPLORER', price: 0 },
  { id: 'outfit-forest', slot: 'outfit', name: 'FORESTER', price: 15 },
  { id: 'outfit-sunny', slot: 'outfit', name: 'SUNNY', price: 20 },
  { id: 'outfit-crimson', slot: 'outfit', name: 'CRIMSON', price: 25 },
  { id: 'outfit-royal', slot: 'outfit', name: 'ROYAL', price: 35 },
  { id: 'outfit-midnight', slot: 'outfit', name: 'MIDNIGHT', price: 50 },

  { id: 'hat-cap', slot: 'hat', name: 'CAP', price: 0 },
  { id: 'hat-helmet', slot: 'hat', name: 'MINER HELMET', price: 15 },
  { id: 'hat-straw', slot: 'hat', name: 'STRAW HAT', price: 20 },
  { id: 'hat-hood', slot: 'hat', name: 'HOOD', price: 25 },
  { id: 'hat-bowler', slot: 'hat', name: 'BOWLER', price: 30 },
  { id: 'hat-wizard', slot: 'hat', name: 'WIZARD HAT', price: 45 },
  { id: 'hat-crown', slot: 'hat', name: 'CROWN', price: 60 },

  { id: 'armour-none', slot: 'armour', name: 'NONE', price: 0 },
  { id: 'armour-leather', slot: 'armour', name: 'LEATHER', price: 30 },
  { id: 'armour-iron', slot: 'armour', name: 'IRON PLATE', price: 45 },
  { id: 'armour-gold', slot: 'armour', name: 'GOLD PLATE', price: 90 },

  { id: 'look-classic', slot: 'look', name: 'CLASSIC', price: 0 },
  { id: 'look-amber', slot: 'look', name: 'AMBER', price: 10 },
  { id: 'look-umber', slot: 'look', name: 'UMBER', price: 10 },
  { id: 'look-frost', slot: 'look', name: 'FROST', price: 20 },
  { id: 'look-ember', slot: 'look', name: 'EMBER', price: 20 },
  { id: 'look-stone', slot: 'look', name: 'STONE', price: 40 },
  { id: 'look-moss', slot: 'look', name: 'MOSS', price: 40 },
];

/** The most coins the bank holds. */
export const BANK_MAX = 99999;

export interface Wardrobe {
  /** Coins saved up to spend. */
  bank: number;
  /** Ids of everything owned, the free items included. */
  owned: string[];
  /** The item worn in each slot. */
  worn: Record<Slot, string>;
}

export function itemsIn(slot: Slot): Item[] {
  return ITEMS.filter((i) => i.slot === slot);
}

export function findItem(id: string): Item | undefined {
  return ITEMS.find((i) => i.id === id);
}

/** The free item of a slot: what is worn before anything is bought. */
export function defaultOf(slot: Slot): Item {
  return itemsIn(slot)[0]!;
}

export function freshWardrobe(): Wardrobe {
  const worn = {} as Record<Slot, string>;
  for (const slot of SLOTS) worn[slot] = defaultOf(slot).id;
  return { bank: 0, owned: SLOTS.map((s) => defaultOf(s).id), worn };
}

export function owns(w: Wardrobe, id: string): boolean {
  return w.owned.includes(id);
}

export function canBuy(w: Wardrobe, id: string): boolean {
  const item = findItem(id);
  return item !== undefined && !owns(w, id) && w.bank >= item.price;
}

/** Buys an item if there are coins enough. Returns whether it was bought. */
export function buy(w: Wardrobe, id: string): boolean {
  if (!canBuy(w, id)) return false;
  w.bank -= findItem(id)!.price;
  w.owned.push(id);
  return true;
}

/** Puts on an owned item, in place of whatever was in its slot. Returns whether it was put on. */
export function wear(w: Wardrobe, id: string): boolean {
  const item = findItem(id);
  if (!item || !owns(w, id)) return false;
  w.worn[item.slot] = id;
  return true;
}

/** Adds coins to the bank. Anything that is not a whole number above zero is ignored. */
export function deposit(w: Wardrobe, coins: number): number {
  if (!Number.isFinite(coins) || coins <= 0) return 0;
  const before = w.bank;
  w.bank = Math.min(BANK_MAX, w.bank + Math.floor(coins));
  return w.bank - before;
}

/** The coins a cleared level adds to the bank: those picked up in it, not those carried in. */
export function earnedIn(coinsNow: number, coinsAtStart: number): number {
  return Math.max(0, Math.floor(coinsNow) - Math.max(0, Math.floor(coinsAtStart)));
}

/** How the hero looks with the given items on. Unknown ids fall back to the free item. */
export function styleOf(worn: Record<Slot, string>): HeroStyle {
  const outfit = OUTFITS[worn.outfit] ?? OUTFITS[defaultOf('outfit').id]!;
  const look = LOOKS[worn.look] ?? LOOKS[defaultOf('look').id]!;
  return {
    ...look,
    ...outfit,
    hat: HATS[worn.hat] ?? 'cap',
    armour: ARMOUR[worn.armour] ?? 'none',
  };
}

// ------------------------------------------------------------- saving

export const WARDROBE_KEY = 'blockbound-wardrobe';

export function serialise(w: Wardrobe): string {
  return JSON.stringify({ v: 1, bank: w.bank, owned: w.owned, worn: w.worn });
}

/**
 * Reads a saved wardrobe. Whatever is wrong with the text (missing, broken,
 * edited by hand), the result is always a sound wardrobe: unknown items are
 * dropped, the free items are always owned, and nothing is worn that is not
 * owned.
 */
export function parseWardrobe(text: string | null | undefined): Wardrobe {
  const w = freshWardrobe();
  if (!text) return w;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return w;
  }
  if (typeof data !== 'object' || data === null) return w;
  const saved = data as { bank?: unknown; owned?: unknown; worn?: unknown };
  if (typeof saved.bank === 'number' && Number.isFinite(saved.bank)) w.bank = Math.max(0, Math.min(BANK_MAX, Math.floor(saved.bank)));
  if (Array.isArray(saved.owned)) {
    for (const id of saved.owned) {
      if (typeof id === 'string' && findItem(id) && !w.owned.includes(id)) w.owned.push(id);
    }
  }
  if (typeof saved.worn === 'object' && saved.worn !== null) {
    const worn = saved.worn as Record<string, unknown>;
    for (const slot of SLOTS) {
      const id = worn[slot];
      if (typeof id === 'string' && findItem(id)?.slot === slot && w.owned.includes(id)) w.worn[slot] = id;
    }
  }
  return w;
}

// The last wardrobe saved, kept here too. If the browser's storage cannot be
// read or written (blocked, full, a private window), this copy is used, so
// coins banked and things bought still hold until the page is closed.
let remembered: string | null = null;
let storageWorks = true;

/** The wardrobe kept in this browser, or a fresh one. Always a new object. */
export function loadWardrobe(): Wardrobe {
  if (storageWorks && typeof localStorage !== 'undefined') {
    try {
      return parseWardrobe(localStorage.getItem(WARDROBE_KEY));
    } catch {
      storageWorks = false;
    }
  }
  return parseWardrobe(remembered);
}

export function saveWardrobe(w: Wardrobe): void {
  remembered = serialise(w);
  if (!storageWorks || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(WARDROBE_KEY, remembered);
  } catch {
    // From now on the copy in memory is the one to trust: what is in storage is stale.
    storageWorks = false;
  }
}

/** Forget the copy in memory and trust the browser's storage again. For tests. */
export function forgetWardrobeStore(): void {
  remembered = null;
  storageWorks = true;
}

// ------------------------------------------------------------- the shop page

/** The shop page, in game pixels. */
export const SHOP_W = 248;
export const SHOP_H = 138;

/**
 * Where the shop page goes in a window `W` by `H` screen pixels: the game's
 * usual zoom, dropped a step at a time if the page would not fit.
 */
export function planShop(W: number, H: number): { zoom: number; x: number; y: number; viewW: number; viewH: number } {
  let zoom = Math.max(1, Math.min(Math.ceil(Math.max(W / 480, H / 270)), Math.floor(W / 256)));
  while (zoom > 1 && (H / zoom < SHOP_H + 6 || W / zoom < SHOP_W + 6)) zoom--;
  const viewW = W / zoom;
  const viewH = H / zoom;
  return { zoom, viewW, viewH, x: Math.max(0, Math.floor((viewW - SHOP_W) / 2)), y: Math.max(0, Math.floor((viewH - SHOP_H) / 2)) };
}
