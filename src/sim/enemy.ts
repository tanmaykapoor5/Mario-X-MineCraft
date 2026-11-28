import { boxesOverlap, lineClear, moveBody, type Body } from './body.ts';
import { TILE } from './constants.ts';
import { Tile, type Grid } from './grid.ts';

// Three mobs, each asking the player for a different answer:
//  - chaser: slow but relentless; climbs steps, jumps gaps, pounds through crates.
//  - exploder: creeps up, lights a fuse, and blows a hole in the terrain.
//    Getting away or breaking its line of sight puts the fuse out.
//  - archer: keeps its distance and fires arcing arrows that blocks stop.

export type EnemyKind = 'chaser' | 'exploder' | 'archer' | 'boss' | 'beetle' | 'stalker';
export type EnemyState =
  | 'patrol'
  | 'chase'
  | 'fuse'
  | 'cool'
  | 'draw'
  | 'dead'
  | 'throw'
  | 'windup'
  | 'charge'
  | 'stunned'
  | 'hurt'
  | 'slam'
  | 'leap'
  | 'shell'
  | 'slide'
  | 'stalk'
  | 'lunge'
  | 'recover';

export interface Enemy extends Body {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  readonly w: number;
  readonly h: number;
  facing: 1 | -1;
  state: EnemyState;
  /** Frames spent in the current state. */
  timer: number;
  hp: number;
  /** False once it is gone for good. */
  alive: boolean;
  /** Exploder: frames until it blows, or -1 when not lit. */
  fuse: number;
  /** Exploder: a locked fuse cannot be put out. */
  fuseLocked: boolean;
  /** Exploder: set when it should blow this step. */
  exploding: boolean;
  /** Archer: frames until it may draw again. */
  cooldown: number;
  /** Chaser: frames spent pounding the crate in front. */
  pound: number;
  poundHits: number;
  /** Chaser: jumping a gap, so it keeps its speed in the air. */
  leaping: boolean;
  /** How it died, for the death animation. */
  deathBy: 'stomp' | 'hit' | 'blast' | 'fall' | null;
  /** Boss: frames it cannot be damaged after a hit. */
  invuln: number;
  /** Boss: attacks made so far, to alternate between them. */
  attacks: number;
  /** Boss: the highest phase it has reached, so each change is announced once. */
  phaseSeen: number;
  /** Boss: it has been hurt, so it comes for the player however far away they are. */
  provoked: boolean;
  /** Stalker: frames until it can dodge a shot again, and whether it is in the air from a dodge. */
  dodge: number;
  dodging: boolean;
}

/** A bomb lobbed by the boss. It bursts on the first thing it touches. */
export interface Bomb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  alive: boolean;
  /** Thrown by the player: it passes the player by and bursts on mobs and walls. */
  thrown?: boolean;
}

export interface EnemyDef {
  kind: EnemyKind;
  /** Column, and the row of the ground it stands on. */
  tx: number;
  ty: number;
  facing?: 1 | -1;
}

export interface Arrow {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Id of the archer that fired it. */
  owner: number;
  /** Frames it has been stuck in a tile; 0 while flying. */
  stuck: number;
  alive: boolean;
}

export type EnemyEvent =
  | { type: 'fuse-start'; id: number }
  | { type: 'fuse-cancel'; id: number }
  | { type: 'pound'; tx: number; ty: number; broke: boolean }
  | { type: 'arrow'; x: number; y: number }
  | { type: 'draw'; id: number }
  | { type: 'boss-windup'; attack: 'throw' | 'charge' | 'slam' }
  | { type: 'boss-slam'; x: number; y: number }
  | { type: 'shell-bounce'; x: number; y: number }
  | { type: 'boss-phase'; phase: 2 | 3; x: number; y: number }
  | { type: 'boss-throw'; x: number; y: number }
  | { type: 'boss-charge' }
  | { type: 'boss-stun'; x: number; y: number }
  | { type: 'stalker-windup'; id: number }
  | { type: 'stalker-lunge'; id: number }
  | { type: 'stalker-dodge'; x: number; y: number };

// ------------------------------------------------------------ tuning

// A little taller than the player, so they loom.
export const ENEMY_W = 14;
export const ENEMY_H = 20;
export const ENEMY_GRAVITY = 0.3;
export const ENEMY_MAX_FALL = 4;
const STEP_JUMP = 3.7; // clears one tile
const HIGH_JUMP = 5.3; // clears two tiles
export const DEAD_FRAMES = 26;

