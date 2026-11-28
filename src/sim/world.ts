import { boxesOverlap, lineClear } from './body.ts';
import { TILE } from './constants.ts';
import type { Bounds } from './camera.ts';
import {
  BOMB_GRAVITY,
  BOSS_HURT,
  BOSS_INVULN,
  CHAIN_FUSE,
  SHORT_FUSE,
  ENEMY_H,
  KICK_GRACE,
  arrowHits,
  createEnemy,
  killEnemy,
  lightShortFuse,
  stepArrow,
  stepEnemy,
  type Arrow,
  type Bomb,
  type Enemy,
  type EnemyEvent,
  type EnemyKind,
} from './enemy.ts';
import { Grid, Tile, mineFrames } from './grid.ts';
import { fuseHeldBy, lightningAt, paceIn, sightIn, weatherAt, type WeatherKind, type WeatherState } from './weather.ts';
import { lodgeDoorX, standAt, type Level, type LevelFactory, type PickupKind, type PipeDef, type PrizeDef } from './level.ts';
import { STEP_HZ } from './constants.ts';
import { createPlatform, stepPlatform, type Platform } from './platform.ts';
import { createPlayer, NO_INPUT, resizePlayer, stepPlayer, type Player, type PlayerInput } from './player.ts';

// ------------------------------------------------------------ tuning

export const START_LIVES = 3;
export const MAX_LIVES = 9;
export const COINS_PER_LIFE = 100;
export const MAX_BLOCKS = 30;
/** How far from the player's centre a tile can be mined or placed, in pixels. */
export const REACH = 3.5 * TILE;
export const PLACE_COOLDOWN = 5; // short enough to bridge at a full run
export const BUMP_FRAMES = 12;
export const DYING_FRAMES = 70;
/** Frames an end screen ignores the button, so it cannot be skipped by accident. */
export const END_SCREEN_LOCK = 40;
const PIPE_SPEED = 0.5;
const FLAG_SLIDE_SPEED = 2;
const FLAG_PAUSE = 30;
/** The longest the walk to the lodge may take, should something stand in the way. */
const FLAG_WALK_MAX = 150;
/** A beat at the door before the level counts as complete. */
const FLAG_ENTER_PAUSE = 24;
const FLAG_MAX_BONUS = 10;
/** Falling this far below the bottom of an area counts as lost. */
const AREA_KILL_MARGIN = 8;

export const START_HEARTS = 3;
export const MAX_HEARTS = 4;
/** Frames of safety after being hurt. */
export const MERCY_FRAMES = 90;
/** Frames the controls are locked while knocked back. */
export const STUN_FRAMES = 14;
export const INVISIBLE_FRAMES = 240;
/** A short safety window when invisibility runs out. */
export const INVISIBLE_GRACE = 18;
/** The flame gun the player always carries: a few shots that refill by themselves. */
export const HEAT_MAX = 5;
export const HEAT_RECHARGE = 70;
export const FIRE_COOLDOWN = 14;
const SHOT_SPEED = 5;
const SHOT_LIFE = 44;
/** The better gun, from a pickup: bigger, faster shots that hit twice as hard and burst. */
export const AMMO_PER_PICKUP = 12;
export const MAX_AMMO = 24;
export const INFERNO_COOLDOWN = 9;
const INFERNO_SPEED = 6.5;
const INFERNO_LIFE = 60;
export const INFERNO_RADIUS = 1.4 * TILE;
/** The four building materials, in hotbar order, and the tile each one places. */
export const MATERIALS = [Tile.SOIL, Tile.STONE, Tile.BRICK, Tile.CRATE] as const;
export const MATERIAL_NAMES = ['SOIL', 'STONE', 'BRICK', 'CRATE'] as const;
/** Hotbar slot of the crate, and of TNT (which is kept apart from the materials). */
export const CRATE_SLOT = 3;
export const TNT_SLOT = 4;
export const MAX_ITEM = 9;
/** Frames from fire touching TNT to the blast, and when one blast sets off another. */
export const TNT_FUSE = 50;
export const TNT_CHAIN_FUSE = 12;
const TNT_BOSS_DAMAGE = 3;
/** The last minute on the clock sounds a warning. */
/** The sword: swings a pickup gives, the most held, its reach in front of the player, and frames between swings. */
export const SWORD_SWINGS = 12;
export const MAX_SWORD = 24;
export const SWORD_REACH = 22;
export const SWORD_COOLDOWN = 16;
const SWORD_BOSS_DAMAGE = 2;
/** Bombs the player throws: how many a pickup gives, the most held, and frames between throws. */
export const BOMBS_PER_PICKUP = 3;
export const MAX_BOMBS = 9;
export const BOMB_THROW_COOLDOWN = 26;
// A lob of about six tiles that clears a one-tile block but not a wall.
const THROW_SPEED = 2.2;
const THROW_LIFT = 2.6;
/** A thrown bomb breaks blocks and hurts mobs this far out, and the thrower only if much closer. */
export const THROWN_BLOCK_RADIUS = 1.9 * TILE;
export const THROWN_HURT_RADIUS = 2.4 * TILE;
export const THROWN_SELF_RADIUS = 1.4 * TILE;
const THROWN_BOSS_DAMAGE = 2;
/** What each treasure is worth, and the bonus for finding every one in a level. */
export const TREASURE_COINS = 20;
export const TREASURE_SCORE = 1000;
export const TREASURE_ALL_COINS = 50;

export const HURRY_SECONDS = 60;
/** Points. */
export const SCORE = {
  coin: 10,
  prize: 20,
  stomp: 100,
  kill: 50,
  kick: 200,
  powerUp: 100,
  checkpoint: 200,
  brick: 10,
  bossHit: 200,
  bossKill: 2000,
  timeBonusPerSecond: 10,
  flagPerBonus: 100,
} as const;
/** The day and night cycle, in frames: day, dusk, night, dawn. */
const DAY_FRAMES = 40 * 60;
const DUSK_FRAMES = 5 * 60;
const NIGHT_FRAMES = 20 * 60;
const DAWN_FRAMES = 5 * 60;
/** How much faster the common mobs move in full night. */
const NIGHT_PACE = 0.3;

/** The boss's shock wave. */
const WAVE_SPEED = 2.4;
const WAVE_LIFE = 80;
const STOMP_BOUNCE = 4;
const KNOCKBACK = 1.4;
const KNOCKBACK_STRONG = 1.8;
/** Blocks inside this distance of a blast are destroyed. */
export const BLAST_BLOCK_RADIUS = 2.6 * TILE;
/** The player and other mobs inside this distance are caught by a blast. */
export const BLAST_HURT_RADIUS = 3.2 * TILE;
/** Mobs further than this from the player stand still, off screen. */
export const ACTIVE_RANGE = 360;
/** A boss bomb breaks blocks this close, and catches the player a little further out. */
export const BOMB_BLOCK_RADIUS = 1.3 * TILE;
export const BOMB_HURT_RADIUS = 1.7 * TILE;
const BOSS_BOUNCE = 5;

// ------------------------------------------------------------- types

export type Mode = 'play' | 'pipe' | 'flag' | 'dying' | 'complete' | 'gameover';

export interface Cell {
  tx: number;
  ty: number;
}

export interface WorldInput extends PlayerInput {
  /** Mine button held. */
  mine: boolean;
  /** Place button held. */
  place: boolean;
  /** Tile the mouse points at, or null to aim with the keyboard. */
  aim: Cell | null;
  /** Fire button held. */
  fire: boolean;
  /** Hotbar slot chosen this step (0-4), or null. */
  select: number | null;
  /** Throw-a-bomb button held. Optional, so older callers need not name it. */
  bomb?: boolean;
}

export const NO_WORLD_INPUT: Readonly<WorldInput> = Object.freeze({ ...NO_INPUT, mine: false, place: false, aim: null, fire: false, select: null });

export type WorldEvent =
  | { type: 'jump' }
  | { type: 'land'; speed: number }
  | { type: 'bonk'; tx: number; ty: number }
  | { type: 'bump'; tx: number; ty: number }
  | { type: 'coin'; tx: number; ty: number; fromBlock: boolean }
  | { type: 'prize'; tx: number; ty: number; kind: PrizeDef['kind']; amount: number }
  | { type: 'mined'; tx: number; ty: number; id: number }
  | { type: 'placed'; tx: number; ty: number }
  | { type: 'checkpoint'; index: number }
  | { type: 'pipe-in' }
  | { type: 'area'; index: number }
  | { type: 'flag'; bonus: number; timeBonus: number }
  | { type: 'enter' }
  | { type: 'kick'; x: number; y: number }
  | { type: 'burn' }
  | { type: 'hurry' }
  | { type: 'time-up' }
  | { type: 'craft'; recipe: number }
  | { type: 'tnt-lit'; tx: number; ty: number }
  | { type: 'tnt-explode'; x: number; y: number }
  | { type: 'nightfall' }
  | { type: 'weather'; kind: WeatherKind }
  | { type: 'lightning' }
  | { type: 'daybreak' }
  | { type: 'life' }
  | { type: 'die' }
  | { type: 'respawn' }
  | { type: 'complete' }
  | { type: 'gameover' }
  | { type: 'restart' }
  | { type: 'hurt' }
  | { type: 'stomp'; x: number; y: number; chain: number }
  | { type: 'enemy-die'; x: number; y: number; kind: EnemyKind; by: NonNullable<Enemy['deathBy']> }
  | { type: 'explode'; x: number; y: number; broken: number }
  | { type: 'arrow-stick'; x: number; y: number }
  | { type: 'shot'; big: boolean }
  | { type: 'shot-hit'; x: number; y: number; big: boolean }
  | { type: 'grow' }
  | { type: 'shrink' }
  | { type: 'summon'; x: number; y: number }
  | { type: 'item'; kind: PickupKind; tx: number; ty: number }
  | { type: 'pickup'; kind: PickupKind; x: number; y: number }
  | { type: 'invisible-end' }
  | { type: 'advance' }
  | { type: 'bomb-explode'; x: number; y: number }
  | { type: 'bomb-throw' }
  | { type: 'slash'; x: number; y: number; dir: 1 | -1 }
  | { type: 'unearth'; kind: PickupKind; x: number; y: number }
  | { type: 'treasure'; found: number; total: number }
  | { type: 'treasure-all'; coins: number }
  | { type: 'boss-hit'; x: number; y: number; hp: number }
  | { type: 'gate-open'; tx: number; ty: number; w: number; h: number }
  | EnemyEvent;

export interface Pickup {
  kind: PickupKind;
  /** Top-left of its 16 px cell. */
  x: number;
  y: number;
  taken: boolean;
  /** Frames since it appeared, for its rise out of a block. */
  age: number;
  /** Dropped by a mob: it falls until it lands on something. */
  falls?: boolean;
  /** Still inside a block: unseen and out of reach until the block goes. */
  buried?: boolean;
}

