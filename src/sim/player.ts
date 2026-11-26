import {
  AIR_ACCEL,
  AIR_BRAKE,
  BAND_RUN_SPEED,
  BAND_WALK_SPEED,
  CORNER_NUDGE,
  COYOTE_FRAMES,
  FALL_GRAVITY,
  HOLD_GRAVITY,
  JUMP_BUFFER_FRAMES,
  JUMP_SPEED,
  KILL_MARGIN,
  LEDGE_SNAP,
  LEDGE_SNAP_MIN_SPEED,
  MAX_FALL,
  MAX_RUN,
  MAX_WALK,
  PLAYER_H,
  PLAYER_W,
  RELEASE_DECEL,
  RUN_ACCEL,
  SKID_DECEL,
  SKID_TURN_SPEED,
  TILE,
  WALK_ACCEL,
} from './constants.ts';
import type { Grid } from './grid.ts';
import type { Platform } from './platform.ts';

export interface PlayerInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  run: boolean;
  /** Jump button is held this step. */
  jump: boolean;
  /** Jump button went down since the previous step. */
  jumpPressed: boolean;
}

export const NO_INPUT: Readonly<PlayerInput> = Object.freeze({
  left: false,
  right: false,
  up: false,
  down: false,
  run: false,
  jump: false,
  jumpPressed: false,
});

/** What the player moves through besides the tile grid. */
export interface PlayerEnv {
  platforms: readonly Platform[];
  /** Falling below this world y counts as lost. Null uses the grid's bottom edge. */
  killY: number | null;
}

const NO_ENV: PlayerEnv = Object.freeze({ platforms: Object.freeze([]) as readonly Platform[], killY: null });

/** Things that happened during one step, for sound, effects and block logic. */
export interface StepEvents {
  jumped: boolean;
  landed: boolean;
  /** Downward speed at the moment of landing. */
  landSpeed: number;
  /** Head hit a solid tile from below. */
  bonked: boolean;
  bonkTx: number;
  bonkTy: number;
  /** Fell out of the bottom of the level. */
  fell: boolean;
}

export interface Player {
  /** Top-left of the hitbox, in world pixels. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  onGround: boolean;
  /** Rising under jump control (light gravity while the button stays held). */
  jumping: boolean;
  skidding: boolean;
  /** Speed band (0 slow, 1 walk, 2 run) that picks jump height and gravity. */
  band: 0 | 1 | 2;
  /** Took off at run speed, so run speed is allowed in the air. */
  fastAir: boolean;
  coyote: number;
  buffer: number;
  /** Index of the moving platform being stood on, or -1. */
  ride: number;
  dead: boolean;
  events: StepEvents;
}

function emptyEvents(): StepEvents {
  return { jumped: false, landed: false, landSpeed: 0, bonked: false, bonkTx: 0, bonkTy: 0, fell: false };
}

export function createPlayer(x: number, y: number): Player {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    w: PLAYER_W,
    h: PLAYER_H,
    facing: 1,
    onGround: false,
    jumping: false,
    skidding: false,
    band: 0,
    fastAir: false,
    coyote: 0,
    buffer: 0,
    ride: -1,
    dead: false,
    events: emptyEvents(),
  };
}

function bandFor(speed: number): 0 | 1 | 2 {
  if (speed < BAND_WALK_SPEED) return 0;
  if (speed < BAND_RUN_SPEED) return 1;
  return 2;
}

/** Move `v` toward zero by `amount` without overshooting. */
function approachZero(v: number, amount: number): number {
  if (v > 0) return Math.max(0, v - amount);
  if (v < 0) return Math.min(0, v + amount);
  return 0;
}

function firstTile(min: number): number {
  return Math.floor(min / TILE);
}

function lastTile(max: number): number {
  return Math.ceil(max / TILE) - 1;
}

function stepHorizontalVelocity(p: Player, input: PlayerInput): void {
  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  p.skidding = false;

  if (p.onGround) {
    const max = input.run ? MAX_RUN : MAX_WALK;
    const accel = input.run ? RUN_ACCEL : WALK_ACCEL;
    if (dir !== 0) {
      if (p.vx !== 0 && Math.sign(p.vx) !== dir) {
        // Pushing against the current motion: skid, then turn.
        p.skidding = true;
        p.vx += dir * SKID_DECEL;
        if (Math.abs(p.vx) < SKID_TURN_SPEED) p.vx = 0;
      } else {
        const speed = Math.abs(p.vx);
        if (speed < max) p.vx = dir * Math.min(max, speed + accel);
        else if (speed > max) p.vx = dir * Math.max(max, speed - RELEASE_DECEL);
      }
      p.facing = dir as 1 | -1;
    } else {
      p.vx = approachZero(p.vx, RELEASE_DECEL);
    }
    p.band = bandFor(Math.abs(p.vx));
    return;
  }

  // In the air: momentum is kept when nothing is pressed.
  if (dir === 0) return;
  const max = input.run || p.fastAir ? MAX_RUN : MAX_WALK;
  if (p.vx !== 0 && Math.sign(p.vx) !== dir) {
    p.vx += dir * AIR_BRAKE;
  } else {
    const speed = Math.abs(p.vx);
    if (speed < max) p.vx = dir * Math.min(max, speed + AIR_ACCEL);
  }
  p.facing = dir as 1 | -1;
}