export const CHASER_HP = 2;
const CHASER_SPEED = 0.85;
const CHASER_PATROL_SPEED = 0.4;
const CHASER_LEAP_SPEED = 1.5;
const CHASER_SIGHT_X = 11 * TILE; // about what is on screen, so it never wakes unseen
const CHASER_SIGHT_Y = 7 * TILE;
const CHASER_MAX_GAP = 2; // tiles it will try to jump: as far as its leap really carries it
export const POUND_INTERVAL = 45;
export const POUND_HITS = 3;

const EXPLODER_SPEED = 0.6;
const EXPLODER_SIGHT = 9 * TILE;
export const EXPLODER_TRIGGER = 2.6 * TILE;
export const EXPLODER_ESCAPE = 5.5 * TILE;
export const FUSE_FRAMES = 90;
export const SHORT_FUSE = 36;
export const CHAIN_FUSE = 18;
const FUSE_COOL = 40;

const ARCHER_SIGHT_X = 11 * TILE;
const ARCHER_SIGHT_Y = 6 * TILE;
const ARCHER_TOO_CLOSE = 3.5 * TILE;
const ARCHER_TOO_FAR = 9 * TILE;
const ARCHER_SPEED = 0.55;
export const ARCHER_DRAW = 36;
export const ARCHER_COOLDOWN = 110;
export const ARROW_GRAVITY = 0.1;
const ARROW_PACE = 3; // px per frame of straight-line distance
export const ARROW_STUCK_FRAMES = 90;

// The beetle: a low, armoured walker. Stomped, it pulls into its shell,
// and the shell can be kicked along the ground.
export const BEETLE_W = 14;
export const BEETLE_H = 13;
const BEETLE_SPEED = 0.5;
export const SHELL_SPEED = 3.2;
/** Frames a still shell waits before the beetle comes back out. */
export const SHELL_WAKE = 360;
/** Frames a kicked shell cannot hurt the one who kicked it. */
export const KICK_GRACE = 16;
/** A sliding shell breaks apart on this many hits against a wall, so it never rattles about for ever. */
export const SHELL_BOUNCES = 3;

export const BOSS_W = 26;
export const BOSS_H = 28;
export const BOSS_HP = 8;
const BOSS_SPEED = [0.4, 0.54, 0.68] as const; // by phase
const BOSS_REST = [170, 138, 110] as const; // frames between attacks, by phase
const BOSS_SIGHT_X = 22 * TILE; // the whole hall, door to gate
const BOSS_SIGHT_Y = 8 * TILE;
export const BOSS_THROW_WINDUP = 46;
export const BOSS_CHARGE_WINDUP = 58;
export const BOSS_CHARGE_SPEED = 2.4;
/** Long enough to cross the whole hall, so a charge always ends at a wall. */
export const BOSS_CHARGE_MAX = 195;
export const BOSS_STUN = 110;
export const BOSS_HURT = 30;
// Longer than a held-jump bounce off its head, so it cannot be bounced on to death.
export const BOSS_INVULN = 90;
export const BOSS_SLAM_WINDUP = 40;
const BOSS_SLAM_JUMP = 5.4;
export const BOMB_GRAVITY = 0.12;
const BOMB_PACE = 2.4;

let nextId = 1;

export function createEnemy(def: EnemyDef): Enemy {
  const boss = def.kind === 'boss';
  const beetle = def.kind === 'beetle';
  const w = boss ? BOSS_W : beetle ? BEETLE_W : ENEMY_W;
  const h = boss ? BOSS_H : beetle ? BEETLE_H : ENEMY_H;
  return {
    id: nextId++,
    kind: def.kind,
    // The boss stands across two columns.
    x: def.tx * TILE + ((boss ? 2 * TILE : TILE) - w) / 2,
    y: def.ty * TILE - h,
    w,
    h,
    vx: 0,
    vy: 0,
    onGround: false,
    facing: def.facing ?? -1,
    state: 'patrol',
    timer: 0,
    hp: boss ? BOSS_HP : def.kind === 'chaser' ? CHASER_HP : def.kind === 'stalker' ? STALKER_HP : 1,
    alive: true,
    fuse: -1,
    fuseLocked: false,
    exploding: false,
    cooldown: 40,
    pound: 0,
    poundHits: 0,
    leaping: false,
    deathBy: null,
    invuln: 0,
    attacks: 0,
    phaseSeen: 1,
    provoked: false,
    dodge: 0,
    dodging: false,
  };
}

