import { STEP_HZ } from './constants.ts';

// Weather: rain, snow, thunderstorms and fog that come and go while a level
// is played. Each level gives a schedule, a list of spells of weather that
// plays in order and then starts again. The weather at any moment is worked
// out from the level's clock alone, so nothing here needs saving, and a life
// lost does not rewind the sky.
//
// Each kind changes the rules a little, always in the player's favour or
// evenly, so a level is never harder to finish because of the sky:
//   fog    mobs see less far
//   snow   mobs move more slowly
//   rain   fuses burn more slowly (storms count as rain)
//   storm  rain, with lightning and thunder (for show)

export type WeatherKind = 'clear' | 'rain' | 'snow' | 'storm' | 'fog';

/** One spell of weather: what, and for how many seconds. */
export type WeatherSpan = readonly [kind: WeatherKind, seconds: number];

export interface WeatherState {
  kind: WeatherKind;
  /** 0 to 1: it builds up as a spell starts and eases off as it ends. Always 0 when clear. */
  strength: number;
}

/** How long a spell takes to build up, and to ease off, in frames. */
export const WEATHER_FADE = 4 * STEP_HZ;

/** In thick fog mobs see this fraction as far. */
export const FOG_SIGHT = 0.55;
/** In heavy snow mobs move at this fraction of their speed. */
export const SNOW_PACE = 0.8;
/** In rain a fuse stops burning on one frame in this many, so it lasts half as long again. */
export const RAIN_FUSE_SKIP = 3;
/** Rain is heavy enough to matter to a fuse above this strength. */
export const RAIN_WET = 0.5;

/** Lightning strikes once in each window of this many frames while a storm is strong. */
export const LIGHTNING_WINDOW = 200;
const LIGHTNING_MIN_STRENGTH = 0.7;

const CLEAR: WeatherState = { kind: 'clear', strength: 0 };

const isWet = (kind: WeatherKind): boolean => kind === 'rain' || kind === 'storm';

/**
 * True when one spell follows another with no lull between: the same weather
 * twice running, or rain building into a storm (or a storm easing to rain).
 * The sky does not clear for a moment in the middle.
 */
export function runsInto(from: WeatherKind, to: WeatherKind): boolean {
  if (from === 'clear' || to === 'clear') return false;
  return from === to || (isWet(from) && isWet(to));
}

/** The whole length of a schedule, in frames. */
export function scheduleFrames(schedule: readonly WeatherSpan[]): number {
  let total = 0;
  for (const [, seconds] of schedule) total += Math.max(0, Math.round(seconds * STEP_HZ));
  return total;
}

/** The weather `tick` frames into a level with the given schedule. */
export function weatherAt(schedule: readonly WeatherSpan[], tick: number): WeatherState {
  const total = scheduleFrames(schedule);
  if (total <= 0) return CLEAR;
  let t = ((Math.floor(tick) % total) + total) % total;
  const n = schedule.length;
  for (let i = 0; i < n; i++) {
    const [kind, seconds] = schedule[i]!;
    const length = Math.max(0, Math.round(seconds * STEP_HZ));
    if (t < length) {
      if (kind === 'clear') return CLEAR;
      // It builds up and eases off, unless the spell before or after is one
      // it runs straight into. A short spell never reaches full strength:
      // the fades meet in the middle.
      const rise = runsInto(schedule[(i + n - 1) % n]![0], kind) ? 1 : t / WEATHER_FADE;
      const fall = runsInto(kind, schedule[(i + 1) % n]![0]) ? 1 : (length - t) / WEATHER_FADE;
      return { kind, strength: Math.max(0, Math.min(1, rise, fall)) };
    }
    t -= length;
  }
  return CLEAR;
}

/** True on the frames when lightning strikes: about once every three seconds in a strong storm. */
export function lightningAt(schedule: readonly WeatherSpan[], tick: number): boolean {
  const now = weatherAt(schedule, tick);
  if (now.kind !== 'storm' || now.strength < LIGHTNING_MIN_STRENGTH) return false;
  const window = Math.floor(tick / LIGHTNING_WINDOW);
  // A fixed scramble of the window number, so the strikes look irregular but
  // always fall on the same frames.
  const offset = 20 + ((Math.imul(window + 1, 2654435761) >>> 0) % (LIGHTNING_WINDOW - 40));
  return tick % LIGHTNING_WINDOW === offset;
}

/** How far mobs see, as a fraction of normal. */
export function sightIn(weather: WeatherState): number {
  return weather.kind === 'fog' ? 1 - (1 - FOG_SIGHT) * weather.strength : 1;
}

/** How fast mobs move, as a fraction of normal. */
export function paceIn(weather: WeatherState): number {
  return weather.kind === 'snow' ? 1 - (1 - SNOW_PACE) * weather.strength : 1;
}

/** True on the frames when rain keeps a fuse from burning. */
export function fuseHeldBy(weather: WeatherState, tick: number): boolean {
  const raining = isWet(weather.kind) && weather.strength >= RAIN_WET;
  return raining && tick % RAIN_FUSE_SKIP === 0;
}