/** TNT that has been lit. */
export interface Primed {
  tx: number;
  ty: number;
  /** Frames until it blows. */
  t: number;
}

export interface Shot {
  x: number;
  y: number;
  vx: number;
  life: number;
  alive: boolean;
  /** Fired by the better gun. */
  big: boolean;
}

/** A shock wave running along the floor from where the boss landed. */
export interface Wave {
  x: number;
  /** The floor it runs along. */
  y: number;
  vx: number;
  life: number;
  alive: boolean;
}

export interface Cursor extends Cell {
  kind: 'mine' | 'place' | 'blocked';
}

export interface Bump extends Cell {
  t: number;
}

interface Snapshot {
  cells: Uint8Array;
  prizes: Map<number, PrizeDef>;
  coins: number;
  score: number;
  inv: number[];
  tnt: number;
  powder: number;
  quiver: number;
  sword: number;
  grenades: number;
  treasure: number;
  x: number;
  y: number;
  area: number;
  checkpoint: number;
  enemies: Enemy[];
  pickups: Pickup[];
  ammo: number;
}

interface PipeTransit {
  phase: 'in' | 'out';
  dir: 'down' | 'right';
  t: number;
  to: PipeDef;
}

export interface World {
  level: Level;
  grid: Grid;
  player: Player;
  platforms: Platform[];
  mode: Mode;
  /** Frames spent in the current mode. */
  modeTimer: number;
  /** Index into `level.areas` of the area the player is in. */
  area: number;
  /** Frames of play so far; platforms move by this. */
  tick: number;
  coins: number;
  score: number;
  lives: number;
  /** How many of each building material are held, in hotbar order. */
  inv: number[];
  /** The hotbar slot in use: 0-3 a material, 4 TNT. */
  slot: number;
  tnt: number;
  /** Crafting materials dropped by mobs: powder, and arrows (the quiver). */
  powder: number;
  quiver: number;
  /** Frames left on the level's clock. */
  timeLeft: number;
  primed: Primed[];
  /**
   * Extra lives already earned in this run of the level. These are not
   * rewound when a life is lost, or a life near a checkpoint could be
   * taken again after every retry: how many coin hundreds have paid out,
   * and where each life pickup was taken.
   */
  lifeMarks: number;
  livesTaken: string[];
  /** Whether it was night at the last step, to announce the change. */
  wasNight: boolean;
  /** The weather last announced, so a change is reported once. */
  wasWeather: WeatherKind;
  /** Index of the lit checkpoint, or -1. */
  checkpoint: number;
  prizes: Map<number, PrizeDef>;
  bumps: Bump[];
  mining: (Cell & { progress: number; total: number }) | null;
  placeCooldown: number;
  cursor: Cursor | null;
  /** How far up the pole the banner is, 0 to 1. */
  flagRaise: number;
  /** Where the banner is heading, 0 to 1. */
  flagGoal: number;
  /** True once the hero has gone in at the lodge door after the flag. */
  entered: boolean;
  /** Frames spent at the lodge door. */
  flagWait: number;
  /** Hits the player can take before losing a life. */
  hearts: number;
  /** Frames of safety left after being hurt. */
  mercy: number;
  /** Frames the controls stay locked after a knock-back. */
  stun: number;
  /** Frames of invisibility left. */
  invisible: number;
  /** Shots left in the better gun. */
  ammo: number;
  /** Swings left in the sword, bombs held to throw, and frames until the next throw. */
  sword: number;
  grenades: number;
  bombCooldown: number;
  /** Whether the bomb button was down at the last step, so a throw needs a fresh press. */
  bombHeld: boolean;
  /** Treasures found in this level. */
  treasure: number;
  /** Checkpoints that have paid their score, so none pays twice. Not rewound. */
  checkpointsPaid: number[];
  /** Shots ready in the flame gun, and the count toward the next. */
  heat: number;
  heatTimer: number;
  fireCooldown: number;
  /** The player is grown: a hit shrinks them instead of costing a heart. */
  big: boolean;
  /** A grow power-up was taken where there was no headroom; it applies once there is. */
  growPending: boolean;
  waves: Wave[];
  /** Stomps in a row without touching the ground. */
  stompChain: number;
  enemies: Enemy[];
  arrows: Arrow[];
  bombs: Bomb[];
  shots: Shot[];
  pickups: Pickup[];
  /** Set once the player has asked to move on from the level-clear screen. */
  advanced: boolean;
  /** Things that happened in the latest step. */
  events: WorldEvent[];
  transit: PipeTransit | null;
  snapshot: Snapshot;
  initial: Snapshot;
}

// ------------------------------------------------------------ set-up

function clonePrizes(src: Map<number, PrizeDef>): Map<number, PrizeDef> {
  const out = new Map<number, PrizeDef>();
  for (const [k, v] of src) out.set(k, { kind: v.kind, count: v.count });
  return out;
}

function areaIndexAt(level: Level, px: number, py: number, fallback: number): number {
  const tx = Math.floor(px / TILE);
  const ty = Math.floor(py / TILE);
  for (let i = 0; i < level.areas.length; i++) {
    const a = level.areas[i]!;
    if (tx >= a.tx && tx < a.tx + a.tw && ty >= a.ty && ty < a.ty + a.th) return i;
  }
  return fallback;
}

/** What carries over from the previous level. */
export interface Carry {
  lives?: number;
  coins?: number;
  score?: number;
}

export function createWorld(factory: LevelFactory, carry: Carry = {}): World {
  const level = factory();
  if (level.areas.length === 0) throw new Error(`Level "${level.name}" has no areas`);
  const player = createPlayer(level.spawnX, level.spawnY);
  const area = areaIndexAt(level, player.x + player.w / 2, player.y + player.h / 2, 0);
  const enemies = level.enemies.map(createEnemy);
  const pickups: Pickup[] = level.pickups.map((d) => ({ kind: d.kind, x: d.tx * TILE, y: d.ty * TILE, taken: false, age: 99, ...(d.buried ? { buried: true } : {}) }));
  const initial: Snapshot = {
    cells: level.grid.snapshot(),
    prizes: clonePrizes(level.prizes),
    coins: Math.max(0, Math.floor(carry.coins ?? 0)),
    score: Math.max(0, Math.floor(carry.score ?? 0)),
    inv: [0, 0, 0, 0],
    tnt: 0,
    powder: 0,
    quiver: 0,
    sword: 0,
    grenades: 0,
    treasure: 0,
    x: level.spawnX,
    y: level.spawnY,
    area,
    checkpoint: -1,
    enemies: structuredClone(enemies),
    pickups: structuredClone(pickups),
    ammo: 0,
  };
  return {
    level,
    grid: level.grid,
    player,
    platforms: level.platforms.map((d) => createPlatform(d, 0)),
    mode: 'play',
    modeTimer: 0,
    area,
    tick: 0,
    coins: initial.coins,
    score: initial.score,
    lives: Math.min(MAX_LIVES, Math.max(1, Math.floor(carry.lives ?? START_LIVES))),
    inv: [0, 0, 0, 0],
    slot: CRATE_SLOT,
    tnt: 0,
    powder: 0,
    quiver: 0,
    timeLeft: Math.max(1, Math.floor(level.timeLimit * STEP_HZ)),
    primed: [],
    lifeMarks: Math.floor(initial.coins / COINS_PER_LIFE),
    livesTaken: [],
    wasNight: false,
    wasWeather: 'clear',
    checkpoint: -1,
    prizes: clonePrizes(level.prizes),
    bumps: [],
    mining: null,
    placeCooldown: 0,
    cursor: null,
    flagRaise: 0,
    flagGoal: 0,
    entered: false,
    flagWait: 0,
    hearts: START_HEARTS,
    mercy: 0,
    stun: 0,
    invisible: 0,
    ammo: 0,
    sword: 0,
    grenades: 0,
    bombCooldown: 0,
    bombHeld: false,
    treasure: 0,
    checkpointsPaid: [],
    heat: HEAT_MAX,
    heatTimer: 0,
    fireCooldown: 0,
    big: false,
    growPending: false,
    waves: [],
    stompChain: 0,
    enemies,
    arrows: [],
    bombs: [],
    shots: [],
    pickups,
    advanced: false,
    events: [],
    transit: null,
    snapshot: initial,
    initial,
  };
}

/** The current area as a pixel rectangle, for the camera. */
export function areaBounds(w: World): Bounds {
  const a = w.level.areas[w.area]!;
  return { x: a.tx * TILE, y: a.ty * TILE, w: a.tw * TILE, h: a.th * TILE };
}

/** Building blocks held, of every material. */
export function blockCount(w: World): number {
  return w.inv[0]! + w.inv[1]! + w.inv[2]! + w.inv[3]!;
}

/** Set the number of crates held, and clear the other materials. */
export function giveCrates(w: World, n: number): void {
  w.inv = [0, 0, 0, Math.max(0, Math.min(MAX_BLOCKS, Math.floor(n)))];
}

function addScore(w: World, n: number): void {
  w.score += n;
}

/** Add `n` of a material, up to the limit on blocks held in all. Returns how many fitted. */
function addMaterial(w: World, slot: number, n: number): number {
  const room = Math.max(0, MAX_BLOCKS - blockCount(w));
  const add = Math.min(n, room);
  w.inv[slot] = w.inv[slot]! + add;
  return add;
}

/**
 * The slot the next block will come from: the chosen one if it has any,
 * otherwise the first material that does. TNT is never switched to by
 * itself. Returns -1 if there is nothing to place.
 */
export function placeSlot(w: World): number {
  if (w.slot === TNT_SLOT && w.tnt > 0) return TNT_SLOT;
  for (const slot of [w.slot, CRATE_SLOT, 0, 1, 2]) {
    if (slot !== TNT_SLOT && (w.inv[slot] ?? 0) > 0) return slot;
  }
  return -1;
}

/**
 * How dark it is, from 0 (day) to 1 (full night). Always 0 in levels
 * without a day and night cycle.
 */
export function nightness(w: World): number {
  if (!w.level.dayNight) return 0;
  const t = w.tick % (DAY_FRAMES + DUSK_FRAMES + NIGHT_FRAMES + DAWN_FRAMES);
  if (t < DAY_FRAMES) return 0;
  if (t < DAY_FRAMES + DUSK_FRAMES) return (t - DAY_FRAMES) / DUSK_FRAMES;
  if (t < DAY_FRAMES + DUSK_FRAMES + NIGHT_FRAMES) return 1;
  return 1 - (t - DAY_FRAMES - DUSK_FRAMES - NIGHT_FRAMES) / DAWN_FRAMES;
}