/** What a mob knows about the player this step. */
export interface Target {
  x: number;
  y: number;
  w: number;
  h: number;
  /** False while the player is invisible or out of play. */
  visible: boolean;
  /** How fast the common mobs move, 1 being normal. They quicken at night and slow in snow. */
  pace: number;
  /** How far the common mobs see, 1 being normal. Less in fog. */
  sight?: number;
  /** True on a frame when rain keeps a lit fuse from burning down. */
  wet?: boolean;
  /** Which way the player faces, and whether they are in the air and how fast they fall. The stalker reads these. */
  facing?: 1 | -1;
  airborne?: boolean;
  vy?: number;
  /** The player's shots in flight, which the stalker tries to jump. */
  shots?: ReadonlyArray<{ x: number; y: number; vx: number; size: number }>;
}

interface Ctx {
  grid: Grid;
  target: Target;
  events: EnemyEvent[];
  arrows: Arrow[];
  bombs: Bomb[];
}

function setState(e: Enemy, s: EnemyState): void {
  if (e.state === s) return;
  e.state = s;
  e.timer = 0;
}

/** Kill a mob (it lingers briefly for its death animation). */
export function killEnemy(e: Enemy, by: NonNullable<Enemy['deathBy']>): void {
  if (e.state === 'dead') return;
  e.deathBy = by;
  e.vx = 0;
  e.fuse = -1;
  e.exploding = false;
  setState(e, 'dead');
}

/** Light an exploder's fuse so it cannot be put out. Other mobs are unaffected. */
export function lightShortFuse(e: Enemy, frames: number): void {
  if (e.kind !== 'exploder' || e.state === 'dead') return;
  e.fuse = e.fuse > 0 ? Math.min(e.fuse, frames) : frames;
  e.fuseLocked = true;
  setState(e, 'fuse');
}

// ------------------------------------------------------------ senses

function centreX(b: { x: number; w: number }): number {
  return b.x + b.w / 2;
}

function centreY(b: { y: number; h: number }): number {
  return b.y + b.h / 2;
}

function footRow(e: Enemy): number {
  return Math.round((e.y + e.h) / TILE);
}

/** The first column wholly in front of the mob, in direction `dir`. */
function frontColumn(e: Enemy, dir: 1 | -1): number {
  return dir > 0 ? Math.ceil((e.x + e.w) / TILE) : Math.floor(e.x / TILE) - 1;
}

/** The topmost row the body reaches into. */
function topRow(e: Enemy): number {
  return Math.floor(e.y / TILE);
}

/** Pressed against something solid in direction `dir`, at any height of the body. */
function wallAhead(e: Enemy, grid: Grid, dir: 1 | -1): boolean {
  const edge = dir > 0 ? e.x + e.w : e.x;
  const gap = dir > 0 ? Math.ceil(edge / TILE) * TILE - edge : edge - Math.floor(edge / TILE) * TILE;
  if (gap > 1.5) return false;
  const tx = frontColumn(e, dir);
  for (let ty = topRow(e); ty <= footRow(e) - 1; ty++) {
    if (grid.isSolid(tx, ty)) return true;
  }
  return false;
}

function standable(grid: Grid, tx: number, ty: number): boolean {
  return grid.isSolid(tx, ty) || grid.isOneWay(tx, ty);
}

/** No floor under the next step in direction `dir`. */
function ledgeAhead(e: Enemy, grid: Grid, dir: 1 | -1): boolean {
  const probe = dir > 0 ? e.x + e.w + 2 : e.x - 2;
  return !standable(grid, Math.floor(probe / TILE), footRow(e));
}

/** Width in tiles of the gap ahead if there is floor at the same height beyond it, else 0. */
function jumpableGap(e: Enemy, grid: Grid, dir: 1 | -1): number {
  const row = footRow(e);
  const start = Math.floor((dir > 0 ? e.x + e.w + 2 : e.x - 2) / TILE);
  for (let i = 1; i <= CHASER_MAX_GAP; i++) {
    const tx = start + i * dir;
    if (grid.isSolid(tx, row - 1) || grid.isSolid(tx, row - 2)) return 0; // a wall on the far side
    if (standable(grid, tx, row)) return i;
  }
  return 0;
}

function canSee(e: Enemy, t: Target, grid: Grid): boolean {
  return lineClear(grid, centreX(e), centreY(e), centreX(t), centreY(t));
}

// --------------------------------------------------------------- mobs

function patrol(e: Enemy, grid: Grid, speed: number): void {
  if (e.onGround && (wallAhead(e, grid, e.facing) || ledgeAhead(e, grid, e.facing))) {
    e.facing = e.facing > 0 ? -1 : 1;
  }
  e.vx = e.onGround ? e.facing * speed : e.vx;
}

/**
 * Walk toward the target, climbing what can be climbed. Returns the tile
 * blocking the way if it is stuck against something too tall to climb.
 */