/** Move sideways by `dx`, stopping at walls. Returns false if a wall was hit. */
function shiftX(p: Player, grid: Grid, dx: number, allowLedgeSnap: boolean): boolean {
  if (dx === 0) return true;
  const nx = p.x + dx;
  const ty0 = firstTile(p.y);
  const ty1 = lastTile(p.y + p.h);
  const movingRight = dx > 0;
  // The column the leading edge ends up in. Speeds are far below one tile
  // per step, so one column is all that can be entered.
  const tx = movingRight ? lastTile(nx + p.w) : firstTile(nx);

  for (let ty = ty0; ty <= ty1; ty++) {
    if (!grid.isSolid(tx, ty)) continue;
    if (allowLedgeSnap && tryLedgeSnap(p, grid, nx, tx, ty)) return true;
    p.x = movingRight ? tx * TILE - p.w : (tx + 1) * TILE;
    return false;
  }
  p.x = nx;
  return true;
}

function moveX(p: Player, grid: Grid): void {
  if (!shiftX(p, grid, p.vx, true)) p.vx = 0;
}

/**
 * If the only thing in the way is the lip of a ledge the feet have dipped
 * just below, and the player is at run speed, lift them onto it instead of
 * stopping. This is what lets a run carry across a one-tile gap.
 */
function tryLedgeSnap(p: Player, grid: Grid, nx: number, tx: number, ty: number): boolean {
  if (p.vy < 0 || Math.abs(p.vx) < LEDGE_SNAP_MIN_SPEED) return false;
  const top = ty * TILE;
  const dip = p.y + p.h - top;
  if (dip <= 0 || dip > LEDGE_SNAP) return false;
  if (grid.isSolid(tx, ty - 1)) return false;
  const ny = top - p.h;
  if (grid.boxHitsSolid(nx, ny, p.w, p.h)) return false;
  p.x = nx;
  p.y = ny;
  return true;
}

function moveY(p: Player, grid: Grid, input: PlayerInput, env: PlayerEnv): void {
  const prevBottom = p.y + p.h;
  const ny = p.y + p.vy;
  const tx0 = firstTile(p.x);
  const tx1 = lastTile(p.x + p.w);
  p.ride = -1;

  if (p.vy >= 0) {
    // Find the highest surface the feet reach this step: a tile or a
    // moving platform.
    const dropping = input.down && input.jumpPressed;
    let landY = Infinity;
    let ride = -1;

    const ty = lastTile(ny + p.h);
    const top = ty * TILE;
    for (let tx = tx0; tx <= tx1; tx++) {
      const solid = grid.isSolid(tx, ty);
      // One-way planks only catch feet that were above them, and let the
      // player drop through with down + jump.
      const oneWay = !solid && grid.isOneWay(tx, ty) && prevBottom <= top + 0.001 && !dropping;
      if (solid || oneWay) {
        landY = top;
        break;
      }
    }

    if (!dropping) {
      for (let i = 0; i < env.platforms.length; i++) {
        const pl = env.platforms[i]!;
        if (p.x >= pl.x + pl.w || p.x + p.w <= pl.x) continue;
        // The platform may have risen to meet the feet during this step.
        if (prevBottom > pl.y + Math.abs(pl.dy) + 0.01) continue;
        if (ny + p.h < pl.y) continue;
        // A rising platform lifts the feet a little; never into a ceiling.
        if (pl.y - p.h < p.y && grid.boxHitsSolid(p.x, pl.y - p.h, p.w, p.h)) continue;
        if (pl.y < landY) {
          landY = pl.y;
          ride = i;
        }
      }
    }

    if (landY !== Infinity) {
      if (!p.onGround) {
        p.events.landed = true;
        p.events.landSpeed = p.vy;
      }
      p.y = landY - p.h;
      p.vy = 0;
      p.onGround = true;
      p.jumping = false;
      p.ride = ride;
      return;
    }
    p.y = ny;
    p.onGround = false;
    return;
  }

  // Rising: check the head.
  const ty = firstTile(ny);
  let hit = false;
  for (let tx = tx0; tx <= tx1; tx++) {
    if (grid.isSolid(tx, ty)) {
      hit = true;
      break;
    }
  }
  if (!hit) {
    p.y = ny;
    p.onGround = false;
    return;
  }

  // Corner correction: if only a sliver of the head is under the block,
  // slide sideways around it instead of stopping the jump.
  for (let d = 1; d <= CORNER_NUDGE; d++) {
    for (const s of [1, -1] as const) {
      const sx = p.x + s * d;
      if (!grid.boxHitsSolid(sx, ny, p.w, p.h)) {
        p.x = sx;
        p.y = ny;
        p.onGround = false;
        return;
      }
    }
  }

  // A real bonk. Report the tile the head is most under.
  const centreTx = Math.floor((p.x + p.w / 2) / TILE);
  let bonkTx = centreTx;
  if (!grid.isSolid(centreTx, ty)) {
    bonkTx = grid.isSolid(tx0, ty) ? tx0 : tx1;
  }
  p.events.bonked = true;
  p.events.bonkTx = bonkTx;
  p.events.bonkTy = ty;
  p.y = (ty + 1) * TILE;
  p.vy = 0;
  p.jumping = false;
  p.onGround = false;
}