/**
 * The weather where the player is. Under a roof (a cave, the keep) it is
 * always clear, whatever the sky is doing outside.
 */
export function weatherNow(w: World): WeatherState {
  if (!isOutdoors(w)) return { kind: 'clear', strength: 0 };
  return weatherAt(w.level.weather, w.tick);
}

/** True where the player is under the open sky, not in a cave or the keep. */
export function isOutdoors(w: World): boolean {
  const theme = w.level.areas[w.area]?.theme;
  return theme === 'sky' || theme === 'night';
}

function setMode(w: World, mode: Mode): void {
  w.mode = mode;
  w.modeTimer = 0;
  // A bomb in the air is dropped when play stops (a tube, the flag, a lost
  // life), so it never hangs there or bursts where the player no longer is.
  if (mode !== 'play' && w.bombs.some((b) => b.thrown)) w.bombs = w.bombs.filter((b) => !b.thrown);
}

function loadSnapshot(w: World, s: Snapshot): void {
  w.grid.restore(s.cells);
  w.prizes = clonePrizes(s.prizes);
  w.coins = s.coins;
  w.score = s.score;
  w.inv = s.inv.slice();
  w.tnt = s.tnt;
  w.powder = s.powder;
  w.quiver = s.quiver;
  w.primed = [];
  // The clock starts again with each attempt.
  w.timeLeft = Math.max(1, Math.floor(w.level.timeLimit * STEP_HZ));
  w.area = s.area;
  w.checkpoint = s.checkpoint;
  w.player = createPlayer(s.x, s.y);
  w.bumps = [];
  w.mining = null;
  w.placeCooldown = 0;
  w.cursor = null;
  w.transit = null;
  w.flagRaise = 0;
  w.flagGoal = 0;
  w.entered = false;
  w.flagWait = 0;
  w.hearts = START_HEARTS;
  w.mercy = 0;
  w.stun = 0;
  w.invisible = 0;
  w.ammo = s.ammo;
  w.sword = s.sword;
  w.grenades = s.grenades;
  w.bombCooldown = 0;
  w.bombHeld = false;
  w.treasure = s.treasure;
  w.heat = HEAT_MAX;
  w.heatTimer = 0;
  w.big = false;
  w.growPending = false;
  w.waves = [];
  w.fireCooldown = 0;
  w.stompChain = 0;
  w.enemies = structuredClone(s.enemies);
  // Life pickups already taken in this run stay taken.
  w.pickups = structuredClone(s.pickups).filter((k) => k.kind !== 'life' || !w.livesTaken.includes(`${k.x},${k.y}`));
  w.arrows = [];
  w.bombs = [];
  w.shots = [];
  w.advanced = false;
  setMode(w, 'play');
}

/**
 * Give up the current attempt: the same as falling in a pit. It costs a
 * life and returns to the last checkpoint, so it is always a way out of a
 * stuck spot but never a way to dodge a loss.
 */
export function giveUp(w: World): void {
  if (w.mode !== 'play') return;
  killPlayer(w);
}

/** Start the level over with full lives. */
export function restartLevel(w: World): void {
  loadSnapshot(w, w.initial);
  w.snapshot = w.initial;
  w.lives = START_LIVES;
  w.tick = 0;
  // The clock starts again, and so does the sky: as on a first start.
  w.wasWeather = 'clear';
  // A fresh start: every life in the level can be earned again.
  w.lifeMarks = Math.floor(w.initial.coins / COINS_PER_LIFE);
  w.livesTaken = [];
  w.checkpointsPaid = [];
  w.pickups = structuredClone(w.initial.pickups);
  for (const pl of w.platforms) stepPlatform(pl, 0);
  for (const pl of w.platforms) {
    pl.dx = 0;
    pl.dy = 0;
  }
  w.events.push({ type: 'restart' });
}

// ------------------------------------------------------ coins, prizes

function addCoins(w: World, n: number): void {
  w.coins += n;
  addScore(w, n * SCORE.coin);
  // Each hundred pays a life once, even if the coins are lost and collected again.
  const marks = Math.floor(w.coins / COINS_PER_LIFE);
  while (w.lifeMarks < marks) {
    w.lifeMarks++;
    if (w.lives < MAX_LIVES) {
      w.lives++;
      w.events.push({ type: 'life' });
    }
  }
}

function collectCoinsUnderPlayer(w: World): void {
  const p = w.player;
  const tx0 = Math.floor(p.x / TILE);
  const tx1 = Math.ceil((p.x + p.w) / TILE) - 1;
  const ty0 = Math.floor(p.y / TILE);
  const ty1 = Math.ceil((p.y + p.h) / TILE) - 1;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      if (w.grid.get(tx, ty) !== Tile.COIN) continue;
      w.grid.set(tx, ty, Tile.EMPTY);
      addCoins(w, 1);
      w.events.push({ type: 'coin', tx, ty, fromBlock: false });
    }
  }
}

function bumpBlock(w: World, tx: number, ty: number): void {
  const id = w.grid.get(tx, ty);
  if (id !== Tile.PRIZE && id !== Tile.BRICK) return;
  if (w.bumps.some((b) => b.tx === tx && b.ty === ty)) return;
  w.bumps.push({ tx, ty, t: 0 });
  w.events.push({ type: 'bump', tx, ty });

  // A coin resting on the block is knocked loose and collected.
  if (w.grid.get(tx, ty - 1) === Tile.COIN) {
    w.grid.set(tx, ty - 1, Tile.EMPTY);
    addCoins(w, 1);
    w.events.push({ type: 'coin', tx, ty: ty - 1, fromBlock: true });
  }

  // Anything standing on the block is knocked off its feet.
  for (const e of w.enemies) {
    if (!e.alive || e.state === 'dead') continue;
    if (Math.abs(e.y + e.h - ty * TILE) > 1.5) continue;
    if (e.x >= (tx + 1) * TILE || e.x + e.w <= tx * TILE) continue;
    damageEnemy(w, e, 'hit', true);
  }

  // A grown player smashes bricks with their head.
  if (id === Tile.BRICK && w.big) {
    w.grid.set(tx, ty, Tile.EMPTY);
    w.bumps = w.bumps.filter((b) => b.tx !== tx || b.ty !== ty);
    w.events.push({ type: 'mined', tx, ty, id });
    addScore(w, SCORE.brick);
    return;
  }

  if (id !== Tile.PRIZE) return;
  addScore(w, SCORE.prize);
  const key = w.grid.index(tx, ty);
  const prize = w.prizes.get(key);
  if (!prize || prize.count <= 0) {
    w.grid.set(tx, ty, Tile.USED);
    w.prizes.delete(key);
    return;
  }
  if (prize.kind === 'coin') {
    prize.count--;
    addCoins(w, 1);
    w.events.push({ type: 'coin', tx, ty: ty - 1, fromBlock: true });
    w.events.push({ type: 'prize', tx, ty, kind: 'coin', amount: 1 });
  } else if (prize.kind === 'blocks') {
    const amount = prize.count;
    prize.count = 0;
    addMaterial(w, CRATE_SLOT, amount);
    w.events.push({ type: 'prize', tx, ty, kind: 'blocks', amount });
  } else {
    // A power-up rises out of the top of the block.
    prize.count = 0;
    w.pickups.push({ kind: prize.kind, x: tx * TILE, y: (ty - 1) * TILE, taken: false, age: 0 });
    w.events.push({ type: 'item', kind: prize.kind, tx, ty: ty - 1 });
  }
  if (prize.count <= 0) {
    w.grid.set(tx, ty, Tile.USED);
    w.prizes.delete(key);
  }
}

// ---------------------------------------------------- mining, placing

function inReach(p: Player, tx: number, ty: number): boolean {
  const dx = tx * TILE + TILE / 2 - (p.x + p.w / 2);
  const dy = ty * TILE + TILE / 2 - (p.y + p.h / 2);
  return dx * dx + dy * dy <= REACH * REACH;
}

function inArea(w: World, tx: number, ty: number): boolean {
  const a = w.level.areas[w.area]!;
  return tx >= a.tx && tx < a.tx + a.tw && ty >= a.ty && ty < a.ty + a.th;
}

export function canMine(w: World, tx: number, ty: number): boolean {
  return inArea(w, tx, ty) && mineFrames(w.grid.get(tx, ty)) > 0 && inReach(w.player, tx, ty);
}

function boxOverlapsCell(x: number, y: number, bw: number, bh: number, tx: number, ty: number): boolean {
  return x < (tx + 1) * TILE && x + bw > tx * TILE && y < (ty + 1) * TILE && y + bh > ty * TILE;
}

function hasSupport(grid: Grid, tx: number, ty: number): boolean {
  for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]] as const) {
    const nx = tx + dx;
    const ny = ty + dy;
    if (!grid.inBounds(nx, ny)) continue;
    if (grid.isSolid(nx, ny) || grid.isOneWay(nx, ny)) return true;
  }
  return false;
}

export function canPlace(w: World, tx: number, ty: number): boolean {
  if (placeSlot(w) < 0) return false;
  if (!w.grid.inBounds(tx, ty) || !inArea(w, tx, ty)) return false;
  if (w.grid.get(tx, ty) !== Tile.EMPTY) return false;
  const p = w.player;
  if (!inReach(p, tx, ty)) return false;
  if (boxOverlapsCell(p.x, p.y, p.w, p.h, tx, ty)) return false;
  for (const e of w.enemies) {
    if (e.alive && boxOverlapsCell(e.x, e.y, e.w, e.h, tx, ty)) return false;
  }
  for (const pl of w.platforms) {
    // Leave the whole path of a moving platform clear.
    const x0 = Math.min(pl.ax, pl.bx);
    const y0 = Math.min(pl.ay, pl.by);
    const x1 = Math.max(pl.ax, pl.bx) + pl.w;
    const y1 = Math.max(pl.ay, pl.by) + pl.h;
    if (boxOverlapsCell(x0, y0, x1 - x0, y1 - y0, tx, ty)) return false;
  }
  // The flag pole and the space the player comes out of a tube into stay clear.
  const f = w.level.flag;
  if (f && tx === f.tx && ty < f.ty && ty >= f.ty - f.height) return false;
  for (const pipe of w.level.pipes) {
    if (ty === pipe.ty - 1 && (tx === pipe.tx || tx === pipe.tx + 1)) return false;
  }
  return hasSupport(w.grid, tx, ty);
}

/** The first column wholly in front of the player's hitbox. */
function frontColumn(p: Player): number {
  return p.facing > 0 ? Math.ceil((p.x + p.w) / TILE) : Math.floor(p.x / TILE) - 1;
}