function pursue(e: Enemy, ctx: Ctx, speed: number, opts: { highJump: boolean; leap: boolean }): { tx: number; ty: number } | null {
  const { grid, target } = ctx;
  const dx = centreX(target) - centreX(e);
  if (Math.abs(dx) > 3) e.facing = dx > 0 ? 1 : -1;
  const dir = e.facing;

  if (!e.onGround) {
    e.vx = dir * (e.leaping ? CHASER_LEAP_SPEED : speed);
    return null;
  }
  e.leaping = false;
  // Close enough sideways: stop jittering under or over the target. If the
  // target is on lower ground, keep walking so as to step down to it.
  if (Math.abs(dx) <= 3) {
    const below = target.y + target.h > e.y + e.h + 6;
    e.vx = below ? dir * speed : 0;
    return null;
  }
  e.vx = dir * speed;

  if (wallAhead(e, grid, dir)) {
    const tx = frontColumn(e, dir);
    const floor = footRow(e);
    const tall = Math.ceil(e.h / TILE); // rows the body needs
    const left = Math.floor(e.x / TILE);
    const right = Math.ceil((e.x + e.w) / TILE) - 1;
    // How high the obstacle stands, measured from the floor.
    let height = 0;
    while (height < 3 && grid.isSolid(tx, floor - 1 - height)) height++;
    const limit = opts.highJump ? 2 : 1;
    if (height >= 1 && height <= limit) {
      // Room is needed on top of the obstacle and above the mob's own head.
      let clear = true;
      for (let k = 0; k < tall && clear; k++) clear = !grid.isSolid(tx, floor - 1 - height - k);
      for (let k = 0; k < height && clear; k++) {
        clear = !grid.isSolid(left, floor - 1 - tall - k) && !grid.isSolid(right, floor - 1 - tall - k);
      }
      if (clear) {
        e.vy = -(height === 1 ? STEP_JUMP : HIGH_JUMP);
        e.onGround = false;
        return null;
      }
    }
    e.vx = 0;
    // Stuck: report the lowest thing in the way.
    for (let ty = floor - 1; ty >= topRow(e); ty--) {
      if (grid.isSolid(tx, ty)) return { tx, ty };
    }
    return { tx, ty: floor - 1 };
  }

  if (ledgeAhead(e, grid, dir)) {
    const targetBelow = target.y + target.h > e.y + e.h + 6;
    if (targetBelow) return null; // walk off and drop toward the target
    if (opts.leap && jumpableGap(e, grid, dir) > 0) {
      e.vy = -STEP_JUMP;
      e.vx = dir * CHASER_LEAP_SPEED;
      e.onGround = false;
      e.leaping = true;
      return null;
    }
    e.vx = 0; // wait at the edge
  }
  return null;
}

function stepChaser(e: Enemy, ctx: Ctx): void {
  const t = ctx.target;
  const far = t.sight ?? 1;
  const sees = t.visible && Math.abs(centreX(t) - centreX(e)) < CHASER_SIGHT_X * far && Math.abs(centreY(t) - centreY(e)) < CHASER_SIGHT_Y;
  if (!sees) {
    setState(e, 'patrol');
    e.pound = 0;
    patrol(e, ctx.grid, CHASER_PATROL_SPEED * t.pace);
    return;
  }
  setState(e, 'chase');
  const blocked = pursue(e, ctx, CHASER_SPEED * t.pace, { highJump: true, leap: true });
  if (blocked && ctx.grid.get(blocked.tx, blocked.ty) === Tile.CRATE) {
    // Pound through the player's crate.
    e.pound++;
    if (e.pound >= POUND_INTERVAL) {
      e.pound = 0;
      e.poundHits++;
      const broke = e.poundHits >= POUND_HITS;
      if (broke) {
        ctx.grid.set(blocked.tx, blocked.ty, Tile.EMPTY);
        e.poundHits = 0;
      }
      ctx.events.push({ type: 'pound', tx: blocked.tx, ty: blocked.ty, broke });
    }
  } else {
    e.pound = 0;
    if (!blocked) e.poundHits = 0;
  }
}