/** Carry the player along with the platform they are standing on. */
function carry(p: Player, grid: Grid, env: PlayerEnv): void {
  const pl = env.platforms[p.ride];
  if (!pl) {
    p.ride = -1;
    return;
  }
  shiftX(p, grid, pl.dx, false);
  const ny = pl.y - p.h;
  // If the platform would push the player into the ceiling, they are left
  // behind and it passes through them.
  if (grid.boxHitsSolid(p.x, ny, p.w, p.h)) p.ride = -1;
  else p.y = ny;
}

/** Advance the player by exactly one fixed step. */
export function stepPlayer(p: Player, input: PlayerInput, grid: Grid, env: PlayerEnv = NO_ENV): void {
  p.events = emptyEvents();
  if (p.dead) return;

  if (p.ride >= 0) carry(p, grid, env);

  if (input.jumpPressed) p.buffer = JUMP_BUFFER_FRAMES;
  else if (p.buffer > 0) p.buffer--;

  const wasOnGround = p.onGround;

  stepHorizontalVelocity(p, input);

  // Jump: from the ground, or within the coyote window after leaving it.
  // Down + jump on a one-way platform is a drop-through, not a jump.
  const dropThrough = input.down && input.jumpPressed && p.onGround && standingOnOneWayOnly(p, grid, env);
  let jumpedNow = false;
  if (p.buffer > 0 && (p.onGround || p.coyote > 0) && !dropThrough) {
    const speed = Math.abs(p.vx);
    p.band = bandFor(speed);
    p.vy = -JUMP_SPEED[p.band];
    p.fastAir = speed > MAX_WALK;
    p.onGround = false;
    p.jumping = true;
    p.coyote = 0;
    p.buffer = 0;
    p.events.jumped = true;
    jumpedNow = true;
  }
  if (dropThrough) p.buffer = 0;

  if (!input.jump) p.jumping = false;
  // The launch frame moves at full jump speed; gravity starts the frame after.
  if (!jumpedNow) {
    const gravity = p.vy < 0 && p.jumping ? HOLD_GRAVITY[p.band] : FALL_GRAVITY[p.band];
    p.vy = Math.min(MAX_FALL, p.vy + gravity);
  }

  moveX(p, grid);
  moveY(p, grid, input, env);

  if (p.onGround) {
    p.coyote = 0;
    p.fastAir = false;
  } else if (wasOnGround && !jumpedNow) {
    // Walked off a ledge: open the coyote window.
    p.coyote = COYOTE_FRAMES;
    p.fastAir = Math.abs(p.vx) > MAX_WALK;
  } else if (p.coyote > 0) {
    p.coyote--;
  }

  if (p.y > (env.killY ?? grid.pixelHeight + KILL_MARGIN)) {
    p.dead = true;
    p.events.fell = true;
  }
}

function standingOnOneWayOnly(p: Player, grid: Grid, env: PlayerEnv): boolean {
  const ty = Math.floor((p.y + p.h + 0.5) / TILE);
  const tx0 = firstTile(p.x);
  const tx1 = lastTile(p.x + p.w);
  let oneWay = p.ride >= 0 && p.ride < env.platforms.length;
  for (let tx = tx0; tx <= tx1; tx++) {
    if (grid.isSolid(tx, ty)) return false;
    if (grid.isOneWay(tx, ty)) oneWay = true;
  }
  return oneWay;
}

/** The hitbox of the grown player: the same width, nearly two tiles tall. */
export const BIG_H = 28;

/**
 * Grow or shrink the player, keeping the feet where they are. Growing is
 * refused (and false returned) if there is no headroom; shrinking always works.
 */
export function resizePlayer(p: Player, grid: Grid, big: boolean): boolean {
  const h = big ? BIG_H : PLAYER_H;
  if (h === p.h) return true;
  const y = p.y + p.h - h;
  if (h > p.h && grid.boxHitsSolid(p.x, y, p.w, h)) return false;
  p.y = y;
  p.h = h;
  return true;
}