function centreColumn(p: Player): number {
  return Math.floor((p.x + p.w / 2) / TILE);
}

function pickMineTarget(w: World, input: WorldInput): Cell | null {
  if (input.aim) return canMine(w, input.aim.tx, input.aim.ty) ? input.aim : null;
  const p = w.player;
  if (input.up) {
    // Overhead: the first block above the head, as far up as can be reached.
    // So a shaft can be dug straight up to something buried in the roof.
    const tx = centreColumn(p);
    for (let ty = Math.floor(p.y / TILE) - 1; inReach(p, tx, ty); ty--) {
      if (!w.grid.isSolid(tx, ty)) continue;
      return canMine(w, tx, ty) ? { tx, ty } : null;
    }
    return null;
  }
  if (input.down) {
    const c = { tx: centreColumn(p), ty: Math.floor((p.y + p.h + 1) / TILE) };
    return canMine(w, c.tx, c.ty) ? c : null;
  }
  // Straight ahead: the first solid tile within two columns, lowest first,
  // at any height of the body (a grown player is two tiles tall).
  const low = Math.floor((p.y + p.h - 1) / TILE);
  const high = Math.floor(p.y / TILE);
  const fx = frontColumn(p);
  for (let i = 0; i < 2; i++) {
    const tx = fx + i * p.facing;
    for (let ty = low; ty >= high; ty--) {
      if (!w.grid.isSolid(tx, ty)) continue;
      return canMine(w, tx, ty) ? { tx, ty } : null;
    }
  }
  return null;
}

function pickPlaceTarget(w: World, input: WorldInput): Cell | null {
  if (input.aim) return canPlace(w, input.aim.tx, input.aim.ty) ? input.aim : null;
  const p = w.player;
  const fx = frontColumn(p);
  if (input.down) {
    if (!p.onGround) {
      // In the air: straight below the feet, to build a pillar under a jump.
      const c = { tx: centreColumn(p), ty: Math.ceil((p.y + p.h) / TILE) };
      return canPlace(w, c.tx, c.ty) ? c : null;
    }
    // On the ground: extend the floor ahead, to build a bridge.
    const row = Math.round((p.y + p.h) / TILE);
    for (let i = 0; i < 2; i++) {
      const tx = fx + i * p.facing;
      if (canPlace(w, tx, row)) return { tx, ty: row };
    }
    return null;
  }
  // Level with the feet, or one tile above the head with Up held.
  const row = input.up ? Math.floor(p.y / TILE) - 1 : Math.floor((p.y + p.h - 1) / TILE);
  return canPlace(w, fx, row) ? { tx: fx, ty: row } : null;
}

function stepMiningAndPlacing(w: World, input: WorldInput): void {
  if (w.placeCooldown > 0) w.placeCooldown--;
  if (input.select !== null && Number.isInteger(input.select) && input.select >= 0 && input.select <= TNT_SLOT) w.slot = input.select;

  const mineTarget = input.mine ? pickMineTarget(w, input) : null;
  if (!mineTarget) {
    w.mining = null;
  } else {
    if (!w.mining || w.mining.tx !== mineTarget.tx || w.mining.ty !== mineTarget.ty) {
      w.mining = { ...mineTarget, progress: 0, total: mineFrames(w.grid.get(mineTarget.tx, mineTarget.ty)) };
    }
    w.mining.progress++;
    if (w.mining.progress >= w.mining.total) {
      const { tx, ty } = w.mining;
      const id = w.grid.get(tx, ty);
      w.grid.set(tx, ty, Tile.EMPTY);
      // You keep what you mine: soil stays soil, stone stays stone.
      if (id === Tile.TNT) w.tnt = Math.min(MAX_ITEM, w.tnt + 1);
      // Ore crumbles: what was buried in it is the reward.
      else if (id !== Tile.ORE) addMaterial(w, Math.max(0, (MATERIALS as readonly number[]).indexOf(id)), 1);
      w.primed = w.primed.filter((q) => q.tx !== tx || q.ty !== ty);
      w.bumps = w.bumps.filter((b) => b.tx !== tx || b.ty !== ty);
      w.events.push({ type: 'mined', tx, ty, id });
      w.mining = null;
    }
  }

  if (input.place && !input.mine && w.placeCooldown === 0) {
    const t = pickPlaceTarget(w, input);
    const slot = placeSlot(w);
    if (t && slot >= 0) {
      if (slot === TNT_SLOT) {
        w.grid.set(t.tx, t.ty, Tile.TNT);
        w.tnt--;
      } else {
        w.grid.set(t.tx, t.ty, MATERIALS[slot]!);
        w.inv[slot] = w.inv[slot]! - 1;
      }
      w.placeCooldown = PLACE_COOLDOWN;
      w.events.push({ type: 'placed', tx: t.tx, ty: t.ty });
    }
  }
}

function updateCursor(w: World, input: WorldInput): void {
  const mine = pickMineTarget(w, input);
  if (mine) {
    w.cursor = { ...mine, kind: 'mine' };
    return;
  }
  // With the keys, the build preview shows only while building is meant
  // (the build key, or Up or Down to aim), so it is not always in the way.
  const wantsPreview = input.aim !== null || input.place || input.up || input.down;
  const place = wantsPreview ? pickPlaceTarget(w, input) : null;
  if (place) {
    w.cursor = { ...place, kind: 'place' };
    return;
  }
  w.cursor = input.aim ? { ...input.aim, kind: 'blocked' } : null;
}

// -------------------------------------------------------------- tubes

function tryEnterPipe(w: World, input: WorldInput): boolean {
  const p = w.player;
  if (!p.onGround) return false;
  const feet = p.y + p.h;
  for (const pipe of w.level.pipes) {
    if (!pipe.enter || !pipe.to) continue;
    const to = w.level.pipes.find((q) => q.id === pipe.to);
    if (!to) continue;
    if (pipe.enter === 'down') {
      if (!input.down) continue;
      if (Math.abs(feet - pipe.ty * TILE) > 0.5) continue;
      const cx = p.x + p.w / 2;
      if (cx < pipe.tx * TILE + 5 || cx > (pipe.tx + 2) * TILE - 5) continue;
      p.x = (pipe.tx + 1) * TILE - p.w / 2;
    } else {
      if (!input.right) continue;
      if (Math.abs(p.x + p.w - pipe.tx * TILE) > 0.6) continue;
      if (Math.abs(feet - (pipe.ty + 2) * TILE) > 0.5) continue;
      p.facing = 1;
    }
    p.vx = 0;
    p.vy = 0;
    p.ride = -1;
    w.transit = { phase: 'in', dir: pipe.enter, t: 0, to };
    w.mining = null;
    w.cursor = null;
    setMode(w, 'pipe');
    w.events.push({ type: 'pipe-in' });
    return true;
  }
  return false;
}

function stepPipe(w: World): void {
  const tr = w.transit;
  const p = w.player;
  if (!tr) {
    setMode(w, 'play');
    return;
  }
  tr.t++;
  if (tr.phase === 'in') {
    const distance = tr.dir === 'down' ? p.h + 2 : p.w + 2;
    if (tr.dir === 'down') p.y += PIPE_SPEED;
    else p.x += PIPE_SPEED;
    if (tr.t * PIPE_SPEED < distance) return;

    // Arrive inside the far tube, hidden, and clear anything the player
    // stacked on its mouth so they cannot come out inside a block.
    const d = tr.to;
    for (const tx of [d.tx, d.tx + 1]) {
      for (let k = 1; k <= Math.ceil(p.h / TILE); k++) {
        const id = w.grid.get(tx, d.ty - k);
        if (mineFrames(id) > 0) {
          w.grid.set(tx, d.ty - k, Tile.EMPTY);
          w.events.push({ type: 'mined', tx, ty: d.ty - k, id });
        }
      }
    }
    p.x = (d.tx + 1) * TILE - p.w / 2;
    p.y = d.ty * TILE + 1;
    p.facing = 1;
    w.area = areaIndexAt(w.level, p.x + p.w / 2, d.ty * TILE - TILE / 2, w.area);
    w.events.push({ type: 'area', index: w.area });
    tr.phase = 'out';
    tr.t = 0;
    return;
  }

  const restY = tr.to.ty * TILE - p.h;
  p.y = Math.max(restY, p.y - PIPE_SPEED);
  if (p.y <= restY) {
    p.y = restY;
    p.vx = 0;
    p.vy = 0;
    p.onGround = true;
    w.transit = null;
    setMode(w, 'play');
  }
}

// ------------------------------------------------- checkpoints, flag

/** Which area a checkpoint stands in. */
function checkpointArea(w: World, i: number): number {
  const c = w.level.checkpoints[i];
  return c ? areaIndexAt(w.level, c.tx * TILE + TILE / 2, (c.ty - 1) * TILE + TILE / 2, -1) : -1;
}

function checkCheckpoints(w: World): void {
  const p = w.player;
  for (let i = 0; i < w.level.checkpoints.length; i++) {
    // Checkpoints only count going forward: an earlier one never replaces a
    // later one in the same area, and none pays twice. One in a different
    // area from the last (down a tunnel, or back up from one) always counts,
    // so a life lost down there is never answered with a start up here.
    if (i === w.checkpoint) continue;
    const c = w.level.checkpoints[i]!;
    if (i < w.checkpoint && checkpointArea(w, i) === checkpointArea(w, w.checkpoint)) continue;
    const x0 = c.tx * TILE;
    const y0 = (c.ty - 3) * TILE;
    if (p.x >= x0 + TILE || p.x + p.w <= x0 || p.y >= c.ty * TILE || p.y + p.h <= y0) continue;
    const at = standAt(c.tx, c.ty);
    w.checkpoint = i;
    w.snapshot = {
      cells: w.grid.snapshot(),
      prizes: clonePrizes(w.prizes),
      coins: w.coins,
      score: w.score,
      inv: w.inv.slice(),
      tnt: w.tnt,
      powder: w.powder,
      quiver: w.quiver,
      sword: w.sword,
      grenades: w.grenades,
      treasure: w.treasure,
      x: at.x,
      y: at.y,
      area: w.area,
      checkpoint: i,
      enemies: structuredClone(w.enemies),
      pickups: structuredClone(w.pickups),
      ammo: w.ammo,
    };
    // Whatever stands in the respawn spot is removed from the saved copy,
    // so a retry never starts inside a block.
    w.snapshot.cells[w.grid.index(c.tx, c.ty - 1)] = Tile.EMPTY;
    if (!w.checkpointsPaid.includes(i)) {
      w.checkpointsPaid.push(i);
      addScore(w, SCORE.checkpoint);
    }
    w.snapshot.score = w.score;
    w.events.push({ type: 'checkpoint', index: i });
    return;
  }
}