function stepExploder(e: Enemy, ctx: Ctx): void {
  const t = ctx.target;
  const dx = centreX(t) - centreX(e);
  const dy = centreY(t) - centreY(e);
  const dist = Math.hypot(dx, dy);

  if (e.state === 'fuse') {
    e.vx = 0;
    if (!e.fuseLocked && (!t.visible || dist > EXPLODER_ESCAPE || !canSee(e, t, ctx.grid))) {
      e.fuse = -1;
      setState(e, 'cool');
      ctx.events.push({ type: 'fuse-cancel', id: e.id });
      return;
    }
    // Rain makes a fuse splutter: it misses a beat now and then.
    if (!t.wet) e.fuse--;
    if (e.fuse <= 0) e.exploding = true;
    return;
  }

  if (e.state === 'cool') {
    e.vx = 0;
    if (e.timer >= FUSE_COOL) setState(e, 'patrol');
    return;
  }

  const sees = t.visible && dist < EXPLODER_SIGHT * (t.sight ?? 1) && canSee(e, t, ctx.grid);
  if (!sees) {
    setState(e, 'patrol');
    patrol(e, ctx.grid, EXPLODER_SPEED * 0.6 * t.pace);
    return;
  }
  if (dist < EXPLODER_TRIGGER && e.onGround) {
    e.vx = 0;
    e.fuse = FUSE_FRAMES;
    e.fuseLocked = false;
    setState(e, 'fuse');
    ctx.events.push({ type: 'fuse-start', id: e.id });
    return;
  }
  setState(e, 'chase');
  pursue(e, ctx, EXPLODER_SPEED * t.pace, { highJump: false, leap: false });
}

function stepArcher(e: Enemy, ctx: Ctx): void {
  const { grid, target: t } = ctx;
  if (e.cooldown > 0) e.cooldown--;
  const dx = centreX(t) - centreX(e);
  const dy = centreY(t) - centreY(e);
  const sees = t.visible && Math.abs(dx) < ARCHER_SIGHT_X * (t.sight ?? 1) && Math.abs(dy) < ARCHER_SIGHT_Y && canSee(e, t, grid);

  if (!sees) {
    if (e.state === 'draw') e.cooldown = Math.max(e.cooldown, 30);
    setState(e, 'patrol');
    e.vx = 0;
    return;
  }
  if (Math.abs(dx) > 2) e.facing = dx > 0 ? 1 : -1;

  if (e.state === 'draw') {
    e.vx = 0;
    if (e.timer >= ARCHER_DRAW) {
      // Aim an arc at where the target is now.
      const sx = centreX(e) + e.facing * 6;
      const sy = e.y + 5;
      const tx = centreX(t) - sx;
      const ty = centreY(t) - sy;
      const frames = Math.min(64, Math.max(18, Math.hypot(tx, ty) / ARROW_PACE));
      ctx.arrows.push({ x: sx, y: sy, vx: tx / frames, vy: ty / frames - 0.5 * ARROW_GRAVITY * frames, owner: e.id, stuck: 0, alive: true });
      ctx.events.push({ type: 'arrow', x: sx, y: sy });
      e.cooldown = ARCHER_COOLDOWN;
      setState(e, 'chase');
    }
    return;
  }

  setState(e, 'chase');
  // Keep a comfortable distance, without walking off a ledge or into a wall.
  let move: 1 | -1 | 0 = 0;
  if (Math.abs(dx) < ARCHER_TOO_CLOSE) move = dx > 0 ? -1 : 1;
  else if (Math.abs(dx) > ARCHER_TOO_FAR) move = dx > 0 ? 1 : -1;
  if (move !== 0 && e.onGround && (wallAhead(e, grid, move) || ledgeAhead(e, grid, move))) move = 0;
  e.vx = e.onGround ? move * ARCHER_SPEED * t.pace : 0;

  if (e.cooldown === 0 && e.onGround) {
    e.vx = 0;
    setState(e, 'draw');
    ctx.events.push({ type: 'draw', id: e.id });
  }
}

/** Which of its three phases the boss is in: it gets faster and meaner as it is hurt. */
export function bossPhase(e: Enemy): 1 | 2 | 3 {
  return e.hp > (BOSS_HP * 2) / 3 ? 1 : e.hp > BOSS_HP / 3 ? 2 : 3;
}

/**
 * The boss walks the player down and attacks on a timer. Every attack is
 * shown first: an arm raised before bombs, a stamp before a charge. A
 * charge that ends in a wall leaves it dazed, which is the opening.
 */
