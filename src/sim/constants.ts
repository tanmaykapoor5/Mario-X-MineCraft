// All simulation values are in pixels per frame at a fixed 60 Hz step, on a
// 16 px tile grid. The run/jump numbers are the classic 8-bit platformer
// constants; the forgiveness values (coyote time, jump buffer, corner
// correction) are the modern layer on top.

export const STEP_HZ = 60;
export const STEP_MS = 1000 / STEP_HZ;
export const TILE = 16;

// Player hitbox. One pixel shorter than a tile so 1-tile-high corridors work.
export const PLAYER_W = 12;
export const PLAYER_H = 15;

// Horizontal movement.
export const MAX_WALK = 1.5;
export const MAX_RUN = 2.5;
export const WALK_ACCEL = 0.0371;
export const RUN_ACCEL = 0.0557;
export const RELEASE_DECEL = 0.0508; // friction with no input
export const SKID_DECEL = 0.1016; // pushing against current motion
export const SKID_TURN_SPEED = 0.5625; // below this a skid flips direction
export const AIR_ACCEL = 0.0557;
export const AIR_BRAKE = 0.1016;

// Jump bands, chosen from horizontal speed at take-off.
export const BAND_WALK_SPEED = 1.0;
export const BAND_RUN_SPEED = 1.5625;
export const JUMP_SPEED = [4, 4, 5] as const;
export const HOLD_GRAVITY = [0.125, 0.1171875, 0.15625] as const; // rising, jump held
export const FALL_GRAVITY = [0.4375, 0.375, 0.5625] as const; // falling or released
export const MAX_FALL = 4;

// Forgiveness.
export const COYOTE_FRAMES = 6; // can still jump this long after leaving a ledge
export const JUMP_BUFFER_FRAMES = 6; // a jump pressed this early still fires on landing
export const CORNER_NUDGE = 4; // px the head slides around a block corner
// At run speed the feet are lifted onto a ledge they have dipped just below.
// This makes a run always carry across a one-tile gap, while a walk always
// falls in, whatever the sub-pixel position.
export const LEDGE_SNAP = 3.5;
export const LEDGE_SNAP_MIN_SPEED = BAND_RUN_SPEED;

// How far below the level the player may fall before counting as lost.
export const KILL_MARGIN = 48;