function checkFlag(w: World): boolean {
  const f = w.level.flag;
  if (!f) return false;
  const p = w.player;
  const poleX = f.tx * TILE + TILE / 2;
  const base = f.ty * TILE;
  if (p.x >= poleX + 2 || p.x + p.w <= poleX - 2) return false;
  if (p.y + p.h > base + 1) return false;

  const poleTop = base - f.height * TILE;
  const grabY = Math.min(Math.max(p.y, poleTop), base - p.h);
  const frac = (base - p.h - grabY) / (f.height * TILE - p.h);
  const bonus = Math.round(frac * FLAG_MAX_BONUS);
  p.x = poleX - p.w;
  p.y = grabY;
  p.vx = 0;
  p.vy = 0;
  p.facing = 1;
  p.ride = -1;
  p.onGround = false;
  p.skidding = false;
  // A jump pressed just before the grab must not fire during the walk to
  // the lodge: it would lift the hero and start the slide again.
  p.buffer = 0;
  p.coyote = 0;
  p.jumping = false;
  w.flagGoal = Math.max(0.15, frac);
  w.mining = null;
  w.cursor = null;
  if (bonus > 0) addCoins(w, bonus);
  // Paid on the time played in all attempts at this level, so losing a life
  // to restart the clock earns nothing.
  const unused = Math.max(0, Math.min(w.timeLeft, w.level.timeLimit * STEP_HZ - w.tick));
  const timeBonus = Math.floor(unused / STEP_HZ) * SCORE.timeBonusPerSecond;
  addScore(w, bonus * SCORE.flagPerBonus + timeBonus);
  setMode(w, 'flag');
  w.events.push({ type: 'flag', bonus, timeBonus });
  return true;
}

function stepFlag(w: World): void {
  const f = w.level.flag!;
  const p = w.player;
  const restY = f.ty * TILE - p.h;
  w.flagRaise = Math.min(w.flagGoal, w.flagRaise + 0.03);
  if (p.y < restY) {
    p.y = Math.min(restY, p.y + FLAG_SLIDE_SPEED);
    w.modeTimer = 0;
    return;
  }
  w.modeTimer++;
  if (w.modeTimer <= FLAG_PAUSE) return;
  // Walk to the lodge door and go in. If something the player built is in
  // the way, the walk gives up after a while and the level still ends.
  if (w.flagWait === 0) {
    const centre = p.x + p.w / 2;
    const door = lodgeDoorX(f.tx);
    if (centre < door && w.modeTimer <= FLAG_PAUSE + FLAG_WALK_MAX) {
      stepPlayer(p, { ...NO_INPUT, right: true }, w.grid, { platforms: [], killY: null });
      return;
    }
    if (centre >= door) {
      w.entered = true;
      w.events.push({ type: 'enter' });
    }
    p.vx = 0;
  }
  w.flagWait++;
  if (w.flagWait < FLAG_ENTER_PAUSE) return;
  w.flagRaise = w.flagGoal;
  p.vx = 0;
  setMode(w, 'complete');
  w.events.push({ type: 'complete' });
}

// ------------------------------------------------------------- combat

function killPlayer(w: World): void {
  w.player.dead = true;
  w.mining = null;
  w.cursor = null;
  setMode(w, 'dying');
  w.events.push({ type: 'die' });
}

/**
 * Hurt the player, knocking them away from `fromX`. Does nothing during
 * the safety window after a hit or while invisible. Returns true if it landed.
 */
function hurtPlayer(w: World, fromX: number, strong = false): boolean {
  if (w.mode !== 'play' || w.mercy > 0 || w.invisible > 0) return false;
  const p = w.player;
  if (w.big) {
    // Being big absorbs the hit: the player shrinks and keeps their hearts.
    w.big = false;
    w.growPending = false;
    resizePlayer(p, w.grid, false);
    w.events.push({ type: 'shrink' });
  } else {
    w.hearts--;
    w.events.push({ type: 'hurt' });
    if (w.hearts <= 0) {
      w.hearts = 0;
      killPlayer(w);
      return true;
    }
  }
  w.mercy = MERCY_FRAMES;
  w.stun = STUN_FRAMES;
  const away = p.x + p.w / 2 >= fromX ? 1 : -1;
  // A short hop back: enough to break contact, not enough to be thrown
  // into the next pit.
  p.vx = away * (strong ? KNOCKBACK_STRONG : KNOCKBACK);
  p.vy = strong ? -3 : -2.6;
  p.onGround = false;
  p.jumping = false;
  p.ride = -1;
  return true;
}

/** Damage a mob. Exploders do not die: their fuse is lit instead. */
function damageEnemy(w: World, e: Enemy, by: 'stomp' | 'hit' | 'blast' | 'sword', lethal = false, amount = 1): void {
  if (!e.alive || e.state === 'dead') return;
  // A sword cuts an exploder down before it can go off. Anything else lights it.
  if (e.kind === 'exploder' && by !== 'sword') {
    lightShortFuse(e, by === 'blast' ? CHAIN_FUSE : SHORT_FUSE);
    return;
  }
  if (e.kind === 'boss') {
    // The boss loses one point at a time and is safe for a moment after.
    if (e.invuln > 0) return;
    e.hp -= amount;
    e.invuln = BOSS_INVULN;
    e.provoked = true;
    w.events.push({ type: 'boss-hit', x: e.x + e.w / 2, y: e.y + e.h / 2, hp: Math.max(0, e.hp) });
    addScore(w, SCORE.bossHit);
    if (e.hp > 0) {
      // It reels only if it was doing nothing else. An attack already
      // under way carries on, so it cannot be pinned down by hitting it.
      if (e.state === 'chase' || e.state === 'patrol') {
        e.state = 'hurt';
        e.timer = 0;
        e.vx = 0;
        e.cooldown = Math.max(e.cooldown, BOSS_HURT + 20);
      }
      return;
    }
  } else {
    e.hp -= lethal || by !== 'hit' ? e.hp : amount;
    if (e.hp > 0) {
      // A stalker that survives a hit reels back before it comes on again.
      if (e.kind === 'stalker') {
        e.state = 'hurt';
        e.timer = 0;
      }
      return;
    }
  }
  const how = by === 'sword' ? 'hit' : by;
  killEnemy(e, how);
  w.events.push({ type: 'enemy-die', x: e.x + e.w / 2, y: e.y + e.h / 2, kind: e.kind, by: how });
  addScore(w, e.kind === 'boss' ? SCORE.bossKill : by === 'stomp' ? SCORE.stomp : SCORE.kill);
  // An archer leaves its arrows behind, and an exploder cut down leaves its powder.
  if (e.kind === 'archer') dropItem(w, 'arrows', e.x + e.w / 2, e.y + e.h);
  if (e.kind === 'exploder') dropItem(w, 'powder', e.x + e.w / 2, e.y + e.h);
  if (e.kind === 'boss') openGate(w);
}

/** Leave a pickup where a mob fell. It drops to the ground if it is in the air. */
function dropItem(w: World, kind: PickupKind, x: number, feetY: number): void {
  const tx = Math.floor(x / TILE);
  const ty = Math.round(feetY / TILE) - 1;
  if (!inArea(w, tx, ty)) return;
  w.pickups.push({ kind, x: tx * TILE, y: ty * TILE, taken: false, age: 99, falls: true });
}

/** Light a TNT block. A block already lit keeps the shorter fuse. */
function primeTnt(w: World, tx: number, ty: number, frames: number): void {
  if (w.grid.get(tx, ty) !== Tile.TNT) return;
  const lit = w.primed.find((q) => q.tx === tx && q.ty === ty);
  if (lit) {
    lit.t = Math.min(lit.t, frames);
    return;
  }
  w.primed.push({ tx, ty, t: frames });
  w.events.push({ type: 'tnt-lit', tx, ty });
}

/**
 * Break the mineable blocks within `radius` of a point. TNT is not broken
 * but set off. Returns how many blocks went.
 */
function breakBlocks(w: World, x: number, y: number, radius: number): number {
  let broken = 0;
  const reach = Math.ceil(radius / TILE);
  const cx = Math.floor(x / TILE);
  const cy = Math.floor(y / TILE);
  for (let ty = cy - reach; ty <= cy + reach; ty++) {
    for (let tx = cx - reach; tx <= cx + reach; tx++) {
      const id = w.grid.get(tx, ty);
      if (!inArea(w, tx, ty) || mineFrames(id) === 0) continue;
      if (Math.hypot(tx * TILE + TILE / 2 - x, ty * TILE + TILE / 2 - y) > radius) continue;
      if (id === Tile.TNT) {
        primeTnt(w, tx, ty, TNT_CHAIN_FUSE);
        continue;
      }
      w.grid.set(tx, ty, Tile.EMPTY);
      broken++;
    }
  }
  if (broken > 0) w.bumps = w.bumps.filter((b) => w.grid.get(b.tx, b.ty) !== Tile.EMPTY);
  return broken;
}

/** A TNT block goes off: the same blast as an exploder, and worse for the boss. */
function tntBlast(w: World, tx: number, ty: number): void {
  const x = tx * TILE + TILE / 2;
  const y = ty * TILE + TILE / 2;
  const p = w.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  w.grid.set(tx, ty, Tile.EMPTY);
  // With the block itself gone, cover is checked before the rest is blown away.
  const caught = Math.hypot(px - x, py - y) <= BLAST_HURT_RADIUS && lineClear(w.grid, x, y, px, py);
  breakBlocks(w, x, y, BLAST_BLOCK_RADIUS);
  for (const o of w.enemies) {
    if (!o.alive || o.state === 'dead') continue;
    if (Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y) > BLAST_HURT_RADIUS) continue;
    damageEnemy(w, o, 'blast', false, o.kind === 'boss' ? TNT_BOSS_DAMAGE : 1);
  }
  w.events.push({ type: 'tnt-explode', x, y });
  if (caught) hurtPlayer(w, x, true);
}

function stepPrimed(w: World): void {
  if (w.primed.length === 0) return;
  // A blast can light more TNT, so work from a copy.
  for (const q of w.primed.slice()) {
    if (w.grid.get(q.tx, q.ty) !== Tile.TNT) {
      q.t = -1; // it was mined or removed
      continue;
    }
    q.t--;
    if (q.t === 0) tntBlast(w, q.tx, q.ty);
  }
  w.primed = w.primed.filter((q) => q.t > 0);
}

// -------------------------------------------------------------- crafting

export interface Recipe {
  name: string;
  /** What it costs, as shown to the player. */
  needs: string;
  powder?: number;
  arrows?: number;
  soil?: number;
  crate?: number;
}