function stepBoss(e: Enemy, ctx: Ctx): void {
  const { grid, target: t } = ctx;
  if (e.invuln > 0) e.invuln--;
  if (e.cooldown > 0) e.cooldown--;
  const phase = bossPhase(e);
  if (phase > e.phaseSeen) {
    // Each new phase is announced once; the world answers by sending help.
    e.phaseSeen = phase;
    ctx.events.push({ type: 'boss-phase', phase: phase as 2 | 3, x: centreX(e), y: e.y + e.h });
  }
  const dx = centreX(t) - centreX(e);
  // Once hurt, it knows where the player is: it cannot be picked off from out of sight.
  const near = t.visible && (e.provoked || (Math.abs(dx) < BOSS_SIGHT_X && Math.abs(centreY(t) - centreY(e)) < BOSS_SIGHT_Y));

  switch (e.state) {
    case 'hurt':
      e.vx = 0;
      if (e.timer >= BOSS_HURT) setState(e, 'chase');
      break;
    case 'stunned':
      e.vx = 0;
      if (e.timer >= BOSS_STUN) setState(e, 'chase');
      break;
    case 'throw':
      e.vx = 0;
      if (e.timer === BOSS_THROW_WINDUP) {
        const sx = centreX(e) + e.facing * 8;
        const sy = e.y + 2;
        const count = phase >= 2 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          // The second bomb lands a little beyond the first.
          const tx = centreX(t) + i * e.facing * 2.5 * TILE - sx;
          const ty = t.y + t.h - sy;
          const frames = Math.min(80, Math.max(34, Math.hypot(tx, ty) / BOMB_PACE));
          ctx.bombs.push({ x: sx, y: sy, vx: tx / frames, vy: ty / frames - 0.5 * BOMB_GRAVITY * frames, alive: true });
        }
        ctx.events.push({ type: 'boss-throw', x: sx, y: sy });
      }
      if (e.timer >= BOSS_THROW_WINDUP + 20) {
        e.cooldown = BOSS_REST[phase - 1];
        setState(e, 'chase');
      }
      break;
    case 'windup':
      e.vx = 0;
      if (e.timer >= BOSS_CHARGE_WINDUP) {
        setState(e, 'charge');
        ctx.events.push({ type: 'boss-charge' });
      }
      break;
    case 'charge':
      e.vx = e.facing * BOSS_CHARGE_SPEED;
      if (e.timer >= BOSS_CHARGE_MAX) {
        e.cooldown = BOSS_REST[phase - 1];
        setState(e, 'chase');
      }
      break;
    case 'slam':
      // Crouch, then leap. The landing sends a shock wave along the floor.
      e.vx = 0;
      if (e.timer >= BOSS_SLAM_WINDUP && e.onGround) {
        e.vy = -BOSS_SLAM_JUMP;
        e.onGround = false;
        setState(e, 'leap');
      }
      break;
    case 'leap':
      // Straight up and down: it never jumps out of its hall.
      e.vx = 0;
      break;
    default:
      if (!near) {
        setState(e, 'patrol');
        e.vx = 0;
        break;
      }
      setState(e, 'chase');
      if (Math.abs(dx) > 6) e.facing = dx > 0 ? 1 : -1;
      e.vx = Math.abs(dx) > 10 ? e.facing * BOSS_SPEED[phase - 1] : 0;
      if (e.cooldown === 0 && e.onGround) {
        e.attacks++;
        e.vx = 0;
        // Phase 1 only throws. Phase 2 adds the slam. Phase 3 adds the charge.
        const cycle: Array<'throw' | 'slam' | 'charge'> = phase === 1 ? ['throw'] : phase === 2 ? ['throw', 'slam'] : ['throw', 'charge', 'slam'];
        const attack = cycle[e.attacks % cycle.length]!;
        setState(e, attack === 'charge' ? 'windup' : attack);
        ctx.events.push({ type: 'boss-windup', attack });
      }
      break;
  }

  const moved = moveBody(e, grid, ENEMY_GRAVITY, ENEMY_MAX_FALL);
  if (e.state === 'leap' && e.onGround) {
    e.cooldown = BOSS_REST[phase - 1];
    setState(e, 'chase');
    ctx.events.push({ type: 'boss-slam', x: centreX(e), y: e.y + e.h });
  }
  if (e.state === 'charge' && moved.hitWall !== 0) {
    e.cooldown = BOSS_REST[phase - 1];
    setState(e, 'stunned');
    ctx.events.push({ type: 'boss-stun', x: moved.hitWall > 0 ? e.x + e.w : e.x, y: e.y + e.h / 2 });
  }
}

function stepBeetle(e: Enemy, ctx: Ctx): void {
  if (e.invuln > 0) e.invuln--;
  if (e.state === 'shell') {
    e.vx = 0;
    if (e.timer >= SHELL_WAKE) setState(e, 'patrol');
  } else if (e.state === 'slide') {
    e.vx = e.facing * SHELL_SPEED;
  } else {
    setState(e, 'patrol');
    patrol(e, ctx.grid, BEETLE_SPEED * ctx.target.pace);
  }
  const moved = moveBody(e, ctx.grid, ENEMY_GRAVITY, ENEMY_MAX_FALL);
  if (e.state === 'slide' && moved.hitWall !== 0) {
    // A sliding shell rebounds off walls, and breaks apart after a few.
    e.facing = moved.hitWall > 0 ? -1 : 1;
    e.poundHits++;
    ctx.events.push({ type: 'shell-bounce', x: moved.hitWall > 0 ? e.x + e.w : e.x, y: e.y + e.h / 2 });
    if (e.poundHits >= SHELL_BOUNCES) killEnemy(e, 'hit');
  }
}