export const RECIPES: readonly Recipe[] = [
  { name: 'TNT', needs: '1 POWDER + 1 CRATE', powder: 1, crate: 1 },
  { name: 'FIRE ARROWS x4', needs: '3 ARROWS', arrows: 3 },
  { name: 'CRATE', needs: '2 SOIL', soil: 2 },
];

export function canCraft(w: World, i: number): boolean {
  const r = RECIPES[i];
  if (!r) return false;
  if (w.powder < (r.powder ?? 0) || w.quiver < (r.arrows ?? 0) || w.inv[0]! < (r.soil ?? 0) || w.inv[CRATE_SLOT]! < (r.crate ?? 0)) return false;
  // There must be room for what is made.
  if (i === 0) return w.tnt < MAX_ITEM;
  if (i === 1) return w.ammo < MAX_AMMO;
  return true;
}

/** Make something from what is held. Returns false, changing nothing, if it cannot be made. */
export function craft(w: World, i: number): boolean {
  if (w.mode !== 'play' || !canCraft(w, i)) return false;
  const r = RECIPES[i]!;
  w.powder -= r.powder ?? 0;
  w.quiver -= r.arrows ?? 0;
  w.inv[0] = w.inv[0]! - (r.soil ?? 0);
  w.inv[CRATE_SLOT] = w.inv[CRATE_SLOT]! - (r.crate ?? 0);
  if (i === 0) {
    w.tnt++;
    w.slot = TNT_SLOT; // ready to place
  } else if (i === 1) {
    w.ammo = Math.min(MAX_AMMO, w.ammo + 4);
  } else {
    addMaterial(w, CRATE_SLOT, 1);
  }
  w.events.push({ type: 'craft', recipe: i });
  return true;
}

/** Remove the boss gate, if the level has one. */
function openGate(w: World): void {
  const gate = w.level.gate;
  if (!gate) return;
  for (let ty = gate.ty; ty < gate.ty + gate.h; ty++) {
    for (let tx = gate.tx; tx < gate.tx + gate.w; tx++) {
      if (w.grid.get(tx, ty) === Tile.BLOCK) w.grid.set(tx, ty, Tile.EMPTY);
    }
  }
  w.events.push({ type: 'gate-open', ...gate });
}

function bombBlast(w: World, x: number, y: number): void {
  const p = w.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  // Cover is checked before the blocks are blown away.
  const caught = Math.hypot(px - x, py - y) <= BOMB_HURT_RADIUS && lineClear(w.grid, x, y, px, py);
  breakBlocks(w, x, y, BOMB_BLOCK_RADIUS);
  w.events.push({ type: 'bomb-explode', x, y });
  if (caught) hurtPlayer(w, x, true);
}

/** A bomb the player threw goes off: it breaks blocks and catches mobs, and the thrower only if very close. */
function thrownBlast(w: World, x: number, y: number): void {
  const p = w.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  // Cover is checked before the blocks are blown away.
  const caught = Math.hypot(px - x, py - y) <= THROWN_SELF_RADIUS && lineClear(w.grid, x, y, px, py);
  breakBlocks(w, x, y, THROWN_BLOCK_RADIUS);
  for (const o of w.enemies) {
    if (!o.alive || o.state === 'dead') continue;
    if (Math.hypot(o.x + o.w / 2 - x, o.y + o.h / 2 - y) > THROWN_HURT_RADIUS) continue;
    damageEnemy(w, o, 'blast', false, o.kind === 'boss' ? THROWN_BOSS_DAMAGE : 1);
  }
  w.events.push({ type: 'bomb-explode', x, y });
  if (caught) hurtPlayer(w, x, true);
}

function explode(w: World, e: Enemy): void {
  const cx = e.x + e.w / 2;
  const cy = e.y + e.h / 2;
  const p = w.player;
  // Cover is checked before the terrain is blown away.
  const pdist = Math.hypot(p.x + p.w / 2 - cx, p.y + p.h / 2 - cy);
  const exposed = lineClear(w.grid, cx, cy, p.x + p.w / 2, p.y + p.h / 2);

  e.alive = false;
  e.exploding = false;
  e.fuse = -1;

  const broken = breakBlocks(w, cx, cy, BLAST_BLOCK_RADIUS);
  // The blast scatters the powder it was packed with.
  dropItem(w, 'powder', cx, e.y + e.h);

  for (const o of w.enemies) {
    if (o === e || !o.alive || o.state === 'dead') continue;
    if (Math.hypot(o.x + o.w / 2 - cx, o.y + o.h / 2 - cy) > BLAST_HURT_RADIUS) continue;
    damageEnemy(w, o, 'blast');
  }
  w.events.push({ type: 'explode', x: cx, y: cy, broken });
  if (pdist <= BLAST_HURT_RADIUS && exposed) hurtPlayer(w, cx, true);
}

/** A mob has left the level. If it was the boss, its gate opens all the same. */
function loseEnemy(w: World, e: Enemy): void {
  const boss = e.kind === 'boss' && e.state !== 'dead';
  e.alive = false;
  if (boss) openGate(w);
}

/**
 * The player has touched a beetle. Walking: a stomp makes it pull into its
 * shell, anything else hurts. Shell at rest: any touch kicks it away.
 * Shell sliding: a stomp stops it, a touch from the side hurts.
 */
function touchBeetle(w: World, e: Enemy): void {
  const p = w.player;
  const ecx = e.x + e.w / 2;
  const stomp = p.vy > 0 && p.y + p.h - e.y <= 7 + p.vy;
  const bounce = (): void => {
    const ny = e.y - p.h;
    if (!w.grid.boxHitsSolid(p.x, ny, p.w, p.h)) p.y = ny;
    p.vy = -STOMP_BOUNCE;
    p.onGround = false;
    p.jumping = true;
    p.ride = -1;
  };
  if (e.state === 'shell') {
    e.facing = p.x + p.w / 2 < ecx ? 1 : -1;
    e.state = 'slide';
    e.timer = 0;
    e.invuln = KICK_GRACE;
    e.poundHits = 0; // each kick starts its count of wall hits again
    w.events.push({ type: 'kick', x: ecx, y: e.y + e.h / 2 });
    if (stomp) bounce();
    return;
  }
  if (stomp) {
    w.stompChain++;
    e.state = 'shell';
    e.timer = 0;
    e.vx = 0;
    addScore(w, SCORE.stomp);
    w.events.push({ type: 'stomp', x: ecx, y: e.y, chain: w.stompChain });
    bounce();
    return;
  }
  if (e.state === 'slide' && e.invuln > 0) return; // just kicked: it cannot hurt its kicker yet
  hurtPlayer(w, ecx);
}

/**
 * The boss calls for help as it weakens: mobs drop in on either side of it.
 * A spot is skipped if there is no room there.
 */
function summonHelpers(w: World, x: number, floorY: number, phase: 2 | 3): void {
  const kinds: EnemyKind[] = phase === 2 ? ['chaser', 'chaser'] : ['chaser', 'exploder'];
  const floorRow = Math.round(floorY / TILE);
  [-1, 1].forEach((dir, i) => {
    let tx = Math.floor(x / TILE) + dir * 6;
    // Never drop one straight onto the player: land it a little further off.
    const px = w.player.x + w.player.w / 2;
    if (Math.abs(tx * TILE + TILE / 2 - px) < 3 * TILE) tx += dir * 4;
    if (!inArea(w, tx, floorRow - 1)) return;
    const mob = createEnemy({ kind: kinds[i]!, tx, ty: floorRow, facing: dir > 0 ? -1 : 1 });
    mob.y -= 3 * TILE; // it drops in from above
    if (w.grid.boxHitsSolid(mob.x, mob.y, mob.w, mob.h + 3 * TILE)) return;
    w.enemies.push(mob);
    w.events.push({ type: 'summon', x: mob.x + mob.w / 2, y: mob.y + ENEMY_H / 2 });
  });
}

function stepEnemies(w: World): void {
  const p = w.player;
  const a = w.level.areas[w.area]!;
  const bottom = (a.ty + a.th) * TILE;
  const sky = weatherNow(w);
  const target = {
    x: p.x,
    y: p.y,
    w: p.w,
    h: p.h,
    visible: w.invisible <= 0,
    pace: (1 + NIGHT_PACE * nightness(w)) * paceIn(sky),
    sight: sightIn(sky),
    wet: fuseHeldBy(sky, w.tick),
    facing: p.facing,
    airborne: !p.onGround,
    vy: p.vy,
    shots: w.shots.filter((q) => q.alive).map((q) => ({ x: q.x, y: q.y, vx: q.vx, size: q.big ? 8 : 4 })),
  };
  const events: EnemyEvent[] = [];
  const pcx = p.x + p.w / 2;

  for (const e of w.enemies) {
    if (!e.alive) continue;
    const ecx = e.x + e.w / 2;
    // Mobs outside the current area or far off screen wait where they are.
    const etx = Math.floor(ecx / TILE);
    const ety = Math.floor((e.y + e.h / 2) / TILE);
    if (!inArea(w, etx, ety)) {
      // In another area (a cave under the level, say) it simply waits there.
      // Only a mob in no area at all has fallen out of the world, and is gone.
      const elsewhere = w.level.areas.some((o) => etx >= o.tx && etx < o.tx + o.tw && ety >= o.ty && ety < o.ty + o.th);
      if (!elsewhere && e.y + e.h / 2 >= bottom) loseEnemy(w, e);
      continue;
    }
    // The boss is always awake in its own hall, so it cannot be shot from beyond its reach.
    if (e.kind !== 'boss' && Math.abs(ecx - pcx) > ACTIVE_RANGE) continue;

    stepEnemy(e, w.grid, target, w.arrows, w.bombs, events);
    if (e.y > bottom) {
      loseEnemy(w, e);
      continue;
    }
    // Lava takes a mob that wades into it. Not the boss, which is too big.
    if (e.kind !== 'boss' && e.state !== 'dead' && w.grid.get(Math.floor(ecx / TILE), Math.floor((e.y + e.h - 2) / TILE)) === Tile.LAVA) {
      killEnemy(e, 'fall');
      w.events.push({ type: 'enemy-die', x: ecx, y: e.y + e.h / 2, kind: e.kind, by: 'fall' });
      continue;
    }
    if (e.state === 'dead' || w.mode !== 'play') continue;
    if (!boxesOverlap(p.x, p.y, p.w, p.h, e.x, e.y, e.w, e.h)) continue;

    if (e.kind === 'beetle') {
      touchBeetle(w, e);
      continue;
    }

    // A falling player whose feet are near the mob's head stomps it.
    const stomp = p.vy > 0 && p.y + p.h - e.y <= 7 + p.vy;
    if (stomp) {
      w.stompChain++;
      const chain = w.stompChain;
      const bossWasSafe = e.kind === 'boss' && e.invuln > 0;
      damageEnemy(w, e, 'stomp');
      w.events.push({ type: 'stomp', x: ecx, y: e.y, chain });
      // A chain bonus is paid only for mobs a stomp beats. Bouncing on the
      // boss or on a lit exploder pays nothing, or it could be done for ever.
      if (chain >= 2 && e.kind !== 'boss' && e.kind !== 'exploder') addCoins(w, Math.min(chain - 1, 3));
      const ny = e.y - p.h;
      if (!w.grid.boxHitsSolid(p.x, ny, p.w, p.h)) p.y = ny;
      p.onGround = false;
      p.ride = -1;
      if (e.kind === 'boss') {
        // The boss throws the player clear to one side, so its head cannot
        // be bounced on again and again.
        p.vy = bossWasSafe ? -3 : -BOSS_BOUNCE;
        p.vx = (p.x + p.w / 2 >= ecx ? 1 : -1) * 2.2;
        p.jumping = false;
      } else {
        p.vy = -STOMP_BOUNCE;
        p.jumping = true; // holding jump makes the bounce higher
      }
    } else if (e.kind === 'boss') {
      // A dazed or reeling boss is safe to touch: that is the opening.
      if (e.state !== 'stunned' && e.state !== 'hurt') hurtPlayer(w, ecx, true);
    } else if (e.kind !== 'exploder') {
      // A stalker's lunge lands harder than a touch.
      hurtPlayer(w, ecx, e.kind === 'stalker' && e.state === 'lunge');
    }
  }
  for (const ev of events) {
    w.events.push(ev);
    if (ev.type === 'boss-slam') {
      for (const dir of [-1, 1]) w.waves.push({ x: ev.x + dir * 12, y: ev.y, vx: dir * WAVE_SPEED, life: WAVE_LIFE, alive: true });
    } else if (ev.type === 'boss-phase') {
      summonHelpers(w, ev.x, ev.y, ev.phase);
    }
  }

  // A sliding shell bowls over whatever it meets.
  for (const shell of w.enemies) {
    if (shell.kind !== 'beetle' || shell.state !== 'slide' || !shell.alive) continue;
    for (const o of w.enemies) {
      if (o === shell || !o.alive || o.state === 'dead') continue;
      if (!boxesOverlap(shell.x, shell.y, shell.w, shell.h, o.x, o.y, o.w, o.h)) continue;
      // Paid once: for a mob it beats, or an exploder it lights.
      const lit = o.kind === 'exploder' && o.fuseLocked;
      damageEnemy(w, o, 'hit', true);
      const beaten = o.kind === 'exploder' ? !lit : (o.state as string) === 'dead';
      if (beaten) addScore(w, SCORE.kick);
      // The boss is too big to bowl over: the shell bounces back off it.
      if (o.kind === 'boss') shell.facing = shell.facing > 0 ? -1 : 1;
    }
  }

  for (const e of w.enemies) {
    if (e.alive && e.exploding) explode(w, e);
  }
  if (w.enemies.some((e) => !e.alive)) w.enemies = w.enemies.filter((e) => e.alive);
}

function stepProjectiles(w: World, input: WorldInput): void {
  const p = w.player;

  if (w.fireCooldown > 0) w.fireCooldown--;
  // The flame gun refills one shot at a time.
  if (w.heat < HEAT_MAX) {
    w.heatTimer++;
    if (w.heatTimer >= HEAT_RECHARGE) {
      w.heat++;
      w.heatTimer = 0;
    }
  } else {
    w.heatTimer = 0;
  }
  // With a sword in hand, the fire button cuts down a mob standing within
  // reach. With nothing in reach it shoots as usual.
  if (input.fire && w.fireCooldown === 0 && w.stun === 0 && w.mode === 'play' && w.sword > 0) {
    const x0 = p.facing > 0 ? p.x + p.w : p.x - SWORD_REACH;
    const sx = p.x + p.w / 2;
    const sy = p.y + p.h / 2;
    // In reach, in plain sight (a blade does not pass through a wall), and able to be hurt.
    const reached = w.enemies.filter(
      (e) =>
        e.alive &&
        e.state !== 'dead' &&
        !(e.kind === 'boss' && e.invuln > 0) &&
        boxesOverlap(x0, p.y - 6, SWORD_REACH, p.h + 8, e.x, e.y, e.w, e.h) &&
        lineClear(w.grid, sx, sy, e.x + e.w / 2, e.y + e.h / 2),
    );
    if (reached.length > 0) {
      w.sword--;
      w.fireCooldown = SWORD_COOLDOWN;
      for (const e of reached) damageEnemy(w, e, 'sword', false, e.kind === 'boss' ? SWORD_BOSS_DAMAGE : 1);
      w.events.push({ type: 'slash', x: x0 + SWORD_REACH / 2, y: p.y + p.h / 2, dir: p.facing });
    }
  }
  // A bomb is lobbed ahead in an arc.
  if (w.bombCooldown > 0) w.bombCooldown--;
  // One bomb for each press: holding the button does not empty the bag.
  const pressed = input.bomb === true && !w.bombHeld;
  w.bombHeld = input.bomb === true;
  if (pressed && w.bombCooldown === 0 && w.grenades > 0 && w.stun === 0 && w.mode === 'play') {
    w.grenades--;
    w.bombCooldown = BOMB_THROW_COOLDOWN;
    w.bombs.push({ x: p.x + p.w / 2, y: p.y + 4, vx: p.facing * THROW_SPEED + p.vx * 0.5, vy: -THROW_LIFT, alive: true, thrown: true });
    w.events.push({ type: 'bomb-throw' });
  }
  if (input.fire && w.fireCooldown === 0 && w.stun === 0 && w.mode === 'play' && (w.ammo > 0 || w.heat > 0)) {
    // The better gun is used first, while it has shots.
    const big = w.ammo > 0;
    if (big) w.ammo--;
    else w.heat--;
    w.fireCooldown = big ? INFERNO_COOLDOWN : FIRE_COOLDOWN;
    const size = big ? 8 : 4;
    w.shots.push({
      x: p.facing > 0 ? p.x + p.w : p.x - size,
      y: p.y + p.h * 0.45 - size / 2,
      vx: p.facing * (big ? INFERNO_SPEED : SHOT_SPEED),
      life: big ? INFERNO_LIFE : SHOT_LIFE,
      alive: true,
      big,
    });
    w.events.push({ type: 'shot', big });
  }

  for (const s of w.shots) {
    const size = s.big ? 8 : 4;
    s.x += s.vx;
    s.life--;
    if (s.life <= 0) {
      s.alive = false;
      continue;
    }
    const cx = s.x + size / 2;
    const cy = s.y + size / 2;
    let struck: Enemy | null = null;
    for (const e of w.enemies) {
      if (!e.alive || e.state === 'dead') continue;
      if (boxesOverlap(s.x, s.y, size, size, e.x, e.y, e.w, e.h)) {
        struck = e;
        break;
      }
    }
    if (!struck && !w.grid.isSolid(Math.floor(cx / TILE), Math.floor(cy / TILE))) continue;
    s.alive = false;
    w.events.push({ type: 'shot-hit', x: cx, y: cy, big: s.big });
    // Fire sets off TNT.
    if (!struck) primeTnt(w, Math.floor(cx / TILE), Math.floor(cy / TILE), TNT_FUSE);
    if (struck) damageEnemy(w, struck, 'hit', false, s.big ? 2 : 1);
    if (s.big) {
      // The better gun's shots burst, scorching anything else close by.
      for (const e of w.enemies) {
        if (e === struck || !e.alive || e.state === 'dead') continue;
        if (Math.hypot(e.x + e.w / 2 - cx, e.y + e.h / 2 - cy) <= INFERNO_RADIUS) damageEnemy(w, e, 'hit');
      }
    }
  }
  if (w.shots.some((s) => !s.alive)) w.shots = w.shots.filter((s) => s.alive);

  for (const wave of w.waves) {
    wave.x += wave.vx;
    wave.life--;
    const tx = Math.floor(wave.x / TILE);
    const row = Math.round(wave.y / TILE);
    // It dies at a wall, at a drop, or when it runs out.
    if (wave.life <= 0 || w.grid.isSolid(tx, row - 1) || !(w.grid.isSolid(tx, row) || w.grid.isOneWay(tx, row))) {
      wave.alive = false;
      continue;
    }
    // Low enough to jump: it only catches feet near the floor.
    if (w.mode === 'play' && boxesOverlap(wave.x - 5, wave.y - 7, 10, 7, p.x, p.y, p.w, p.h) && hurtPlayer(w, wave.x - wave.vx * 4)) {
      wave.alive = false;
    }
  }
  if (w.waves.some((v) => !v.alive)) w.waves = w.waves.filter((v) => v.alive);

  for (const b of w.bombs) {
    const bx = b.x;
    const by = b.y;
    b.vy += BOMB_GRAVITY;
    b.x += b.vx;
    b.y += b.vy;
    const area = w.level.areas[w.area]!;
    if (b.y > (area.ty + area.th) * TILE + 32) {
      b.alive = false;
      continue;
    }
    if (b.thrown) {
      // The player's own bomb: it bursts on a wall or on a mob.
      const inWall = w.grid.isSolid(Math.floor(b.x / TILE), Math.floor(b.y / TILE));
      const onMob = w.enemies.some((e) => e.alive && e.state !== 'dead' && boxesOverlap(b.x - 3, b.y - 3, 6, 6, e.x, e.y, e.w, e.h));
      if (inWall || onMob) {
        b.alive = false;
        thrownBlast(w, inWall ? bx : b.x, inWall ? by : b.y);
      }
      continue;
    }
    const touchesPlayer = w.mode === 'play' && w.invisible <= 0 && boxesOverlap(b.x - 3, b.y - 3, 6, 6, p.x, p.y, p.w, p.h);
    if (touchesPlayer) {
      b.alive = false;
      bombBlast(w, b.x, b.y);
    } else if (w.grid.isSolid(Math.floor(b.x / TILE), Math.floor(b.y / TILE))) {
      // Burst from where it was just before it entered the block.
      b.alive = false;
      bombBlast(w, bx, by);
    }
  }
  if (w.bombs.some((b) => !b.alive)) w.bombs = w.bombs.filter((b) => b.alive);

  for (const a of w.arrows) {
    if (stepArrow(a, w.grid)) {
      w.events.push({ type: 'arrow-stick', x: a.x, y: a.y });
      continue;
    }
    if (!a.alive || a.stuck > 0) continue;
    // Arrows pass through an invisible player, and through one still
    // flashing from the last hit.
    if (w.mode === 'play' && arrowHits(a, p.x, p.y, p.w, p.h) && hurtPlayer(w, a.x - a.vx * 4)) {
      a.alive = false;
      continue;
    }
    for (const e of w.enemies) {
      if (e.id === a.owner || !e.alive || e.state === 'dead') continue;
      if (!arrowHits(a, e.x, e.y, e.w, e.h)) continue;
      damageEnemy(w, e, 'hit');
      a.alive = false;
      break;
    }
  }
  if (w.arrows.some((a) => !a.alive)) w.arrows = w.arrows.filter((a) => a.alive);
}