// The stalker is the clever one. It does not rush in like the zombie: it
// keeps its distance and waits for an opening, and it knows the player's
// three usual answers.
//   Shoot it     and it jumps the shot (but cannot jump again at once).
//   Jump on it   and it steps out from under (unless it is busy attacking).
//   Turn away    and it crouches, then lunges across the gap.
// So it is beaten by making it commit: a second shot right after the first,
// a stomp or a sword while it crouches or recovers from a lunge, or a bomb.
export const STALKER_HP = 3;
const STALKER_SIGHT_X = 12 * TILE;
const STALKER_SIGHT_Y = 6 * TILE;
const STALKER_PATROL_SPEED = 0.45;
const STALKER_SPEED = 1.05;
const STALKER_BACK_SPEED = 1.15;
/** It tries to stay between these two distances from the player. */
export const STALKER_NEAR = 3 * TILE;
export const STALKER_FAR = 4.5 * TILE;
/** The crouch that warns of a lunge, the lunge itself, and the pause after it. */
export const STALKER_WINDUP = 24;
const STALKER_LUNGE_SPEED = 3.1;
export const STALKER_LUNGE_FRAMES = 34;
export const STALKER_RECOVER = 42;
const STALKER_LUNGE_COOLDOWN = 110;
/** It lunges anyway after watching this long. */
const STALKER_PATIENCE = 170;
/** A shot is jumped when it comes this close; then no more jumps for a while. */
const STALKER_DODGE_RANGE = 46;
const STALKER_DODGE_JUMP = 4.4;
export const STALKER_DODGE_COOLDOWN = 85;
const STALKER_SIDESTEP = 1.7;
/** Frames it reels back after a hit that did not finish it. */
export const STALKER_REEL = 26;

function stepStalker(e: Enemy, ctx: Ctx): void {
  const t = ctx.target;
  const grid = ctx.grid;
  if (e.cooldown > 0) e.cooldown--;
  if (e.dodge > 0) e.dodge--;
  const dx = centreX(t) - centreX(e);
  const dist = Math.abs(dx);
  // Each keeps a slightly different distance, so two of them never stand as one.
  const spread = (e.id % 3) * 9;
  const near_ = STALKER_NEAR + spread;
  const far_ = STALKER_FAR + spread;

  // Committed to an attack, or reeling: it sees these through, which is when it can be caught.
  if (e.state === 'windup') {
    e.vx = 0;
    if (e.timer >= STALKER_WINDUP) {
      setState(e, 'lunge');
      ctx.events.push({ type: 'stalker-lunge', id: e.id });
    }
    return;
  }
  if (e.state === 'lunge') {
    const stop = e.timer >= STALKER_LUNGE_FRAMES || wallAhead(e, grid, e.facing) || (e.onGround && ledgeAhead(e, grid, e.facing));
    if (stop) {
      e.vx = 0;
      e.cooldown = STALKER_LUNGE_COOLDOWN;
      setState(e, 'recover');
    } else {
      e.vx = e.facing * STALKER_LUNGE_SPEED;
    }
    return;
  }
  if (e.state === 'recover') {
    e.vx = 0;
    if (e.timer >= STALKER_RECOVER) setState(e, 'stalk');
    return;
  }
  if (e.state === 'hurt') {
    const back: 1 | -1 = e.facing > 0 ? -1 : 1;
    e.vx = e.onGround && !wallAhead(e, grid, back) && !ledgeAhead(e, grid, back) ? back * STALKER_BACK_SPEED : 0;
    if (e.timer >= STALKER_REEL) {
      e.cooldown = Math.max(e.cooldown, 40);
      setState(e, 'stalk');
    }
    return;
  }

  const far = t.sight ?? 1;
  const sees = t.visible && dist < STALKER_SIGHT_X * far && Math.abs(centreY(t) - centreY(e)) < STALKER_SIGHT_Y;
  if (!sees) {
    setState(e, 'patrol');
    patrol(e, grid, STALKER_PATROL_SPEED * t.pace);
    return;
  }
  setState(e, 'stalk');
  if (!e.onGround) {
    // Over a step it is climbing to reach the player, it keeps going forward
    // (a wall stops it dead otherwise, and it would hop on the spot). A jump
    // made to dodge a shot stays where it is.
    if (dist > far_ && !e.dodging) pursue(e, ctx, STALKER_SPEED * t.pace, { highJump: true, leap: true });
    return;
  }
  e.dodging = false;
  if (dist > 3) e.facing = dx > 0 ? 1 : -1;
  const toward = e.facing;
  const away: 1 | -1 = toward > 0 ? -1 : 1;
  const cornered = wallAhead(e, grid, away) || ledgeAhead(e, grid, away);

  // A shot coming at it: jump it.
  if (e.dodge === 0 && t.shots) {
    const cx = centreX(e);
    for (const s of t.shots) {
      const coming = s.vx > 0 ? s.x < cx : s.x > cx;
      const level = s.y + s.size > e.y && s.y < e.y + e.h;
      if (coming && level && Math.abs(s.x - cx) < STALKER_DODGE_RANGE) {
        e.vy = -STALKER_DODGE_JUMP;
        e.onGround = false;
        e.vx = 0;
        e.dodge = STALKER_DODGE_COOLDOWN;
        e.dodging = true;
        ctx.events.push({ type: 'stalker-dodge', x: cx, y: e.y });
        return;
      }
    }
  }

  // The player dropping on it from above: step out from under.
  const overhead = t.airborne === true && (t.vy ?? 0) >= -1 && t.y + t.h < e.y + 4 && dist < 2 * TILE;
  if (overhead) {
    e.vx = cornered ? toward * STALKER_SIDESTEP : away * STALKER_SIDESTEP;
    return;
  }

  // The opening: the player looks away, or it has waited long enough, or it has no room left to back into.
  const sameFloor = Math.abs(t.y + t.h - (e.y + e.h)) < 1.5 * TILE;
  const lookingAway = t.facing !== undefined && t.facing === toward;
  // It only goes for a player it can see: never a lunge into solid rock.
  if (e.cooldown === 0 && sameFloor && dist < far_ + TILE && canSee(e, t, grid) && (lookingAway || e.timer > STALKER_PATIENCE || (cornered && dist < near_))) {
    setState(e, 'windup');
    e.vx = 0;
    ctx.events.push({ type: 'stalker-windup', id: e.id });
    return;
  }

  if (dist > far_) {
    pursue(e, ctx, STALKER_SPEED * t.pace, { highJump: true, leap: true });
  } else if (dist < near_ && !cornered) {
    e.vx = away * STALKER_BACK_SPEED * t.pace;
  } else {
    e.vx = 0;
  }
}

/** Advance one mob by one step. */
export function stepEnemy(e: Enemy, grid: Grid, target: Target, arrows: Arrow[], bombs: Bomb[], events: EnemyEvent[]): void {
  if (!e.alive) return;
  e.timer++;
  if (e.state === 'dead') {
    e.vx = 0;
    if (e.timer >= DEAD_FRAMES) e.alive = false;
    // A stomped mob stays where it was flattened; others fall away.
    if (e.deathBy !== 'stomp') moveBody(e, grid, ENEMY_GRAVITY, ENEMY_MAX_FALL);
    return;
  }
  const ctx: Ctx = { grid, target, events, arrows, bombs };
  if (e.kind === 'boss') {
    stepBoss(e, ctx);
    return;
  }
  if (e.kind === 'beetle') {
    stepBeetle(e, ctx);
    return;
  }
  if (e.kind === 'chaser') stepChaser(e, ctx);
  else if (e.kind === 'exploder') stepExploder(e, ctx);
  else if (e.kind === 'stalker') stepStalker(e, ctx);
  else stepArcher(e, ctx);
  moveBody(e, grid, ENEMY_GRAVITY, ENEMY_MAX_FALL);
}

/** Advance one arrow. Returns true if it struck a tile this step. */
export function stepArrow(a: Arrow, grid: Grid): boolean {
  if (!a.alive) return false;
  if (a.stuck > 0) {
    a.stuck++;
    // It falls away if the block it is stuck in is removed.
    if (a.stuck > ARROW_STUCK_FRAMES || !grid.isSolid(Math.floor(a.x / TILE), Math.floor(a.y / TILE))) a.alive = false;
    return false;
  }
  a.vy += ARROW_GRAVITY;
  a.x += a.vx;
  a.y += a.vy;
  const tx = Math.floor(a.x / TILE);
  const ty = Math.floor(a.y / TILE);
  if (ty >= grid.h + 2 || ty < -40) {
    a.alive = false;
    return false;
  }
  if (grid.isSolid(tx, ty)) {
    a.stuck = 1;
    return true;
  }
  return false;
}

export function arrowHits(a: Arrow, bx: number, by: number, bw: number, bh: number): boolean {
  return a.alive && a.stuck === 0 && boxesOverlap(a.x - 2, a.y - 2, 4, 4, bx, by, bw, bh);
}