function collectPickups(w: World): void {
  const p = w.player;
  const area = w.level.areas[w.area]!;
  for (const k of w.pickups) {
    k.age++;
    if (k.taken) continue;
    if (k.buried) {
      // Still inside its block: nothing to see or take until the block goes.
      if (w.grid.isSolid(Math.floor((k.x + TILE / 2) / TILE), Math.floor((k.y + TILE / 2) / TILE))) continue;
      k.buried = false;
      w.events.push({ type: 'unearth', kind: k.kind, x: k.x + 8, y: k.y + 8 });
    }
    if (k.falls) {
      // A dropped item falls until something is under it.
      const tx = Math.floor((k.x + TILE / 2) / TILE);
      const below = Math.floor((k.y + TILE) / TILE);
      if (w.grid.isSolid(tx, below) || w.grid.isOneWay(tx, below)) {
        k.y = below * TILE - TILE;
        k.falls = false;
      } else {
        k.y += 2;
        if (k.y > (area.ty + area.th) * TILE) {
          k.taken = true; // lost down a pit
          continue;
        }
      }
    }
    if (!boxesOverlap(p.x, p.y, p.w, p.h, k.x + 2, k.y + 2, 12, 12)) continue;
    k.taken = true;
    switch (k.kind) {
      case 'flower':
        w.hearts = Math.min(MAX_HEARTS, w.hearts + 1);
        break;
      case 'bolt':
        w.invisible = INVISIBLE_FRAMES;
        break;
      case 'grow':
        w.growPending = !w.big;
        break;
      case 'blaster':
        w.ammo = Math.min(MAX_AMMO, w.ammo + AMMO_PER_PICKUP);
        break;
      case 'life': {
        // A life is given once for each place one can be found.
        const key = `${k.x},${k.y}`;
        if (!w.livesTaken.includes(key)) {
          w.livesTaken.push(key);
          if (w.lives < MAX_LIVES) w.lives++;
          w.events.push({ type: 'life' });
        }
        break;
      }
      case 'powder':
        w.powder = Math.min(MAX_ITEM, w.powder + 1);
        break;
      case 'arrows':
        w.quiver = Math.min(MAX_ITEM, w.quiver + 3);
        break;
      case 'sword':
        w.sword = Math.min(MAX_SWORD, w.sword + SWORD_SWINGS);
        break;
      case 'bombs':
        w.grenades = Math.min(MAX_BOMBS, w.grenades + BOMBS_PER_PICKUP);
        break;
      case 'treasure': {
        // Paid in coins, which are rewound with a lost life, so a treasure
        // near a checkpoint cannot be taken again and again for profit.
        const total = treasureTotal(w);
        w.treasure++;
        addCoins(w, TREASURE_COINS);
        addScore(w, TREASURE_SCORE);
        w.events.push({ type: 'treasure', found: w.treasure, total });
        if (w.treasure === total) {
          addCoins(w, TREASURE_ALL_COINS);
          w.events.push({ type: 'treasure-all', coins: TREASURE_ALL_COINS });
        }
        break;
      }
    }
    addScore(w, SCORE.powerUp);
    w.events.push({ type: 'pickup', kind: k.kind, x: k.x + 8, y: k.y + 8 });
  }
  if (w.pickups.some((k) => k.taken)) w.pickups = w.pickups.filter((k) => !k.taken);
}

/** How many treasures the level holds. */
export function treasureTotal(w: World): number {
  return w.level.pickups.filter((d) => d.kind === 'treasure').length;
}

/**
 * The compass: where the nearest treasure not yet found is, from the
 * player, in the area they are in. Null if there is none left here.
 */
export function nearestTreasure(w: World): { dx: number; dy: number; tiles: number; buried: boolean } | null {
  const p = w.player;
  const px = p.x + p.w / 2;
  const py = p.y + p.h / 2;
  let best: { dx: number; dy: number; tiles: number; buried: boolean } | null = null;
  for (const k of w.pickups) {
    if (k.kind !== 'treasure' || k.taken) continue;
    if (!inArea(w, Math.floor((k.x + TILE / 2) / TILE), Math.floor((k.y + TILE / 2) / TILE))) continue;
    const dx = k.x + TILE / 2 - px;
    const dy = k.y + TILE / 2 - py;
    const tiles = Math.hypot(dx, dy) / TILE;
    if (!best || tiles < best.tiles) best = { dx, dy, tiles, buried: k.buried === true };
  }
  return best;
}

/**
 * Spikes and lava. Spikes hurt like a mob does; lava ends the attempt at
 * once. Returns true if the player was lost.
 */
function checkHazards(w: World): boolean {
  const p = w.player;
  const tx0 = Math.floor(p.x / TILE);
  const tx1 = Math.ceil((p.x + p.w) / TILE) - 1;
  const ty0 = Math.floor(p.y / TILE);
  const ty1 = Math.ceil((p.y + p.h) / TILE) - 1;
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) {
      const id = w.grid.get(tx, ty);
      if (id === Tile.LAVA) {
        // Only once the feet are properly in it, so a graze of the surface is forgiven.
        if (p.y + p.h > ty * TILE + 5) {
          w.events.push({ type: 'burn' });
          killPlayer(w);
          return true;
        }
      } else if (id === Tile.SPIKE) {
        // The points fill the lower part of the tile.
        if (boxesOverlap(p.x, p.y, p.w, p.h, tx * TILE + 2, ty * TILE + 7, 12, 9) && hurtPlayer(w, tx * TILE + TILE / 2)) {
          if (w.mode !== 'play') return true;
        }
      }
    }
  }
  return false;
}

/** The level clock, and the change between day and night. */
function stepClock(w: World): boolean {
  w.timeLeft--;
  if (w.timeLeft === HURRY_SECONDS * STEP_HZ) w.events.push({ type: 'hurry' });
  if (w.timeLeft <= 0) {
    w.timeLeft = 0;
    w.events.push({ type: 'time-up' });
    killPlayer(w);
    return true;
  }
  const night = nightness(w) > 0.5;
  if (night !== w.wasNight) {
    w.wasNight = night;
    w.events.push({ type: night ? 'nightfall' : 'daybreak' });
  }
  // A change in the sky is announced once, and only to a player who can see
  // the sky: going under a roof is not the weather clearing.
  const sky = weatherAt(w.level.weather, w.tick);
  const outdoors = isOutdoors(w);
  if (sky.kind !== w.wasWeather) {
    w.wasWeather = sky.kind;
    if (outdoors) w.events.push({ type: 'weather', kind: sky.kind });
  }
  if (outdoors && sky.kind === 'storm' && lightningAt(w.level.weather, w.tick)) w.events.push({ type: 'lightning' });
  return false;
}

function stepTimers(w: World): void {
  if (w.mercy > 0) w.mercy--;
  if (w.stun > 0) w.stun--;
  if (w.invisible > 0) {
    w.invisible--;
    if (w.invisible === 0) {
      // A moment of safety so the last frame never costs a heart.
      w.mercy = Math.max(w.mercy, INVISIBLE_GRACE);
      w.events.push({ type: 'invisible-end' });
    }
  }
  if (w.player.onGround) w.stompChain = 0;
  // Growing waits for headroom, so the player never grows into a ceiling.
  if (w.growPending && resizePlayer(w.player, w.grid, true)) {
    w.growPending = false;
    w.big = true;
    w.events.push({ type: 'grow' });
  }
}

// --------------------------------------------------------------- step

/** Advance the whole game by exactly one fixed step. */
export function stepWorld(w: World, input: WorldInput): void {
  w.events.length = 0;

  switch (w.mode) {
    case 'complete':
      // The level is done; the button asks the game to move on.
      w.modeTimer++;
      if (w.modeTimer > END_SCREEN_LOCK && input.jumpPressed && !w.advanced) {
        w.advanced = true;
        w.events.push({ type: 'advance' });
      }
      return;
    case 'gameover':
      w.modeTimer++;
      if (w.modeTimer > END_SCREEN_LOCK && input.jumpPressed) restartLevel(w);
      return;
    case 'dying':
      w.modeTimer++;
      if (w.modeTimer < DYING_FRAMES) return;
      w.lives--;
      if (w.lives <= 0) {
        w.lives = 0;
        setMode(w, 'gameover');
        w.events.push({ type: 'gameover' });
      } else {
        loadSnapshot(w, w.snapshot);
        w.events.push({ type: 'respawn' });
      }
      return;
    case 'pipe':
      w.modeTimer++;
      stepPipe(w);
      return;
    case 'flag':
      stepFlag(w);
      return;
    default:
      break;
  }

  w.tick++;
  w.modeTimer++;
  for (const pl of w.platforms) stepPlatform(pl, w.tick);

  const a = w.level.areas[w.area]!;
  const p = w.player;
  // While knocked back the player cannot steer.
  const playerInput: PlayerInput = w.stun > 0 ? NO_INPUT : input;
  stepPlayer(p, playerInput, w.grid, { platforms: w.platforms, killY: (a.ty + a.th) * TILE + AREA_KILL_MARGIN });

  if (p.events.jumped) w.events.push({ type: 'jump' });
  if (p.events.landed) w.events.push({ type: 'land', speed: p.events.landSpeed });
  if (p.events.bonked) {
    w.events.push({ type: 'bonk', tx: p.events.bonkTx, ty: p.events.bonkTy });
    bumpBlock(w, p.events.bonkTx, p.events.bonkTy);
  }

  for (const b of w.bumps) b.t++;
  if (w.bumps.length > 0) w.bumps = w.bumps.filter((b) => b.t < BUMP_FRAMES);

  if (p.dead) {
    killPlayer(w);
    return;
  }

  if (stepClock(w)) return;
  stepTimers(w);
  stepEnemies(w);
  stepProjectiles(w, input);
  stepPrimed(w);
  if (w.mode !== 'play') return; // the player was just lost
  if (checkHazards(w)) return;

  collectPickups(w);
  collectCoinsUnderPlayer(w);
  if (checkFlag(w)) return;
  checkCheckpoints(w);
  if (tryEnterPipe(w, input)) return;
  stepMiningAndPlacing(w, input);
  updateCursor(w, input);
}
