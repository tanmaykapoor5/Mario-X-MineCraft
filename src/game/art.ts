import * as Phaser from 'phaser';
import { loadWardrobe, styleOf, type HeroStyle } from './wardrobe.ts';
import { TILE } from '../sim/constants.ts';
import { Tile, type Grid } from '../sim/grid.ts';
import type { Theme } from '../sim/level.ts';

export type { Theme };

// All art is drawn in code onto canvas textures, so the game ships no image
// files. This is first-pass art; the full art pass comes in a later stage.

type Ctx = CanvasRenderingContext2D;

function px(ctx: Ctx, x: number, y: number, w: number, h: number, colour: string): void {
  ctx.fillStyle = colour;
  ctx.fillRect(x, y, w, h);
}

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) throw new Error(`Could not create texture "${key}"`);
  return tex;
}

// ------------------------------------------------------ finishing passes

const OUTLINE = [22, 18, 30] as const;

/**
 * Draw a dark one-pixel outline around the picture in each frame of a strip
 * of equal-sized frames. Outlines never cross from one frame into the next.
 */
function outlineFrames(ctx: Ctx, frameW: number, frameH: number, count: number): void {
  const img = ctx.getImageData(0, 0, frameW * count, frameH);
  const src = new Uint8ClampedArray(img.data);
  const w = frameW * count;
  const solid = (x: number, y: number, f: number): boolean =>
    x >= f * frameW && x < (f + 1) * frameW && y >= 0 && y < frameH && src[(y * w + x) * 4 + 3]! > 40;
  for (let f = 0; f < count; f++) {
    for (let y = 0; y < frameH; y++) {
      for (let x = f * frameW; x < (f + 1) * frameW; x++) {
        if (src[(y * w + x) * 4 + 3]! > 40) continue;
        if (!(solid(x - 1, y, f) || solid(x + 1, y, f) || solid(x, y - 1, f) || solid(x, y + 1, f))) continue;
        const i = (y * w + x) * 4;
        img.data[i] = OUTLINE[0];
        img.data[i + 1] = OUTLINE[1];
        img.data[i + 2] = OUTLINE[2];
        img.data[i + 3] = 255;
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/**
 * Tone a picture down: pull the colours toward grey a little and add fine
 * grain, so surfaces read as material and not as flat paint.
 */
function finish(ctx: Ctx, x0: number, y0: number, w: number, h: number, saturation: number, grain: number, seed = 1): void {
  const img = ctx.getImageData(x0, y0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      const r = d[i]!;
      const g = d[i + 1]!;
      const b = d[i + 2]!;
      const grey = 0.3 * r + 0.59 * g + 0.11 * b;
      // The same grain value is added to all three channels, so it changes
      // brightness and not hue.
      const n = Math.sin((x + seed * 17) * 12.9898 + (y + seed * 31) * 78.233) * 43758.5453;
      const noise = (n - Math.floor(n) - 0.5) * 2 * grain;
      d[i] = grey + (r - grey) * saturation + noise;
      d[i + 1] = grey + (g - grey) * saturation + noise;
      d[i + 2] = grey + (b - grey) * saturation + noise;
    }
  }
  ctx.putImageData(img, x0, y0);
}

function mixColour(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (shift: number): number => {
    const x = (pa >> shift) & 255;
    const y = (pb >> shift) & 255;
    return Math.round(x + (y - x) * t);
  };
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
}

// ---------------------------------------------------------------- tiles

/** Frame numbers in the tile texture. */
export const TileFrame = {
  GRASS: 0,
  DIRT: 1,
  BRICK: 2,
  BLOCK: 3,
  PLATFORM: 4,
  SOIL: 5,
  STONE: 6,
  CRATE: 7,
  PRIZE: 8,
  USED: 9,
  PIPE_TOP_L: 10,
  PIPE_TOP_R: 11,
  PIPE_L: 12,
  PIPE_R: 13,
  PIPEH_MOUTH_T: 14,
  PIPEH_MOUTH_B: 15,
  PIPEH_T: 16,
  PIPEH_B: 17,
  ROCK_TOP: 18,
  ROCK: 19,
  NIGHT_GRASS: 20,
  NIGHT_DIRT: 21,
  KEEP_TOP: 22,
  KEEP: 23,
  // Second versions of the ground tiles, mixed in so the ground does not repeat.
  GRASS_B: 24,
  DIRT_B: 25,
  NIGHT_GRASS_B: 26,
  NIGHT_DIRT_B: 27,
  SPIKE: 28,
  LAVA: 29,
  TNT: 30,
  LAVA_DEEP: 31,
  ORE: 32,
} as const;
const TILE_FRAMES = 33;
/** The tile shown in each hotbar slot: soil, stone, brick, crate, TNT. */
const SLOT_TILES = [5, 6, 2, 7, 30];

/** Which tile picture a grid cell shows, or -1 for none. */
export function tileFrameFor(grid: Grid, tx: number, ty: number, theme: Theme): number {
  switch (grid.get(tx, ty)) {
    case Tile.GROUND: {
      const buried = grid.get(tx, ty - 1) === Tile.GROUND;
      if (theme === 'cave') return buried ? TileFrame.ROCK : TileFrame.ROCK_TOP;
      if (theme === 'keep') return buried ? TileFrame.KEEP : TileFrame.KEEP_TOP;
      // A fixed scatter by position picks which version of the tile to show.
      const alt = ((tx * 7 + ty * 13 + ((tx * tx) % 5)) & 3) === 0 || (tx + ty * 3) % 5 === 1;
      if (theme === 'night') {
        if (buried) return alt ? TileFrame.NIGHT_DIRT_B : TileFrame.NIGHT_DIRT;
        return alt ? TileFrame.NIGHT_GRASS_B : TileFrame.NIGHT_GRASS;
      }
      if (buried) return alt ? TileFrame.DIRT_B : TileFrame.DIRT;
      return alt ? TileFrame.GRASS_B : TileFrame.GRASS;
    }
    case Tile.BRICK:
      return TileFrame.BRICK;
    case Tile.BLOCK:
      return TileFrame.BLOCK;
    case Tile.PLATFORM:
      return TileFrame.PLATFORM;
    case Tile.SOIL:
      return TileFrame.SOIL;
    case Tile.STONE:
      return TileFrame.STONE;
    case Tile.ORE:
      return TileFrame.ORE;
    case Tile.CRATE:
      return TileFrame.CRATE;
    case Tile.PRIZE:
      return TileFrame.PRIZE;
    case Tile.USED:
      return TileFrame.USED;
    case Tile.PIPE: {
      // Tubes are two tiles wide: count the run to the left to tell halves apart.
      let run = 0;
      while (grid.get(tx - 1 - run, ty) === Tile.PIPE) run++;
      const left = run % 2 === 0;
      const top = grid.get(tx, ty - 1) !== Tile.PIPE;
      if (top) return left ? TileFrame.PIPE_TOP_L : TileFrame.PIPE_TOP_R;
      return left ? TileFrame.PIPE_L : TileFrame.PIPE_R;
    }
    case Tile.PIPE_H: {
      let run = 0;
      while (grid.get(tx, ty - 1 - run) === Tile.PIPE_H) run++;
      const upper = run % 2 === 0;
      const mouth = grid.get(tx - 1, ty) !== Tile.PIPE_H;
      if (mouth) return upper ? TileFrame.PIPEH_MOUTH_T : TileFrame.PIPEH_MOUTH_B;
      return upper ? TileFrame.PIPEH_T : TileFrame.PIPEH_B;
    }
    case Tile.SPIKE:
      return TileFrame.SPIKE;
    case Tile.LAVA:
      // Only the top of a pool shows its glowing surface.
      return grid.get(tx, ty - 1) === Tile.LAVA ? TileFrame.LAVA_DEEP : TileFrame.LAVA;
    case Tile.TNT:
      return TileFrame.TNT;
    default:
      return -1; // empty, and coins (drawn as sprites)
  }
}

/** A representative colour for each tile, used for break particles. */
export function tileColours(id: number): [string, string] {
  switch (id) {
    case Tile.SOIL:
      return ['#b98a52', '#8a6236'];
    case Tile.STONE:
      return ['#8e97a8', '#6a7285'];
    case Tile.ORE:
      return ['#ffd23f', '#6a7285'];
    case Tile.CRATE:
      return ['#c98a3c', '#8a5a24'];
    case Tile.BRICK:
      return ['#a8553a', '#7d3c2a'];
    case Tile.TNT:
      return ['#b8342a', '#e8d9b0'];
    default:
      return ['#f4f7ff', '#9fb0d6'];
  }
}

interface GroundColours {
  dirt: string;
  dirtDark: string;
  dirtLight: string;
  turfShine: string;
  turf: string;
  turfEdge: string;
  turfDark: string;
}

const DAY_GROUND: GroundColours = {
  dirt: '#6f4e37',
  dirtDark: '#553a28',
  dirtLight: '#86644a',
  turfShine: '#a9d46c',
  turf: '#6aa64a',
  turfEdge: '#4a8236',
  turfDark: '#33622b',
};

const NIGHT_GROUND: GroundColours = {
  dirt: '#3d3759',
  dirtDark: '#2d2845',
  dirtLight: '#4f4870',
  turfShine: '#8fcfc0',
  turf: '#3f8d87',
  turfEdge: '#2c6a6b',
  turfDark: '#1f4f54',
};

/** Earth: bands of soil with stones set in it. `alt` draws the second version. */
function drawDirt(ctx: Ctx, ox: number, c: GroundColours = DAY_GROUND, alt = false): void {
  px(ctx, ox, 0, 16, 16, c.dirt);
  const flip = (x: number, w: number): number => (alt ? 16 - x - w : x);
  // Faint broken layers.
  for (const [x, y, w] of [[0, 5, 6], [9, 6, 7], [2, 11, 8], [12, 12, 4]] as const) px(ctx, ox + flip(x, w), y, w, 1, c.dirtDark);
  // Stones: a light top with a dark underside.
  for (const [x, y, w] of [[3, 2, 3], [11, 9, 2], [6, 13, 3], [13, 3, 2]] as const) {
    px(ctx, ox + flip(x, w), y, w, 1, c.dirtLight);
    px(ctx, ox + flip(x, w), y + 1, w, 1, c.dirtDark);
  }
  for (const [x, y] of [[8, 4], [1, 8], [14, 14], [5, 9], [10, 1]] as const) px(ctx, ox + flip(x, 1), y, 1, 1, c.dirtLight);
}

/** Turf over earth: blades of uneven length, with a shadow where they overhang. */
function drawGrass(ctx: Ctx, ox: number, c: GroundColours = DAY_GROUND, alt = false): void {
  drawDirt(ctx, ox, c, alt);
  const depths = [3, 4, 4, 3, 2, 3, 5, 4, 3, 3, 4, 5, 3, 2, 3, 4];
  for (let x = 0; x < 16; x++) {
    const d = depths[alt ? 15 - x : x]!;
    px(ctx, ox + x, 0, 1, d, c.turf);
    px(ctx, ox + x, 0, 1, 1, (x + (alt ? 1 : 0)) % 3 === 0 ? c.turf : c.turfShine);
    px(ctx, ox + x, d - 1, 1, 1, c.turfEdge);
    px(ctx, ox + x, d, 1, 1, c.turfDark);
    px(ctx, ox + x, d + 1, 1, 1, c.dirtDark);
  }
  for (const x of [2, 7, 12]) px(ctx, ox + (alt ? 15 - x : x), 1, 1, 1, c.turfEdge);
}

/** Dressed stone for the keep: big blocks, with a worn lighter cap on the top course. */
function drawKeepStone(ctx: Ctx, ox: number, top: boolean): void {
  px(ctx, ox, 0, 16, 16, '#3f3238');
  const rows: Array<[number, number[]]> = [[0, [0, 8]], [8, [-4, 4, 12]]];
  for (const [y, starts] of rows) {
    for (const st of starts) {
      const x0 = Math.max(0, st);
      const x1 = Math.min(16, st + 7);
      if (x1 <= x0) continue;
      px(ctx, ox + x0, y, x1 - x0, 7, '#7b6a6c');
      px(ctx, ox + x0, y, x1 - x0, 1, '#96858a');
      px(ctx, ox + x0, y + 6, x1 - x0, 1, '#5e4f54');
    }
  }
  for (const [x, y] of [[2, 3], [11, 4], [6, 11], [13, 12]] as const) px(ctx, ox + x, y, 2, 1, '#5e4f54');
  if (top) {
    px(ctx, ox, 0, 16, 1, '#d9cbc4');
    px(ctx, ox, 1, 16, 2, '#b3a39f');
    px(ctx, ox, 3, 16, 1, '#5e4f54');
  }
}

function drawBrick(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#2b2022'); // mortar
  const face = '#a8553a';
  const hi = '#c4704f';
  const lo = '#7d3c2a';
  const rows: Array<[number, number[]]> = [[0, [0, 8]], [4, [-4, 4, 12]], [8, [0, 8]], [12, [-4, 4, 12]]];
  for (const [y, starts] of rows) {
    for (const s of starts) {
      const x0 = Math.max(0, s);
      const x1 = Math.min(16, s + 7);
      if (x1 <= x0) continue;
      px(ctx, ox + x0, y, x1 - x0, 3, face);
      px(ctx, ox + x0, y, x1 - x0, 1, hi);
      px(ctx, ox + x0, y + 2, x1 - x0, 1, lo);
    }
  }
}

function drawBlock(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#5d6f93');
  px(ctx, ox, 0, 16, 1, '#a9bbdc');
  px(ctx, ox, 0, 1, 16, '#a9bbdc');
  px(ctx, ox, 15, 16, 1, '#2c3554');
  px(ctx, ox + 15, 0, 1, 16, '#2c3554');
  px(ctx, ox + 1, 1, 14, 1, '#8195bd');
  px(ctx, ox + 1, 14, 14, 1, '#44527a');
  for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]] as const) {
    px(ctx, ox + x, y, 1, 1, '#2c3554');
    px(ctx, ox + x, y - 1, 1, 1, '#a9bbdc');
  }
}

function drawPlatform(ctx: Ctx, ox: number): void {
  ctx.clearRect(ox, 0, 16, 16);
  px(ctx, ox, 0, 16, 1, '#f6d58a');
  px(ctx, ox, 1, 16, 3, '#d9a14a');
  px(ctx, ox, 4, 16, 1, '#8a5a24');
  px(ctx, ox + 7, 1, 1, 3, '#b07c30'); // plank seam
  px(ctx, ox + 15, 1, 1, 3, '#b07c30');
  // Support struts.
  px(ctx, ox + 2, 5, 2, 3, '#6d4318');
  px(ctx, ox + 12, 5, 2, 3, '#6d4318');
}

function drawSoil(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#b98a52');
  px(ctx, ox, 0, 16, 1, '#d8ad74');
  px(ctx, ox, 0, 1, 16, '#d8ad74');
  px(ctx, ox, 15, 16, 1, '#8a6236');
  px(ctx, ox + 15, 0, 1, 16, '#8a6236');
  for (const [x, y] of [[3, 3], [9, 2], [12, 6], [5, 8], [10, 11], [3, 12], [13, 13], [7, 5]] as const) {
    px(ctx, ox + x, y, 2, 1, '#8a6236');
    px(ctx, ox + x, y + 1, 1, 1, '#8a6236');
  }
  for (const [x, y] of [[6, 2], [2, 7], [11, 8], [8, 13]] as const) px(ctx, ox + x, y, 1, 1, '#ecc891');
}

function drawStone(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#8e97a8');
  px(ctx, ox, 0, 16, 1, '#b9c1d0');
  px(ctx, ox, 0, 1, 16, '#b9c1d0');
  px(ctx, ox, 15, 16, 1, '#5b6377');
  px(ctx, ox + 15, 0, 1, 16, '#5b6377');
  // Cracks.
  for (const [x, y, w, h] of [[3, 4, 4, 1], [6, 5, 1, 3], [7, 8, 4, 1], [10, 9, 1, 3], [2, 11, 3, 1], [11, 3, 3, 1]] as const) {
    px(ctx, ox + x, y, w, h, '#6a7285');
  }
  for (const [x, y] of [[4, 3], [8, 7], [12, 2]] as const) px(ctx, ox + x, y, 2, 1, '#aab3c4');
}

/** Ore: dark rock shot through with gold, so it reads as worth digging at a glance. */
function drawOre(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#5d6577');
  px(ctx, ox, 0, 16, 1, '#8b93a6');
  px(ctx, ox, 0, 1, 16, '#8b93a6');
  px(ctx, ox, 15, 16, 1, '#3a4152');
  px(ctx, ox + 15, 0, 1, 16, '#3a4152');
  for (const [x, y, w, h] of [[4, 6, 3, 1], [9, 4, 1, 3], [11, 11, 3, 1], [3, 12, 1, 2]] as const) px(ctx, ox + x, y, w, h, '#454c5e');
  // Nuggets, each with a bright corner.
  for (const [x, y, w, h] of [[3, 3, 3, 2], [10, 2, 2, 2], [6, 8, 4, 3], [12, 7, 2, 2], [2, 9, 2, 2], [10, 12, 3, 2]] as const) {
    px(ctx, ox + x, y, w, h, '#e0a400');
    px(ctx, ox + x, y, w, 1, '#ffd23f');
    px(ctx, ox + x, y, 1, 1, '#fff6d8');
  }
}

function drawCrate(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#8a5a24');
  px(ctx, ox + 2, 2, 12, 12, '#c98a3c');
  px(ctx, ox + 2, 2, 12, 1, '#e8b866');
  px(ctx, ox + 2, 13, 12, 1, '#a66c2a');
  // Diagonal brace.
  for (let i = 0; i < 12; i++) px(ctx, ox + 2 + i, 13 - i, 1, 1, '#8a5a24');
  for (let i = 0; i < 11; i++) px(ctx, ox + 3 + i, 13 - i, 1, 1, '#a66c2a');
  px(ctx, ox, 0, 16, 1, '#b07c30');
  px(ctx, ox, 0, 1, 16, '#b07c30');
  px(ctx, ox, 15, 16, 1, '#5e3b14');
  px(ctx, ox + 15, 0, 1, 16, '#5e3b14');
  for (const [x, y] of [[1, 1], [14, 1], [1, 14], [14, 14]] as const) px(ctx, ox + x, y, 1, 1, '#f6d58a');
}

function drawPrize(ctx: Ctx, ox: number, used: boolean): void {
  const face = used ? '#8d7b6a' : '#d9a52a';
  const hi = used ? '#a8978a' : '#f2d886';
  const lo = used ? '#5f5146' : '#8f6612';
  px(ctx, ox, 0, 16, 16, face);
  px(ctx, ox, 0, 16, 1, hi);
  px(ctx, ox, 0, 1, 16, hi);
  px(ctx, ox, 15, 16, 1, lo);
  px(ctx, ox + 15, 0, 1, 16, lo);
  for (const [x, y] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) px(ctx, ox + x, y, 1, 1, lo);
  if (used) return;
  // A four-point sparkle.
  px(ctx, ox + 7, 3, 2, 10, '#fff6d8');
  px(ctx, ox + 3, 7, 10, 2, '#fff6d8');
  px(ctx, ox + 6, 6, 4, 4, '#fff6d8');
  px(ctx, ox + 7, 13, 2, 1, lo);
  px(ctx, ox + 13, 7, 1, 2, lo);
}

// Weathered iron with a blue-green patina.
const TUBE = { edge: '#12242a', hi: '#a8d2cc', light: '#5f9f9a', mid: '#3d7a79', dark: '#27565a' };

/**
 * One half of a tube, drawn as if upright. `left` picks the half; `lip`
 * draws the wider rim at the mouth.
 */
function tubeHalf(ctx: Ctx, ox: number, oy: number, left: boolean, lip: boolean): void {
  ctx.clearRect(ox, oy, 16, 16);
  const inset = lip ? 0 : 1;
  for (let y = 0; y < 16; y++) {
    for (let x = inset; x < 16; x++) {
      // `d` runs 0 at the tube's outer edge to 15 at its centre line.
      const d = x;
      let c = TUBE.mid;
      if (left) {
        if (d === inset) c = TUBE.edge;
        else if (d <= inset + 2) c = TUBE.hi;
        else if (d <= inset + 5) c = TUBE.light;
      } else {
        if (d === inset) c = TUBE.edge;
        else if (d <= inset + 3) c = TUBE.dark;
      }
      px(ctx, left ? ox + x : ox + 15 - x, oy + y, 1, 1, c);
    }
  }
  if (lip) {
    // The rim: a dark outline top and bottom with a bright upper edge.
    px(ctx, ox, oy, 16, 1, TUBE.edge);
    px(ctx, ox + (left ? 1 : 0), oy + 1, 15, 1, TUBE.hi);
    px(ctx, ox, oy + 15, 16, 1, TUBE.edge);
  }
}

/** Draw an upright tube tile, then copy it turned a quarter-turn for the sideways one. */
function drawTubes(ctx: Ctx): void {
  tubeHalf(ctx, TileFrame.PIPE_TOP_L * TILE, 0, true, true);
  tubeHalf(ctx, TileFrame.PIPE_TOP_R * TILE, 0, false, true);
  tubeHalf(ctx, TileFrame.PIPE_L * TILE, 0, true, false);
  tubeHalf(ctx, TileFrame.PIPE_R * TILE, 0, false, false);

  // Sideways: the mouth faces left. Turning the upright art a quarter-turn
  // anticlockwise sends its top to the left; the upright right half becomes
  // the upper row.
  const turn = (from: number, to: number): void => {
    const src = ctx.getImageData(from * TILE, 0, 16, 16);
    const dst = ctx.createImageData(16, 16);
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const si = (y * 16 + x) * 4;
        // (x, y) -> (y, 15 - x)
        const di = ((15 - x) * 16 + y) * 4;
        for (let k = 0; k < 4; k++) dst.data[di + k] = src.data[si + k]!;
      }
    }
    ctx.putImageData(dst, to * TILE, 0);
  };
  turn(TileFrame.PIPE_TOP_R, TileFrame.PIPEH_MOUTH_T);
  turn(TileFrame.PIPE_TOP_L, TileFrame.PIPEH_MOUTH_B);
  turn(TileFrame.PIPE_R, TileFrame.PIPEH_T);
  turn(TileFrame.PIPE_L, TileFrame.PIPEH_B);
}

function drawRock(ctx: Ctx, ox: number, top: boolean): void {
  px(ctx, ox, 0, 16, 16, '#4c4668');
  for (const [x, y, w] of [[2, 6, 3], [9, 4, 2], [12, 10, 3], [4, 12, 2], [7, 14, 3], [0, 9, 2]] as const) px(ctx, ox + x, y, w, 1, '#3a3552');
  for (const [x, y, w] of [[5, 3, 2], [13, 6, 2], [1, 13, 2], [8, 9, 2]] as const) px(ctx, ox + x, y, w, 1, '#625b84');
  if (!top) return;
  px(ctx, ox, 0, 16, 1, '#a69fca');
  px(ctx, ox, 1, 16, 2, '#7d76a3');
  for (const x of [1, 2, 6, 7, 11, 12, 13]) px(ctx, ox + x, 3, 1, 1, '#7d76a3');
}

function drawSpikes(ctx: Ctx, ox: number): void {
  ctx.clearRect(ox, 0, 16, 16);
  // Four iron points on a base plate.
  px(ctx, ox, 14, 16, 2, '#3b4254');
  for (let i = 0; i < 4; i++) {
    const x = ox + i * 4;
    px(ctx, x, 12, 4, 2, '#7d889f');
    px(ctx, x + 1, 9, 2, 3, '#9aa6c4');
    px(ctx, x + 1, 7, 2, 2, '#c9d3e6');
    px(ctx, x + 1, 6, 1, 1, '#ffffff');
    px(ctx, x + 3, 10, 1, 4, '#5a6478');
  }
}

function drawLava(ctx: Ctx, ox: number, surface: boolean): void {
  px(ctx, ox, 0, 16, 16, '#c8412b');
  for (const [x, y, w] of [[1, 5, 4], [8, 8, 5], [3, 12, 3], [11, 13, 4], [6, 3, 3]] as const) px(ctx, ox + x, y, w, 2, '#e8702f');
  for (const [x, y, w] of [[2, 6, 2], [9, 9, 3], [12, 14, 2]] as const) px(ctx, ox + x, y, w, 1, '#ffb347');
  if (!surface) return;
  // A bright, uneven skin on top.
  px(ctx, ox, 0, 16, 2, '#ffd23f');
  px(ctx, ox, 2, 16, 1, '#ff8b3c');
  for (const x of [1, 2, 6, 7, 11, 12, 13]) px(ctx, ox + x, 0, 1, 1, '#fff6d8');
  for (const x of [4, 9, 15]) px(ctx, ox + x, 2, 1, 2, '#ffd23f');
}

function drawTnt(ctx: Ctx, ox: number): void {
  px(ctx, ox, 0, 16, 16, '#b8342a');
  px(ctx, ox, 0, 16, 1, '#d9574a');
  px(ctx, ox, 0, 1, 16, '#d9574a');
  px(ctx, ox, 15, 16, 1, '#7a1f18');
  px(ctx, ox + 15, 0, 1, 16, '#7a1f18');
  for (const x of [4, 8, 12]) px(ctx, ox + x, 1, 1, 14, '#8f271f'); // the sticks
  // A pale band with dark marks, and a fuse on top.
  px(ctx, ox, 5, 16, 6, '#e8d9b0');
  px(ctx, ox, 5, 16, 1, '#f6ecd0');
  px(ctx, ox, 10, 16, 1, '#b8a67a');
  for (const [x, w] of [[2, 3], [7, 2], [11, 3]] as const) px(ctx, ox + x, 7, w, 2, '#2e140f');
  px(ctx, ox + 7, 0, 2, 2, '#2e140f');
}

function makeTiles(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'tiles', TILE * TILE_FRAMES, TILE);
  const ctx = tex.getContext();
  drawGrass(ctx, TileFrame.GRASS * TILE);
  drawDirt(ctx, TileFrame.DIRT * TILE);
  drawBrick(ctx, TileFrame.BRICK * TILE);
  drawBlock(ctx, TileFrame.BLOCK * TILE);
  drawPlatform(ctx, TileFrame.PLATFORM * TILE);
  drawSoil(ctx, TileFrame.SOIL * TILE);
  drawStone(ctx, TileFrame.STONE * TILE);
  drawCrate(ctx, TileFrame.CRATE * TILE);
  drawPrize(ctx, TileFrame.PRIZE * TILE, false);
  drawPrize(ctx, TileFrame.USED * TILE, true);
  drawTubes(ctx);
  drawRock(ctx, TileFrame.ROCK_TOP * TILE, true);
  drawRock(ctx, TileFrame.ROCK * TILE, false);
  drawGrass(ctx, TileFrame.NIGHT_GRASS * TILE, NIGHT_GROUND);
  drawDirt(ctx, TileFrame.NIGHT_DIRT * TILE, NIGHT_GROUND);
  drawKeepStone(ctx, TileFrame.KEEP_TOP * TILE, true);
  drawKeepStone(ctx, TileFrame.KEEP * TILE, false);
  drawGrass(ctx, TileFrame.GRASS_B * TILE, DAY_GROUND, true);
  drawDirt(ctx, TileFrame.DIRT_B * TILE, DAY_GROUND, true);
  drawGrass(ctx, TileFrame.NIGHT_GRASS_B * TILE, NIGHT_GROUND, true);
  drawDirt(ctx, TileFrame.NIGHT_DIRT_B * TILE, NIGHT_GROUND, true);
  drawSpikes(ctx, TileFrame.SPIKE * TILE);
  drawLava(ctx, TileFrame.LAVA * TILE, true);
  drawTnt(ctx, TileFrame.TNT * TILE);
  drawLava(ctx, TileFrame.LAVA_DEEP * TILE, false);
  drawOre(ctx, TileFrame.ORE * TILE);
  // Tone every tile down and give it grain. Each tile gets its own grain
  // pattern, so neighbours do not look stamped from one mould.
  for (let i = 0; i < TILE_FRAMES; i++) finish(ctx, i * TILE, 0, TILE, TILE, 0.78, 7, i + 1);
  // Named frames so single tiles can also be shown as sprites.
  for (let i = 0; i < TILE_FRAMES; i++) tex.add(`t${i}`, 0, i * TILE, 0, TILE, TILE);
  tex.refresh();

  // Half-size copies of the blocks that can be carried, for the hotbar.
  const slots = canvasTexture(scene, 'slots', SLOT_TILES.length * 8, 8);
  const sctx = slots.getContext();
  sctx.imageSmoothingEnabled = false;
  SLOT_TILES.forEach((frame, i) => {
    sctx.drawImage(tex.canvas, frame * TILE, 0, TILE, TILE, i * 8, 0, 8, 8);
    slots.add(`s${i}`, 0, i * 8, 0, 8, 8);
  });
  slots.refresh();
}

// ------------------------------------------------------- level objects

export const COIN_FRAMES = 4;

function makeCoin(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'coin', 16 * COIN_FRAMES, 16);
  const ctx = tex.getContext();
  const widths = [10, 8, 4, 8];
  widths.forEach((w, i) => {
    const ox = i * 16 + 8 - w / 2;
    px(ctx, ox + 1, 2, w - 2, 12, '#b37a00');
    px(ctx, ox, 4, w, 8, '#b37a00');
    px(ctx, ox + 1, 3, w - 2, 10, '#ffd23f');
    if (w > 4) {
      px(ctx, ox + 2, 4, 1, 7, '#fff2a8');
      px(ctx, ox + w / 2, 5, 1, 6, '#e0a400');
    } else {
      px(ctx, ox + 1, 4, 1, 8, '#fff2a8');
    }
    tex.add(`c${i}`, 0, i * 16, 0, 16, 16);
  });
  finish(ctx, 0, 0, 16 * COIN_FRAMES, 16, 0.85, 3);
  tex.refresh();
}

/** Small overlays: mining cracks and the build cursor. */
export const FxFrame = { CRACK1: 0, CRACK2: 1, CRACK3: 2, CURSOR_MINE: 3, CURSOR_PLACE: 4, CURSOR_BLOCKED: 5 } as const;

function makeFx(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'fx', 16 * 6, 16);
  const ctx = tex.getContext();
  const crack = '#1b1f33';
  const stages: Array<Array<[number, number, number, number]>> = [
    [[7, 5, 2, 1], [8, 6, 1, 3], [6, 8, 2, 1]],
    [[5, 3, 1, 2], [9, 9, 3, 1], [11, 10, 1, 2], [4, 9, 2, 1], [3, 10, 1, 2]],
    [[2, 2, 3, 1], [10, 3, 3, 1], [12, 4, 1, 2], [6, 11, 1, 3], [12, 12, 2, 1], [2, 12, 1, 2]],
  ];
  for (let s = 0; s < 3; s++) {
    for (let k = 0; k <= s; k++) {
      for (const [x, y, w, h] of stages[k]!) px(ctx, s * 16 + x, y, w, h, crack);
    }
  }
  const corners = (ox: number, colour: string): void => {
    for (const [x, y] of [[0, 0], [11, 0], [0, 15], [11, 15]] as const) px(ctx, ox + x, y, 5, 1, colour);
    for (const [x, y] of [[0, 0], [15, 0], [0, 11], [15, 11]] as const) px(ctx, ox + x, y, 1, 5, colour);
  };
  corners(FxFrame.CURSOR_MINE * 16, '#ffffff');
  ctx.fillStyle = 'rgba(141, 245, 181, 0.35)';
  ctx.fillRect(FxFrame.CURSOR_PLACE * 16 + 1, 1, 14, 14);
  corners(FxFrame.CURSOR_PLACE * 16, '#8df5b5');
  corners(FxFrame.CURSOR_BLOCKED * 16, '#ff6b6b');
  for (let i = 0; i < 6; i++) tex.add(`f${i}`, 0, i * 16, 0, 16, 16);
  tex.refresh();
}

function makeObjects(scene: Phaser.Scene): void {
  // Checkpoint lantern: two frames, unlit and lit.
  const cp = canvasTexture(scene, 'checkpoint', 32, 32);
  let ctx = cp.getContext();
  for (let i = 0; i < 2; i++) {
    const ox = i * 16;
    const lit = i === 1;
    px(ctx, ox + 7, 11, 2, 21, '#6d4318');
    px(ctx, ox + 8, 11, 1, 21, '#4a2c0e');
    px(ctx, ox + 5, 30, 6, 2, '#4a2c0e');
    px(ctx, ox + 3, 1, 10, 11, '#2c3554');
    px(ctx, ox + 6, 0, 4, 1, '#2c3554');
    px(ctx, ox + 5, 3, 6, 7, lit ? '#ffe066' : '#56617f');
    px(ctx, ox + 6, 4, 2, 3, lit ? '#fffbe0' : '#7482a6');
    if (lit) px(ctx, ox + 7, 6, 2, 3, '#ff9f1c');
    cp.add(`cp${i}`, 0, ox, 0, 16, 32);
  }
  cp.refresh();

  // Flag: a pole segment, the cap, and the banner, as three textures.
  const pole = canvasTexture(scene, 'flag-pole', 16, 16);
  ctx = pole.getContext();
  px(ctx, 7, 0, 2, 16, '#e6ecfa');
  px(ctx, 9, 0, 1, 16, '#9aa6c4');
  pole.refresh();

  const cap = canvasTexture(scene, 'flag-cap', 16, 16);
  ctx = cap.getContext();
  px(ctx, 7, 6, 2, 10, '#e6ecfa');
  px(ctx, 9, 6, 1, 10, '#9aa6c4');
  px(ctx, 5, 1, 6, 6, '#ffc933');
  px(ctx, 6, 0, 4, 8, '#ffc933');
  px(ctx, 6, 2, 2, 2, '#fff2a8');
  cap.refresh();

  const banner = canvasTexture(scene, 'flag-banner', 16, 12);
  ctx = banner.getContext();
  for (let r = 0; r < 12; r++) {
    const len = Math.round(14 - Math.abs(r - 5.5) * 2.2);
    px(ctx, 0, r, len, 1, r < 6 ? '#35cf8a' : '#1e9e6c');
  }
  px(ctx, 0, 0, 1, 12, '#8df5b5');
  banner.refresh();

  // Moving platform: one 16 px slice, repeated along its length.
  const mover = canvasTexture(scene, 'mover', 16, 6);
  ctx = mover.getContext();
  px(ctx, 0, 0, 16, 1, '#f4f7ff');
  px(ctx, 0, 1, 16, 3, '#9fb0d6');
  px(ctx, 0, 4, 16, 1, '#5d6f93');
  px(ctx, 0, 5, 16, 1, '#2c3554');
  px(ctx, 3, 2, 1, 1, '#2c3554');
  px(ctx, 12, 2, 1, 1, '#2c3554');
  px(ctx, 0, 1, 1, 4, '#5d6f93');
  mover.refresh();

  // HUD icons, 10 x 10 each.
  const icons = canvasTexture(scene, 'icons', 70, 10);
  ctx = icons.getContext();
  const heartRows = ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....'];
  const heart = (ox: number, fill: string, shine: string | null): void => {
    heartRows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) if (row[x] === '#') px(ctx, ox + x, y + 1, 1, 1, fill);
    });
    if (shine) px(ctx, ox + 1, 2, 2, 1, shine);
  };
  heart(0, '#ff5d6c', '#ffc2c8');
  icons.add('heart', 0, 0, 0, 10, 10);
  px(ctx, 12, 1, 6, 8, '#b37a00');
  px(ctx, 11, 2, 8, 6, '#b37a00');
  px(ctx, 12, 2, 6, 6, '#ffd23f');
  px(ctx, 13, 3, 1, 4, '#fff2a8');
  icons.add('coin', 0, 10, 0, 10, 10);
  px(ctx, 20, 1, 9, 9, '#8a5a24');
  px(ctx, 21, 2, 7, 7, '#c98a3c');
  for (let i = 0; i < 7; i++) px(ctx, 21 + i, 8 - i, 1, 1, '#8a5a24');
  px(ctx, 21, 2, 7, 1, '#e8b866');
  icons.add('crate', 0, 20, 0, 10, 10);
  heart(30, '#3a4466', null);
  icons.add('heart-empty', 0, 30, 0, 10, 10);
  heart(40, '#ffc933', '#fff2a8');
  icons.add('heart-gold', 0, 40, 0, 10, 10);
  // The hero's face, for the lives counter.
  px(ctx, 51, 1, 8, 2, CAP);
  px(ctx, 57, 3, 3, 1, CAP_DARK);
  px(ctx, 51, 3, 7, 5, SKIN);
  px(ctx, 51, 3, 2, 3, CAP_DARK);
  px(ctx, 55, 4, 1, 2, EYE);
  px(ctx, 51, 8, 7, 1, SKIN_SHADE);
  icons.add('head', 0, 50, 0, 10, 10);
  // A spark, for blaster shots.
  px(ctx, 64, 1, 2, 8, '#7ff3ff');
  px(ctx, 61, 4, 8, 2, '#7ff3ff');
  px(ctx, 64, 4, 2, 2, '#ffffff');
  icons.add('ammo', 0, 60, 0, 10, 10);
  icons.refresh();

  // A small flame, for the flame gun's meter.
  const fl = canvasTexture(scene, 'icon-flame', 10, 10);
  ctx = fl.getContext();
  for (const [x, y, w, h] of [[4, 0, 2, 2], [3, 2, 4, 2], [2, 4, 6, 4], [3, 8, 4, 2]] as const) px(ctx, x, y, w, h, '#ff8b3c');
  for (const [x, y, w, h] of [[4, 3, 2, 2], [3, 5, 4, 3], [4, 8, 2, 1]] as const) px(ctx, x, y, w, h, '#ffd23f');
  px(ctx, 4, 6, 2, 2, '#fff6d8');
  fl.refresh();
}

// ----------------------------------------------------------------- hero

export const HERO_FRAMES = ['idle', 'run1', 'run2', 'run3', 'jump', 'fall', 'skid'] as const;
export type HeroFrame = (typeof HERO_FRAMES)[number];
export const HERO_SIZE = 16;
/** Where the hitbox sits inside the 16x16 hero picture. */
export const HERO_OFFSET_X = 2;
export const HERO_OFFSET_Y = 1;

// The hero's own colours come from the wardrobe (HeroStyle). These are the
// classic ones, still used for the little head on the HUD and the life pickup.
const SKIN = '#e8b890';
const SKIN_SHADE = '#c48f6a';
const CAP = '#2f7f78';
const CAP_DARK = '#1d524f';
const EYE = '#16141f';
const GUN = '#3b3f4f';
const GUN_TIP = '#ff8b3c';

interface Pose {
  /** Whole body shifted down by this many pixels (crouch into landing, etc.). */
  bob: number;
  /** Each leg: x, top y, height. Drawn with a shoe on the last row. */
  legs: Array<[number, number, number]>;
  /** Arm: x, y, w, h. */
  arm: [number, number, number, number];
}

const POSES: Record<HeroFrame, Pose> = {
  idle: { bob: 0, legs: [[5, 13, 3], [9, 13, 3]], arm: [7, 9, 2, 3] },
  run1: { bob: 0, legs: [[3, 12, 3], [10, 13, 3]], arm: [9, 9, 3, 2] },
  run2: { bob: -1, legs: [[6, 14, 3], [8, 14, 3]], arm: [7, 9, 2, 3] },
  run3: { bob: 0, legs: [[10, 12, 3], [4, 13, 3]], arm: [4, 9, 3, 2] },
  jump: { bob: 0, legs: [[3, 12, 3], [10, 11, 3]], arm: [11, 5, 2, 4] },
  fall: { bob: 0, legs: [[4, 13, 3], [10, 13, 3]], arm: [11, 7, 2, 3] },
  skid: { bob: 0, legs: [[7, 13, 3], [11, 12, 3]], arm: [3, 9, 3, 2] },
};

/** Metal for the two plate armours: base, highlight, shade, belt. */
const PLATE: Record<'iron' | 'gold', [string, string, string, string]> = {
  iron: ['#aeb6c4', '#dfe5ee', '#7d8696', '#4b5262'],
  gold: ['#f2c230', '#ffe58a', '#b8891a', '#7a5a12'],
};

/**
 * The hat, drawn over the top of the head. `y0` is its top row. The small
 * hero's hat is 8 wide and 2 tall, the grown hero's 10 wide and 3 tall; the
 * row under it is the brim.
 */
function drawHat(ctx: Ctx, ox: number, y0: number, big: boolean, s: HeroStyle): void {
  const X = ox + (big ? 3 : 4);
  const W = big ? 10 : 8;
  const H = big ? 3 : 2;
  const brim = y0 + H;
  switch (s.hat) {
    case 'cap':
      px(ctx, X, y0, W, H, s.accent);
      px(ctx, X, y0, W, 1, s.accentLight);
      px(ctx, ox + 10, brim, big ? 5 : 4, 1, s.accentDark); // the peak, pointing forward
      break;
    case 'helmet':
      px(ctx, X, y0, W, H, '#8f97a6');
      px(ctx, X, y0, W, 1, '#c3cad6');
      px(ctx, X - 1, brim, W + 2, 1, '#5d6472');
      px(ctx, X + W - 3, y0 + H - 1, 2, 1, '#ffe066'); // the lamp
      break;
    case 'straw':
      px(ctx, X + 1, y0, W - 2, H, '#d9b56a');
      px(ctx, X + 1, y0, W - 2, 1, '#ecd08f');
      px(ctx, X + 1, y0 + H - 1, W - 2, 1, '#8a5a2b');
      px(ctx, X - 2, brim, W + 4, 1, '#c49a4a');
      break;
    case 'hood':
      px(ctx, X, y0, W, H, s.accent);
      px(ctx, X, y0, W, 1, s.accentLight);
      px(ctx, ox + 4, brim, 2, big ? 6 : 4, s.accentDark); // down over the back of the head
      break;
    case 'bowler':
      px(ctx, X + 1, y0, W - 2, H, '#22242e');
      px(ctx, X + 2, y0, W - 4, 1, '#3d4050');
      px(ctx, X + 1, y0 + H - 1, W - 2, 1, '#b23a48');
      px(ctx, X - 1, brim, W + 2, 1, '#22242e');
      break;
    case 'wizard':
      for (let r = 0; r < H; r++) {
        const inset = H - r;
        px(ctx, X + inset, y0 + r, W - inset * 2, 1, '#5b3fa0');
        px(ctx, X + inset, y0 + r, 1, 1, '#7d5fc4');
      }
      px(ctx, X + W / 2, y0 + H - 1, 1, 1, '#ffe066'); // a star
      px(ctx, X - 1, brim, W + 2, 1, '#3c2870');
      break;
    case 'crown': {
      const band = big ? 2 : 1;
      px(ctx, X, y0 + H - band, W, band, '#f2c230');
      const point = big ? 2 : 1;
      px(ctx, X, y0, point, H - band, '#f2c230');
      px(ctx, X + W / 2 - 1, y0, 2, H - band, '#ffe58a');
      px(ctx, X + W - point, y0, point, H - band, '#f2c230');
      px(ctx, X + W / 2 - 1, y0 + H - 1, 2, 1, '#d9534a'); // a jewel
      break;
    }
  }
}

/** Armour over the shirt. `x`, `y`, `w` are the body's box; the last row is the belt. */
function drawArmour(ctx: Ctx, x: number, y: number, w: number, rows: number, s: HeroStyle): void {
  if (s.armour === 'none') return;
  const belt = Math.max(1, Math.round(rows / 5));
  const h = rows - belt;
  if (s.armour === 'leather') {
    px(ctx, x + 1, y, w - 2, h, '#7a5230');
    px(ctx, x + 1, y, 1, h, '#5a3a20');
    px(ctx, x + w - 3, y + 1, 1, 1, '#c9a26a');
    px(ctx, x + w - 3, y + h - 2, 1, 1, '#c9a26a');
    px(ctx, x, y + h, w, belt, '#3a2a1e');
    return;
  }
  const [base, light, shade, strap] = PLATE[s.armour];
  px(ctx, x, y, w, h, base);
  px(ctx, x, y, Math.max(1, Math.round(w / 6)), h, shade);
  px(ctx, x + Math.floor(w / 3), y, Math.ceil(w / 2), Math.max(1, Math.round(h / 4)), light);
  px(ctx, x + Math.floor(w / 3), y + Math.floor(h / 2), Math.ceil(w / 2), 1, shade);
  px(ctx, x, y + h, w, belt, strap);
}

function drawHero(ctx: Ctx, ox: number, oy: number, pose: Pose, s: HeroStyle): void {
  const b = pose.bob;
  // Legs first so the body overlaps them.
  for (const [x, y, h] of pose.legs) {
    const top = Math.min(y + b, 15);
    const height = Math.min(h, 16 - top);
    px(ctx, ox + x, oy + top, 2, height, s.legs);
    px(ctx, ox + x, oy + top + height - 1, 3, 1, s.shoe);
  }
  // Body.
  px(ctx, ox + 5, oy + 8 + b, 6, 5, s.shirt);
  px(ctx, ox + 5, oy + 12 + b, 6, 1, s.shirtDark);
  px(ctx, ox + 5, oy + 8 + b, 1, 5, s.shirtDark);
  drawArmour(ctx, ox + 5, oy + 8 + b, 6, 5, s);
  // Head.
  px(ctx, ox + 4, oy + 3 + b, 8, 5, s.skin);
  px(ctx, ox + 4, oy + 7 + b, 8, 1, s.skinShade);
  px(ctx, ox + 4, oy + 3 + b, 2, 3, s.hair); // hair at the back
  drawHat(ctx, ox, oy + 1 + b, false, s);
  // Eye.
  px(ctx, ox + 9, oy + 4 + b, 1, 2, EYE);
  // Arm on top, holding the flame gun.
  const [ax, ay, aw, ah] = pose.arm;
  px(ctx, ox + ax, oy + ay + b, aw, ah, s.shirtDark);
  if (s.armour === 'iron' || s.armour === 'gold') px(ctx, ox + ax, oy + ay + b, aw, 1, PLATE[s.armour][2]);
  px(ctx, ox + ax + aw - 1, oy + ay + ah - 1 + b, 1, 1, s.skin);
  px(ctx, ox + ax + aw - 1, oy + ay + b, 4, 2, GUN);
  px(ctx, ox + ax + aw + 2, oy + ay + b, 1, 1, GUN_TIP);
}

/** The grown hero: the same figure, a tile taller, in a 16 x 32 picture. */
function drawHeroBig(ctx: Ctx, ox: number, pose: Pose, s: HeroStyle): void {
  const b = pose.bob * 2;
  for (const [x, y] of pose.legs) {
    const top = Math.min(28, 22 + (y - 13) * 2 + b);
    px(ctx, ox + x, top, 3, 32 - top, s.legs);
    px(ctx, ox + x, 29, 4, 3, s.shoe);
  }
  // Body.
  px(ctx, ox + 4, 13 + b, 8, 10, s.shirt);
  px(ctx, ox + 4, 13 + b, 2, 10, s.shirtDark);
  px(ctx, ox + 9, 14 + b, 2, 6, s.shirtLight);
  px(ctx, ox + 4, 21 + b, 8, 1, '#3a2a1e');
  px(ctx, ox + 4, 22 + b, 8, 1, s.shirtDark);
  drawArmour(ctx, ox + 4, 13 + b, 8, 10, s);
  // Head.
  px(ctx, ox + 4, 5 + b, 8, 7, s.skin);
  px(ctx, ox + 4, 11 + b, 8, 2, s.skinShade);
  px(ctx, ox + 4, 5 + b, 2, 4, s.hair);
  drawHat(ctx, ox, 2 + b, true, s);
  px(ctx, ox + 9, 7 + b, 1, 2, EYE);
  // Arm and gun.
  const [ax, ay, aw, ah] = pose.arm;
  const top = 14 + (ay - 8) * 2 + b;
  px(ctx, ox + ax, top, aw + 1, ah * 2, s.shirtDark);
  if (s.armour === 'iron' || s.armour === 'gold') px(ctx, ox + ax, top, aw + 1, 2, PLATE[s.armour][2]);
  px(ctx, ox + ax + aw, top + ah * 2 - 2, 1, 2, s.skin);
  // Held in close when the arm is far forward, so the gun stays inside the picture.
  const gun = Math.min(ax + aw, HERO_SIZE - 6);
  px(ctx, ox + gun, top + ah * 2 - 4, 5, 3, GUN);
  px(ctx, ox + gun + 4, top + ah * 2 - 3, 1, 1, GUN_TIP);
}

/** Draws one pose with everything outside its own frame cut off, so no pose can mark its neighbour. */
function inFrame(ctx: Ctx, x: number, h: number, draw: () => void): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, 0, HERO_SIZE, h);
  ctx.clip();
  draw();
  ctx.restore();
}

/**
 * Draws the hero, small and grown, in the given style. The game's hero is
 * `hero` and `hero-big`; the wardrobe draws a second pair under another name
 * to try things on. Nothing may be showing the old pictures when this is
 * called: they are thrown away.
 */
export function makeHeroTextures(scene: Phaser.Scene, style: HeroStyle, key = 'hero'): void {
  const tex = canvasTexture(scene, key, HERO_SIZE * HERO_FRAMES.length, HERO_SIZE);
  const ctx = tex.getContext();
  HERO_FRAMES.forEach((name, i) => {
    inFrame(ctx, i * HERO_SIZE, HERO_SIZE, () => drawHero(ctx, i * HERO_SIZE, 0, POSES[name], style));
    tex.add(name, 0, i * HERO_SIZE, 0, HERO_SIZE, HERO_SIZE);
  });
  finish(ctx, 0, 0, HERO_SIZE * HERO_FRAMES.length, HERO_SIZE, 0.9, 3);
  outlineFrames(ctx, HERO_SIZE, HERO_SIZE, HERO_FRAMES.length);
  tex.refresh();

  const big = canvasTexture(scene, `${key}-big`, HERO_SIZE * HERO_FRAMES.length, HERO_SIZE * 2);
  const bctx = big.getContext();
  HERO_FRAMES.forEach((name, i) => {
    inFrame(bctx, i * HERO_SIZE, HERO_SIZE * 2, () => drawHeroBig(bctx, i * HERO_SIZE, POSES[name], style));
    big.add(name, 0, i * HERO_SIZE, 0, HERO_SIZE, HERO_SIZE * 2);
  });
  finish(bctx, 0, 0, HERO_SIZE * HERO_FRAMES.length, HERO_SIZE * 2, 0.9, 3);
  outlineFrames(bctx, HERO_SIZE, HERO_SIZE * 2, HERO_FRAMES.length);
  big.refresh();
}

// ------------------------------------------------------------- mobs

/** The three common mobs are drawn in a 20 x 22 picture; this is where the hitbox sits in it. */
export const MOB_W = 20;
export const MOB_H = 22;
export const MOB_OFFSET_X = 3;
export const MOB_OFFSET_Y = 2;

// The chaser: a pale husk with a glowing eye and arms stretched out ahead.
function drawChaser(ctx: Ctx, ox: number, step: 0 | 1, flat: boolean): void {
  const skin = '#b9b0c9';
  const shade = '#8f86a3';
  const tunic = '#7a3340';
  const tunicDark = '#5a2330';
  const dark = '#2e2640';
  if (flat) {
    px(ctx, ox + 3, 17, 14, 2, skin);
    px(ctx, ox + 3, 19, 14, 3, tunic);
    px(ctx, ox + 7, 17, 2, 1, dark);
    px(ctx, ox + 12, 17, 2, 1, dark);
    return;
  }
  for (const x of step === 0 ? [6, 11] : [7, 10]) {
    px(ctx, ox + x, 17, 3, 5, dark);
    px(ctx, ox + x, 21, 4, 1, '#1c1728');
  }
  px(ctx, ox + 4, 11, 2, 6, shade); // the arm behind
  px(ctx, ox + 5, 10, 10, 8, tunic);
  px(ctx, ox + 5, 10, 2, 8, tunicDark);
  px(ctx, ox + 9, 12, 3, 1, tunicDark); // a tear
  px(ctx, ox + 5, 16, 10, 1, dark);
  for (const x of [5, 8, 11, 13]) px(ctx, ox + x, 18, 1, 1, tunic); // ragged hem
  px(ctx, ox + 5, 2, 10, 8, skin);
  px(ctx, ox + 5, 9, 10, 1, shade);
  px(ctx, ox + 5, 1, 10, 2, dark);
  px(ctx, ox + 5, 3, 2, 3, dark);
  px(ctx, ox + 10, 4, 4, 3, dark); // eye socket
  px(ctx, ox + 11, 5, 2, 1, '#ffe066');
  px(ctx, ox + 7, 5, 2, 2, dark);
  px(ctx, ox + 9, 8, 5, 1, dark); // mouth
  px(ctx, ox + 10, 8, 1, 1, '#efe9d6');
  px(ctx, ox + 12, 8, 1, 1, '#efe9d6');
  const armY = step === 0 ? 11 : 12;
  px(ctx, ox + 12, armY, 7, 3, skin);
  px(ctx, ox + 12, armY + 2, 7, 1, shade);
  px(ctx, ox + 17, armY - 1, 2, 1, skin);
}

// The stalker: a lean hooded hunter, all in dark cloth, with two lit eyes and a blade.
function drawStalker(ctx: Ctx, ox: number, pose: 'walk1' | 'walk2' | 'crouch' | 'dash' | 'flat' | 'spent'): void {
  const cloth = '#2b3a4d';
  const clothDark = '#1a2533';
  const clothLight = '#42566e';
  const sash = '#8f2d3a';
  const blade = '#cfd8e6';
  if (pose === 'flat') {
    px(ctx, ox + 3, 18, 14, 4, cloth);
    px(ctx, ox + 3, 18, 14, 1, clothLight);
    px(ctx, ox + 8, 19, 4, 1, sash);
    px(ctx, ox + 12, 17, 6, 1, blade);
    return;
  }
  // The crouch and the dash sit lower and lean forward.
  // Spent, after a lunge, it sags with its blade on the ground: the moment to strike.
  const low = pose === 'crouch' ? 3 : pose === 'dash' ? 2 : pose === 'spent' ? 2 : 0;
  const lean = pose === 'dash' ? 2 : pose === 'crouch' ? 1 : 0;
  const legs = pose === 'walk2' ? [7, 10] : pose === 'dash' ? [4, 12] : [6, 11];
  for (const x of legs) {
    px(ctx, ox + x, 17, 3, 5, clothDark);
    px(ctx, ox + x, 21, 4, 1, '#0f1620');
  }
  // Body, tapering to the waist, with a sash.
  px(ctx, ox + 5 + lean, 9 + low, 10, 9 - low, cloth);
  px(ctx, ox + 5 + lean, 9 + low, 2, 9 - low, clothDark);
  px(ctx, ox + 12 + lean, 10 + low, 2, 5, clothLight);
  px(ctx, ox + 5 + lean, 15, 10, 1, sash);
  // Hood, with a point at the back and the face in shadow.
  px(ctx, ox + 5 + lean, 2 + low, 10, 8, cloth);
  px(ctx, ox + 4 + lean, 3 + low, 2, 5, clothDark);
  px(ctx, ox + 6 + lean, 1 + low, 7, 2, clothLight);
  px(ctx, ox + 8 + lean, 4 + low, 7, 4, '#0d1118');
  // Its eyes go dim while it is spent.
  const eye = pose === 'spent' ? '#3d6f7a' : '#7ff3ff';
  px(ctx, ox + 10 + lean, 5 + low + (pose === 'spent' ? 1 : 0), 2, 1, eye);
  px(ctx, ox + 13 + lean, 5 + low + (pose === 'spent' ? 1 : 0), 2, 1, eye);
  // The blade: held low while it watches, raised in the crouch, straight out in the dash.
  if (pose === 'dash') {
    px(ctx, ox + 13, 11, 3, 2, clothDark);
    px(ctx, ox + 15, 11, 5, 1, blade);
    px(ctx, ox + 15, 12, 4, 1, '#8f99aa');
  } else if (pose === 'crouch') {
    px(ctx, ox + 13, 9, 3, 2, clothDark);
    px(ctx, ox + 15, 5, 1, 5, blade);
    px(ctx, ox + 16, 6, 1, 4, '#8f99aa');
  } else if (pose === 'spent') {
    px(ctx, ox + 13, 14, 2, 4, clothDark);
    px(ctx, ox + 13, 20, 6, 1, blade);
    px(ctx, ox + 13, 21, 5, 1, '#8f99aa');
  } else {
    px(ctx, ox + 13, 12, 3, 2, clothDark);
    px(ctx, ox + 15, 13, 4, 1, blade);
    px(ctx, ox + 18, 14, 1, 1, blade);
  }
}

// The exploder: a squat powder keg on feet, with a fuse on top.
function drawExploder(ctx: Ctx, ox: number, step: 0 | 1, flash: boolean, swell: boolean): void {
  const body = flash ? '#ffffff' : '#c94a30';
  const hi = flash ? '#ffffff' : '#e8754f';
  const lo = flash ? '#ffe9e2' : '#9e3520';
  const band = flash ? '#ffd6cc' : '#6e1f14';
  const dark = '#2e140f';
  const grow = swell ? 1 : 0;
  const x0 = 3 - grow;
  const w = 14 + grow * 2;
  const y0 = 6 + step - grow;
  const h = 14 + grow;
  px(ctx, ox + 4 + step, 20, 4, 2, dark);
  px(ctx, ox + 12 - step, 20, 4, 2, dark);
  px(ctx, ox + x0, y0, w, h, body);
  px(ctx, ox + x0 + 1, y0 - 1, w - 2, 1, body);
  px(ctx, ox + x0, y0, 2, h, hi);
  px(ctx, ox + x0 + w - 2, y0, 2, h, lo);
  px(ctx, ox + x0, y0 + 4, w, 1, band);
  px(ctx, ox + x0, y0 + 10, w, 1, band);
  for (const x of [x0 + 2, x0 + w - 3]) {
    px(ctx, ox + x, y0 + 4, 1, 1, hi);
    px(ctx, ox + x, y0 + 10, 1, 1, hi);
  }
  // Angry eyes and a toothy mouth.
  px(ctx, ox + 5, y0 + 6, 3, 3, '#ffffff');
  px(ctx, ox + 12, y0 + 6, 3, 3, '#ffffff');
  px(ctx, ox + 7, y0 + 7, 1, 2, '#16141f');
  px(ctx, ox + 12, y0 + 7, 1, 2, '#16141f');
  px(ctx, ox + 5, y0 + 5, 3, 1, band);
  px(ctx, ox + 12, y0 + 5, 3, 1, band);
  px(ctx, ox + 7, y0 + 12, 6, 1, band);
  px(ctx, ox + 8, y0 + 12, 1, 1, '#ffffff');
  px(ctx, ox + 11, y0 + 12, 1, 1, '#ffffff');
  // Fuse and spark.
  px(ctx, ox + 9, y0 - 4, 2, 4, dark);
  px(ctx, ox + 10, Math.max(0, y0 - 6), 2, 2, flash || swell ? '#ffffff' : '#ffd23f');
  px(ctx, ox + 11, Math.max(0, y0 - 5), 1, 1, '#ff8b3c');
}

// The archer: a hooded skeleton with a bow.
function drawArcher(ctx: Ctx, ox: number, pose: 'idle' | 'draw' | 'dead'): void {
  const bone = '#e6dfca';
  const boneShade = '#b8b099';
  const hood = '#22404f';
  const hoodHi = '#31607a';
  const dark = '#16141f';
  const wood = '#7a4f22';
  const string = '#9aa6c4';
  if (pose === 'dead') {
    px(ctx, ox + 3, 18, 14, 4, boneShade);
    px(ctx, ox + 5, 15, 6, 4, bone);
    px(ctx, ox + 6, 16, 1, 2, dark);
    px(ctx, ox + 9, 16, 1, 2, dark);
    px(ctx, ox + 12, 17, 5, 1, bone);
    return;
  }
  px(ctx, ox + 3, 8, 3, 10, hood); // cloak behind
  px(ctx, ox + 3, 8, 1, 10, hoodHi);
  px(ctx, ox + 7, 16, 2, 6, bone);
  px(ctx, ox + 12, 16, 2, 6, bone);
  px(ctx, ox + 7, 21, 3, 1, boneShade);
  px(ctx, ox + 12, 21, 3, 1, boneShade);
  px(ctx, ox + 6, 15, 9, 2, bone);
  px(ctx, ox + 6, 9, 9, 6, bone);
  for (const y of [10, 12, 14]) px(ctx, ox + 6, y, 9, 1, dark);
  px(ctx, ox + 10, 9, 1, 6, boneShade);
  px(ctx, ox + 5, 2, 10, 7, bone);
  px(ctx, ox + 6, 8, 8, 1, boneShade);
  px(ctx, ox + 7, 4, 2, 3, dark);
  px(ctx, ox + 11, 4, 2, 3, dark);
  px(ctx, ox + 10, 6, 1, 1, dark);
  for (const x of [7, 9, 11, 13]) px(ctx, ox + x, 8, 1, 1, dark);
  px(ctx, ox + 4, 0, 12, 2, hood);
  px(ctx, ox + 4, 2, 2, 6, hood);
  px(ctx, ox + 5, 0, 10, 1, hoodHi);
  px(ctx, ox + 14, 2, 2, 2, hood);
  // Bow, held out ahead.
  px(ctx, ox + 17, 5, 1, 13, wood);
  px(ctx, ox + 16, 4, 1, 2, wood);
  px(ctx, ox + 16, 17, 1, 2, wood);
  if (pose === 'draw') {
    px(ctx, ox + 9, 10, 7, 2, bone); // arm pulled back
    px(ctx, ox + 9, 9, 10, 1, '#d8dce8'); // nocked arrow
    px(ctx, ox + 19, 9, 1, 1, '#ffffff');
    px(ctx, ox + 9, 5, 1, 4, string); // string drawn back
    px(ctx, ox + 9, 12, 1, 6, string);
  } else {
    px(ctx, ox + 13, 11, 4, 2, bone);
    px(ctx, ox + 16, 6, 1, 11, string); // string at rest
  }
}

/** The beetle is drawn in a 16 x 16 picture; this is where its hitbox sits. */
export const BEETLE_OFFSET_X = 1;
export const BEETLE_OFFSET_Y = 3;

// The beetle: a low walker under a plated shell.
function drawBeetle(ctx: Ctx, ox: number, pose: 'walk1' | 'walk2' | 'shell'): void {
  const plate = '#3d8f7a';
  const plateHi = '#6cc4a8';
  const plateLo = '#235a50';
  const rim = '#e8d9a0';
  const skin = '#d9b071';
  const dark = '#16141f';
  const shell = pose === 'shell';
  const top = shell ? 5 : 3;
  if (!shell) {
    const step = pose === 'walk2' ? 1 : 0;
    px(ctx, ox + 3 + step, 14, 3, 2, skin);
    px(ctx, ox + 9 - step, 14, 3, 2, skin);
    // Head poking out ahead.
    px(ctx, ox + 11, 8, 4, 5, skin);
    px(ctx, ox + 11, 12, 4, 1, '#b08a4c');
    px(ctx, ox + 13, 9, 1, 2, dark);
    px(ctx, ox + 14, 11, 1, 1, dark);
  }
  // The domed shell.
  px(ctx, ox + 2, top + 3, 12, 8, plate);
  px(ctx, ox + 3, top + 1, 10, 2, plate);
  px(ctx, ox + 5, top, 6, 1, plate);
  px(ctx, ox + 3, top + 1, 4, 1, plateHi);
  px(ctx, ox + 2, top + 3, 2, 4, plateHi);
  px(ctx, ox + 12, top + 3, 2, 8, plateLo);
  // Plates.
  px(ctx, ox + 7, top + 1, 1, 9, plateLo);
  px(ctx, ox + 3, top + 5, 10, 1, plateLo);
  px(ctx, ox + 2, top + 10, 12, 1, rim);
  if (shell) px(ctx, ox + 3, top + 8, 10, 2, plateLo); // the dark opening it has pulled into
}

export const BOSS_FRAMES = ['idle', 'walk', 'raise', 'stamp', 'charge', 'dazed', 'hurt'] as const;
export type BossFrame = (typeof BOSS_FRAMES)[number];
/** Where the boss's hitbox sits inside its 32 x 32 picture. */
export const BOSS_OFFSET_X = 3;
export const BOSS_OFFSET_Y = 4;

// The Warden: a horned stone golem. The crystal on its head is the weak spot.
function drawBoss(ctx: Ctx, ox: number, pose: BossFrame): void {
  const stone = '#4f5e80';
  const stoneHi = '#7388b3';
  const stoneLo = '#333e5c';
  const dark = '#1b1f33';
  const bone = '#efe9d6';
  const lean = pose === 'charge' ? 2 : 0;
  const squat = pose === 'stamp' ? 1 : 0;
  // Legs.
  const legShift = pose === 'walk' || pose === 'charge' ? 2 : 0;
  px(ctx, ox + 7 - legShift, 27, 7, 5, stoneLo);
  px(ctx, ox + 18 + legShift, 27, 7, 5, stoneLo);
  px(ctx, ox + 7 - legShift, 31, 8, 1, dark);
  px(ctx, ox + 18 + legShift, 31, 8, 1, dark);
  // Body.
  px(ctx, ox + 5 + lean, 13 + squat, 22, 15 - squat, stone);
  px(ctx, ox + 5 + lean, 13 + squat, 22, 2, stoneHi);
  px(ctx, ox + 5 + lean, 13 + squat, 2, 15 - squat, stoneHi);
  px(ctx, ox + 5 + lean, 26, 22, 2, stoneLo);
  px(ctx, ox + 11 + lean, 18, 10, 6, stoneLo);
  px(ctx, ox + 13 + lean, 19, 6, 4, '#ff8b3c');
  px(ctx, ox + 14 + lean, 20, 2, 2, '#ffd23f');
  // Head.
  px(ctx, ox + 9 + lean, 5 + squat, 14, 9, stone);
  px(ctx, ox + 9 + lean, 5 + squat, 14, 1, stoneHi);
  px(ctx, ox + 9 + lean, 5 + squat, 1, 9, stoneHi);
  px(ctx, ox + 7 + lean, 3 + squat, 2, 6, bone);
  px(ctx, ox + 23 + lean, 3 + squat, 2, 6, bone);
  px(ctx, ox + 6 + lean, 2 + squat, 2, 2, bone);
  px(ctx, ox + 24 + lean, 2 + squat, 2, 2, bone);
  const eye = pose === 'charge' || pose === 'stamp' ? '#ff4d4d' : pose === 'dazed' ? '#ffffff' : '#ffb347';
  px(ctx, ox + 14 + lean, 8 + squat, 3, 2, eye);
  px(ctx, ox + 19 + lean, 8 + squat, 3, 2, eye);
  if (pose !== 'dazed') {
    px(ctx, ox + 13 + lean, 7 + squat, 4, 1, dark);
    px(ctx, ox + 19 + lean, 7 + squat, 4, 1, dark);
  }
  px(ctx, ox + 14 + lean, 12 + squat, 7, 1, dark);
  // The crystal.
  px(ctx, ox + 14 + lean, 1 + squat, 4, 4, '#7ff3ff');
  px(ctx, ox + 15 + lean, 0 + squat, 2, 1, '#7ff3ff');
  px(ctx, ox + 15 + lean, 2 + squat, 1, 1, '#ffffff');
  // Arms.
  if (pose === 'raise') {
    px(ctx, ox + 25, 4, 4, 12, stone);
    px(ctx, ox + 25, 4, 1, 12, stoneHi);
    px(ctx, ox + 24, 0, 6, 5, dark); // the bomb held overhead
    px(ctx, ox + 28, 0, 2, 1, '#ffd23f');
  } else {
    px(ctx, ox + 26 + lean, 15, 4, 9, stone);
    px(ctx, ox + 26 + lean, 15, 4, 1, stoneHi);
  }
  px(ctx, ox + 2 + lean, 15, 4, 9, stoneLo);
  if (pose === 'dazed') {
    for (const [x, y] of [[4, 1], [26, 0], [29, 6], [1, 7]] as const) {
      px(ctx, ox + x, y + 1, 3, 1, '#ffe066');
      px(ctx, ox + x + 1, y, 1, 3, '#ffe066');
    }
  }
  if (pose === 'hurt') {
    // Paint the whole figure white.
    ctx.globalCompositeOperation = 'source-atop';
    px(ctx, ox, 0, 32, 32, '#ffffff');
    ctx.globalCompositeOperation = 'source-over';
  }
}

function makeBoss(scene: Phaser.Scene): void {
  // Each pose is drawn on its own canvas first, so the white "hurt" pass
  // only touches that pose.
  const tex = canvasTexture(scene, 'mob-boss', 32 * BOSS_FRAMES.length, 32);
  const ctx = tex.getContext();
  BOSS_FRAMES.forEach((name, i) => {
    const one = document.createElement('canvas');
    one.width = 32;
    one.height = 32;
    const octx = one.getContext('2d');
    if (!octx) return;
    drawBoss(octx, 0, name);
    ctx.drawImage(one, i * 32, 0);
    tex.add(name, 0, i * 32, 0, 32, 32);
  });
  // Grain on every pose but the white "hurt" one, then an outline on all.
  finish(ctx, 0, 0, 32 * (BOSS_FRAMES.length - 1), 32, 0.85, 6, 9);
  outlineFrames(ctx, 32, 32, BOSS_FRAMES.length);
  tex.refresh();
}

function makeDecor(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'decor', 96, 32);
  const ctx = tex.getContext();
  // Bush (frame 0), 16 x 16, sits in the bottom half of its cell.
  px(ctx, 2, 22, 12, 10, '#1e9e6c');
  px(ctx, 4, 19, 8, 4, '#1e9e6c');
  px(ctx, 1, 25, 14, 7, '#1e9e6c');
  px(ctx, 4, 20, 5, 2, '#35cf8a');
  px(ctx, 3, 24, 4, 2, '#35cf8a');
  px(ctx, 10, 26, 3, 2, '#167a54');
  tex.add('bush', 0, 0, 0, 16, 32);
  // Flowers.
  for (const [x, c] of [[3, '#ff7eb6'], [8, '#ffe066'], [12, '#7ff3ff']] as const) {
    px(ctx, 16 + x, 27, 1, 5, '#1e9e6c');
    px(ctx, 16 + x - 1, 25, 3, 3, c);
    px(ctx, 16 + x, 26, 1, 1, '#ffffff');
  }
  tex.add('flowers', 0, 16, 0, 16, 32);
  // Fence.
  px(ctx, 32, 24, 16, 2, '#c98a3c');
  px(ctx, 32, 28, 16, 2, '#c98a3c');
  px(ctx, 34, 21, 3, 11, '#8a5a24');
  px(ctx, 43, 21, 3, 11, '#8a5a24');
  px(ctx, 34, 21, 3, 1, '#e8b866');
  px(ctx, 43, 21, 3, 1, '#e8b866');
  tex.add('fence', 0, 32, 0, 16, 32);
  // Torch, two flame frames.
  for (let i = 0; i < 2; i++) {
    const ox = 48 + i * 16;
    px(ctx, ox + 7, 18, 2, 14, '#6d4318');
    px(ctx, ox + 5, 16, 6, 3, '#2c3554');
    px(ctx, ox + 6, 10 + i, 4, 6 - i, '#ff8b3c');
    px(ctx, ox + 7, 8 + i * 2, 2, 5, '#ffd23f');
    px(ctx, ox + (i === 0 ? 7 : 8), 6 + i, 1, 3, '#fff2a8');
    tex.add(`torch${i}`, 0, ox, 0, 16, 32);
  }
  // Banner.
  px(ctx, 80 + 2, 0, 12, 2, '#8a5a24');
  px(ctx, 80 + 3, 2, 10, 22, '#8c3b4a');
  px(ctx, 80 + 3, 2, 2, 22, '#a84a5c');
  px(ctx, 80 + 6, 8, 4, 4, '#ffc933');
  px(ctx, 80 + 7, 7, 2, 6, '#ffc933');
  for (let i = 0; i < 5; i++) px(ctx, 80 + 3 + i, 24 + i, 10 - i * 2, 1, '#8c3b4a');
  tex.add('banner', 0, 80, 0, 16, 32);
  finish(ctx, 0, 0, 96, 32, 0.78, 5, 13);
  tex.refresh();
}

function makeMobs(scene: Phaser.Scene): void {
  const chaser = canvasTexture(scene, 'mob-chaser', MOB_W * 3, MOB_H);
  let ctx = chaser.getContext();
  drawChaser(ctx, 0, 0, false);
  drawChaser(ctx, MOB_W, 1, false);
  drawChaser(ctx, MOB_W * 2, 0, true);
  ['walk1', 'walk2', 'flat'].forEach((n, i) => chaser.add(n, 0, i * MOB_W, 0, MOB_W, MOB_H));
  finish(ctx, 0, 0, MOB_W * 3, MOB_H, 0.8, 4, 3);
  outlineFrames(ctx, MOB_W, MOB_H, 3);
  chaser.refresh();

  const STALKER_POSES = ['walk1', 'walk2', 'crouch', 'dash', 'flat', 'spent'] as const;
  const stalker = canvasTexture(scene, 'mob-stalker', MOB_W * STALKER_POSES.length, MOB_H);
  ctx = stalker.getContext();
  STALKER_POSES.forEach((pose, i) => {
    drawStalker(ctx, i * MOB_W, pose);
    stalker.add(pose, 0, i * MOB_W, 0, MOB_W, MOB_H);
  });
  finish(ctx, 0, 0, MOB_W * STALKER_POSES.length, MOB_H, 0.85, 4, 13);
  outlineFrames(ctx, MOB_W, MOB_H, STALKER_POSES.length);
  stalker.refresh();

  const exploder = canvasTexture(scene, 'mob-exploder', MOB_W * 4, MOB_H);
  ctx = exploder.getContext();
  drawExploder(ctx, 0, 0, false, false);
  drawExploder(ctx, MOB_W, 1, false, false);
  drawExploder(ctx, MOB_W * 2, 0, true, false);
  drawExploder(ctx, MOB_W * 3, 0, false, true);
  ['walk1', 'walk2', 'flash', 'swell'].forEach((n, i) => exploder.add(n, 0, i * MOB_W, 0, MOB_W, MOB_H));
  // The white flash frame is left pure, so the warning stays stark.
  finish(ctx, 0, 0, MOB_W * 2, MOB_H, 0.82, 4, 5);
  finish(ctx, MOB_W * 3, 0, MOB_W, MOB_H, 0.82, 4, 5);
  outlineFrames(ctx, MOB_W, MOB_H, 4);
  exploder.refresh();

  const archer = canvasTexture(scene, 'mob-archer', MOB_W * 3, MOB_H);
  ctx = archer.getContext();
  drawArcher(ctx, 0, 'idle');
  drawArcher(ctx, MOB_W, 'draw');
  drawArcher(ctx, MOB_W * 2, 'dead');
  ['idle', 'draw', 'flat'].forEach((n, i) => archer.add(n, 0, i * MOB_W, 0, MOB_W, MOB_H));
  finish(ctx, 0, 0, MOB_W * 3, MOB_H, 0.85, 4, 7);
  outlineFrames(ctx, MOB_W, MOB_H, 3);
  archer.refresh();

  const beetle = canvasTexture(scene, 'mob-beetle', 48, 16);
  ctx = beetle.getContext();
  (['walk1', 'walk2', 'shell'] as const).forEach((n, i) => {
    drawBeetle(ctx, i * 16, n);
    beetle.add(n, 0, i * 16, 0, 16, 16);
  });
  finish(ctx, 0, 0, 48, 16, 0.85, 4, 15);
  outlineFrames(ctx, 16, 16, 3);
  beetle.refresh();

  const arrow = canvasTexture(scene, 'arrow', 10, 3);
  ctx = arrow.getContext();
  px(ctx, 0, 1, 9, 1, '#d8dce8');
  px(ctx, 8, 0, 2, 3, '#ffffff');
  px(ctx, 0, 0, 2, 1, '#ff8fa0');
  px(ctx, 0, 2, 2, 1, '#ff8fa0');
  arrow.refresh();

  const bomb = canvasTexture(scene, 'bomb', 9, 9);
  ctx = bomb.getContext();
  px(ctx, 2, 2, 6, 6, '#1b1f33');
  px(ctx, 1, 3, 8, 4, '#1b1f33');
  px(ctx, 3, 1, 4, 8, '#1b1f33');
  px(ctx, 3, 3, 2, 2, '#5d6f93');
  px(ctx, 6, 0, 2, 2, '#ffd23f');
  bomb.refresh();

  makeBoss(scene);

  // Flame shots: a bright head with a ragged tail, two frames each so they flicker.
  const flame = canvasTexture(scene, 'flame', 20, 6);
  ctx = flame.getContext();
  for (let i = 0; i < 2; i++) {
    const fx = i * 10;
    px(ctx, fx + i, 2, 4, 2, '#c8412b');
    px(ctx, fx + 2 - i, 1 + i * 3, 3, 1, '#c8412b');
    px(ctx, fx + 4, 1, 5, 4, '#ff8b3c');
    px(ctx, fx + 5, 2, 4, 2, '#ffd23f');
    px(ctx, fx + 7, 2, 2, 2, '#fff6d8');
    flame.add(`flame${i}`, 0, fx, 0, 10, 6);
  }
  flame.refresh();

  const inferno = canvasTexture(scene, 'inferno', 36, 10);
  ctx = inferno.getContext();
  for (let i = 0; i < 2; i++) {
    const fx = i * 18;
    px(ctx, fx + i * 2, 3, 8, 4, '#c8412b');
    px(ctx, fx + 3 - i, 1 + i * 7, 5, 1, '#c8412b');
    px(ctx, fx + 5, 8 - i * 7, 4, 1, '#ff8b3c');
    px(ctx, fx + 7, 1, 10, 8, '#ff8b3c');
    px(ctx, fx + 8, 0, 8, 10, '#ff8b3c');
    px(ctx, fx + 9, 2, 8, 6, '#ffd23f');
    px(ctx, fx + 12, 3, 5, 4, '#fff6d8');
    inferno.add(`inferno${i}`, 0, fx, 0, 18, 10);
  }
  inferno.refresh();

  // The boss's shock wave: a low crest of dust and rubble.
  const wave = canvasTexture(scene, 'wave', 14, 10);
  ctx = wave.getContext();
  for (const [x, y, w, h] of [[0, 7, 14, 3], [1, 5, 11, 2], [3, 3, 7, 2], [5, 1, 4, 2], [7, 0, 2, 1]] as const) px(ctx, x, y, w, h, '#cfd5e2');
  for (const [x, y, w, h] of [[0, 8, 14, 2], [2, 6, 3, 1], [8, 4, 2, 1]] as const) px(ctx, x, y, w, h, '#8b93a8');
  px(ctx, 5, 2, 2, 1, '#ffffff');
  wave.refresh();

  // A soft pool of warm light, added over the scene around flames.
  const glow = canvasTexture(scene, 'glow', 64, 64);
  ctx = glow.getContext();
  ctx.clearRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const d = Math.hypot(x + 0.5 - 32, y + 0.5 - 32) / 32;
      if (d >= 1) continue;
      ctx.fillStyle = `rgba(255, 176, 96, ${(0.55 * (1 - d) * (1 - d)).toFixed(3)})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  glow.refresh();
}

/** Pictures in the pickup sheet, 16 px each. */
const PICKUP_FRAMES = 10;

function makePickups(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'pickup', PICKUP_FRAMES * 16, 16);
  const ctx = tex.getContext();
  // Extra life: the hero's cap and face on a gold token.
  px(ctx, 64 + 3, 2, 10, 12, '#e0b030');
  px(ctx, 64 + 2, 4, 12, 8, '#e0b030');
  px(ctx, 64 + 3, 2, 10, 1, '#f6e39a');
  px(ctx, 64 + 5, 4, 6, 2, CAP);
  px(ctx, 64 + 9, 6, 3, 1, CAP_DARK);
  px(ctx, 64 + 5, 6, 5, 5, SKIN);
  px(ctx, 64 + 8, 7, 1, 2, EYE);
  px(ctx, 64 + 5, 11, 6, 1, SKIN_SHADE);
  tex.add('life', 0, 64, 0, 16, 16);
  // Powder: a tied sack.
  px(ctx, 80 + 4, 6, 8, 8, '#8a7a6a');
  px(ctx, 80 + 3, 8, 10, 5, '#8a7a6a');
  px(ctx, 80 + 6, 3, 4, 3, '#8a7a6a');
  px(ctx, 80 + 5, 5, 6, 1, '#3a2a1e');
  px(ctx, 80 + 4, 7, 2, 4, '#a89886');
  px(ctx, 80 + 7, 9, 3, 3, '#2e2640');
  px(ctx, 80 + 8, 10, 1, 1, '#ffd23f');
  tex.add('powder', 0, 80, 0, 16, 16);
  // Arrows: a bundle of three.
  for (const [x, lean] of [[5, 0], [8, 1], [11, 0]] as const) {
    px(ctx, 96 + x, 3 + lean, 1, 10, '#d8dce8');
    px(ctx, 96 + x - 1, 2 + lean, 3, 2, '#ffffff');
    px(ctx, 96 + x - 1, 12 + lean, 3, 2, '#ff8fa0');
  }
  px(ctx, 96 + 4, 8, 9, 1, '#8a5a24');
  tex.add('arrows', 0, 96, 0, 16, 16);
  // Seed: a golden acorn with a sprout. It makes the player big.
  px(ctx, 48 + 7, 0, 2, 3, '#4a8236');
  px(ctx, 48 + 9, 0, 3, 1, '#6aa64a');
  px(ctx, 48 + 5, 2, 6, 1, '#7a4f22');
  px(ctx, 48 + 4, 3, 8, 3, '#7a4f22');
  px(ctx, 48 + 4, 3, 8, 1, '#9a6a34');
  px(ctx, 48 + 4, 6, 8, 6, '#e0b030');
  px(ctx, 48 + 5, 12, 6, 2, '#e0b030');
  px(ctx, 48 + 6, 14, 4, 1, '#b8860f');
  px(ctx, 48 + 5, 7, 2, 4, '#f6e39a');
  px(ctx, 48 + 10, 7, 2, 6, '#b8860f');
  tex.add('grow', 0, 48, 0, 16, 16);
  // Flower.
  px(ctx, 7, 9, 2, 7, '#1e9e6c');
  px(ctx, 4, 11, 3, 2, '#35cf8a');
  px(ctx, 9, 12, 3, 2, '#35cf8a');
  px(ctx, 6, 1, 4, 8, '#ff7eb6');
  px(ctx, 4, 3, 8, 4, '#ff7eb6');
  px(ctx, 6, 1, 4, 1, '#ffc2dd');
  px(ctx, 4, 3, 1, 4, '#ffc2dd');
  px(ctx, 7, 4, 2, 2, '#ffe066');
  tex.add('flower', 0, 0, 0, 16, 16);
  // Bolt.
  const bolt: Array<[number, number, number]> = [[9, 1, 4], [8, 2, 4], [7, 3, 4], [6, 4, 4], [5, 5, 4], [5, 6, 7], [5, 7, 7], [8, 8, 3], [7, 9, 3], [6, 10, 3], [5, 11, 3], [4, 12, 3], [4, 13, 2], [3, 14, 2]];
  for (const [x, y, w] of bolt) px(ctx, 16 + x, y, w, 1, '#ffd23f');
  for (const [x, y] of [[9, 1], [8, 2], [7, 3], [6, 4], [5, 5]] as const) px(ctx, 16 + x, y, 1, 1, '#fffbe0');
  for (const [x, y] of [[10, 8], [9, 9], [8, 10], [7, 11], [6, 12]] as const) px(ctx, 16 + x, y, 1, 1, '#e0a400');
  tex.add('bolt', 0, 16, 0, 16, 16);
  // Blaster.
  px(ctx, 32 + 2, 5, 10, 5, '#5d6f93');
  px(ctx, 32 + 2, 5, 10, 1, '#a9bbdc');
  px(ctx, 32 + 2, 9, 10, 1, '#2c3554');
  px(ctx, 32 + 12, 6, 3, 3, '#7ff3ff');
  px(ctx, 32 + 13, 7, 2, 1, '#ffffff');
  px(ctx, 32 + 3, 10, 3, 4, '#2c3554');
  px(ctx, 32 + 5, 6, 3, 2, '#7ff3ff');
  tex.add('blaster', 0, 32, 0, 16, 16);
  // Sword: a blade standing point up, with a cross-guard and a wrapped grip.
  px(ctx, 112 + 7, 1, 2, 9, '#dfe6f0');
  px(ctx, 112 + 7, 1, 1, 9, '#ffffff');
  px(ctx, 112 + 8, 2, 1, 8, '#9aa6b8');
  px(ctx, 112 + 4, 10, 8, 2, '#e0a400');
  px(ctx, 112 + 4, 10, 8, 1, '#ffd23f');
  px(ctx, 112 + 7, 12, 2, 3, '#6b4226');
  px(ctx, 112 + 7, 13, 2, 1, '#8a5a34');
  tex.add('sword', 0, 112, 0, 16, 16);
  // Bombs: a round black shell with a lit fuse.
  px(ctx, 128 + 4, 6, 8, 8, '#2a2d38');
  px(ctx, 128 + 3, 8, 10, 4, '#2a2d38');
  px(ctx, 128 + 5, 5, 6, 1, '#2a2d38');
  px(ctx, 128 + 5, 7, 2, 2, '#5a6072');
  px(ctx, 128 + 7, 3, 2, 2, '#8a7a6a');
  px(ctx, 128 + 9, 2, 2, 1, '#8a7a6a');
  px(ctx, 128 + 11, 1, 2, 2, '#ff8b3c');
  px(ctx, 128 + 11, 1, 1, 1, '#fff6d8');
  tex.add('bombs', 0, 128, 0, 16, 16);
  // Treasure: an iron-bound chest, lid up, heaped with gold.
  px(ctx, 144 + 2, 8, 12, 6, '#8a5a24');
  px(ctx, 144 + 2, 8, 12, 1, '#c98a3c');
  px(ctx, 144 + 2, 13, 12, 1, '#5a3a14');
  px(ctx, 144 + 2, 8, 1, 6, '#5d6577');
  px(ctx, 144 + 13, 8, 1, 6, '#5d6577');
  px(ctx, 144 + 7, 9, 2, 3, '#5d6577');
  px(ctx, 144 + 7, 10, 2, 1, '#ffd23f');
  px(ctx, 144 + 2, 3, 12, 2, '#6b4218');
  px(ctx, 144 + 2, 3, 12, 1, '#a06a2c');
  px(ctx, 144 + 3, 6, 10, 2, '#e0a400');
  px(ctx, 144 + 4, 5, 8, 1, '#ffd23f');
  px(ctx, 144 + 5, 6, 2, 1, '#fff6d8');
  px(ctx, 144 + 10, 5, 2, 1, '#7ff3ff');
  tex.add('treasure', 0, 144, 0, 16, 16);
  finish(ctx, 0, 0, PICKUP_FRAMES * 16, 16, 0.88, 3, 11);
  outlineFrames(ctx, 16, 16, PICKUP_FRAMES);
  tex.refresh();
}

// ----------------------------------------------------------- background

/** Sky gradients, as stops from the top of the screen to the horizon. */
const SKY_STOPS: Record<Theme, Array<[number, string]>> = {
  sky: [[0, '#2f5f96'], [0.4, '#5e8fc0'], [0.72, '#a3c3d8'], [1, '#e3d9bf']],
  night: [[0, '#060819'], [0.45, '#111838'], [0.8, '#252c60'], [1, '#434c88']],
  cave: [[0, '#0a0916'], [1, '#1b1832']],
  keep: [[0, '#110a0d'], [0.7, '#27171d'], [1, '#3a2229']],
};
const SKY_BAND_COUNT = 48;
/** Colour behind everything, per theme. */
export const BACKDROP: Record<Theme, string> = { sky: '#2f5f96', cave: '#0a0916', night: '#060819', keep: '#110a0d' };
/** The textures each theme's backdrop is built from: gradient, far strip, near strip. */
export const BACKDROP_KEYS: Record<Theme, [string, string, string]> = {
  sky: ['sky', 'hills-far', 'hills-near'],
  cave: ['cave-sky', 'cave-far', 'cave-near'],
  night: ['night-sky', 'night-far', 'night-near'],
  keep: ['keep-sky', 'keep-far', 'keep-near'],
};
export const STARS_W = 160;
export const STARS_H = 96;
export const HILLS_W = 256;
export const HILLS_H = 96;
export const CLOUDS_W = 320;
export const CLOUDS_H = 64;
export const SUN_SIZE = 48;

/** A smooth sky: many thin bands blended between the colour stops. */
function makeSky(scene: Phaser.Scene, key: string, stops: Array<[number, string]>): void {
  const tex = canvasTexture(scene, key, 1, SKY_BAND_COUNT);
  const ctx = tex.getContext();
  for (let i = 0; i < SKY_BAND_COUNT; i++) {
    const t = i / (SKY_BAND_COUNT - 1);
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1]![0]) k++;
    const [t0, c0] = stops[k]!;
    const [t1, c1] = stops[k + 1]!;
    px(ctx, 0, i, 1, 1, mixColour(c0, c1, Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))));
  }
  tex.refresh();
}

interface Ridge {
  colour: string;
  /** Slopes facing away from the light. */
  shade: string;
  /** The lit rim along the top. */
  rim: string;
  snow: string | null;
  /** Mean height and roughness, as fractions of the strip's height. */
  height: number;
  rough: number;
  seed: number;
}

/** Zig-zag between 0 and 1 that repeats every whole number. */
function tri(t: number): number {
  const f = t - Math.floor(t);
  return 1 - Math.abs(f * 2 - 1);
}

/**
 * Mountain ridges, back to front, in one strip. Each has sharp peaks, a
 * shaded side and, on the tallest, snow. Whole numbers of peaks fit across
 * the strip, so it tiles without a seam.
 */
function makeRidges(scene: Phaser.Scene, key: string, ridges: Ridge[]): void {
  const tex = canvasTexture(scene, key, HILLS_W, HILLS_H);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, HILLS_W, HILLS_H);
  for (const r of ridges) {
    const heightAt = (x: number): number => {
      const t = x / HILLS_W;
      const s = r.seed;
      const shape = 0.52 * tri(t * 2 + s) + 0.26 * tri(t * 5 + s * 1.7) + 0.14 * tri(t * 11 + s * 0.37) + 0.08 * tri(t * 23 + s * 2.1);
      return HILLS_H * (r.height + r.rough * (shape - 0.5));
    };
    const snowLine = HILLS_H * (r.height + r.rough * 0.22);
    for (let x = 0; x < HILLS_W; x++) {
      const h = heightAt(x);
      const top = Math.round(HILLS_H - h);
      px(ctx, x, top, 1, HILLS_H - top, r.colour);
      // The light comes from the left: slopes falling away to the right are in shade.
      const falling = heightAt(x + 1) < heightAt(x - 1);
      if (falling) px(ctx, x, top, 1, Math.min(HILLS_H - top, 14), r.shade);
      else px(ctx, x, top, 1, 2, r.rim);
      if (r.snow && h > snowLine) px(ctx, x, top, 1, Math.max(1, Math.round((h - snowLine) * 0.45)), falling ? mixColour(r.snow, r.shade, 0.35) : r.snow);
    }
  }
  tex.refresh();
}

/** A stand of pointed shapes: pines, or stalagmites underground. */
function makeSpires(scene: Phaser.Scene, key: string, colour: string, light: string, seed: number, tall: number): void {
  const tex = canvasTexture(scene, key, HILLS_W, HILLS_H);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, HILLS_W, HILLS_H);
  const count = 22;
  const trees: Array<[number, number]> = [];
  let s = seed;
  const next = (): number => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
  for (let i = 0; i < count; i++) trees.push([((i + next() * 0.7) * HILLS_W) / count, tall * (0.55 + next() * 0.45)]);
  for (let x = 0; x < HILLS_W; x++) {
    let h = 10;
    let lit = false;
    for (const [cx, th] of trees) {
      // Distance to the trunk, wrapping round the ends of the strip.
      let dx = x - cx;
      if (dx > HILLS_W / 2) dx -= HILLS_W;
      if (dx < -HILLS_W / 2) dx += HILLS_W;
      // Stepped sides give the layered look of branches.
      const side = th - Math.floor(Math.abs(dx) / 1.4) * 3.2;
      if (side > h) {
        h = side;
        lit = dx < 0;
      }
    }
    const top = Math.round(HILLS_H - h);
    px(ctx, x, top, 1, HILLS_H - top, colour);
    if (lit) px(ctx, x, top, 1, 2, light);
  }
  tex.refresh();
}

/** Soft clouds built from overlapping puffs, lit from above. */
function makeClouds(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'clouds', CLOUDS_W, CLOUDS_H);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, CLOUDS_W, CLOUDS_H);
  const puff = (cx: number, cy: number, r: number, c: string): void => {
    for (let y = -r; y <= r; y++) {
      const half = Math.floor(Math.sqrt(r * r - y * y));
      px(ctx, cx - half, cy + y, half * 2 + 1, 1, c);
    }
  };
  const cloud = (x: number, y: number, k: number): void => {
    const parts: Array<[number, number, number]> = [[0, 0, 5], [7, -3, 7], [16, -1, 6], [24, 1, 4], [11, 2, 6]];
    // The underside first, a little lower and greyer, then the lit top.
    for (const [dx, dy, r] of parts) puff(x + dx * k, y + dy * k + 2, r * k, '#b9c8d8');
    for (const [dx, dy, r] of parts) puff(x + dx * k, y + dy * k, r * k, '#eef2f6');
    px(ctx, x - 5 * k, y + 5 * k, 34 * k, 2 * k + 2, '#b9c8d8'); // a flat base
  };
  cloud(20, 22, 1);
  cloud(118, 40, 1);
  cloud(200, 18, 1);
  cloud(262, 38, 1);
  // Thin the whole layer so the sky shows through.
  const img = ctx.getImageData(0, 0, CLOUDS_W, CLOUDS_H);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i]! * 0.82;
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}

/** A low sun with a soft glow, for the day sky. */
function makeSun(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'sun', SUN_SIZE, SUN_SIZE);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, SUN_SIZE, SUN_SIZE);
  const c = SUN_SIZE / 2;
  for (let y = 0; y < SUN_SIZE; y++) {
    for (let x = 0; x < SUN_SIZE; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      if (d > c) continue;
      // A bright disc, then a glow that fades smoothly to nothing.
      const fall = Math.max(0, 1 - (d - 7) / (c - 7));
      const a = d < 7 ? 1 : 0.42 * fall * fall;
      ctx.fillStyle = `rgba(255, 244, 214, ${a})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  tex.refresh();
}

/** Darkness that gathers at the bottom of a pit, so a drop reads as deep. */
export const ABYSS_H = 46;

function makeAbyss(scene: Phaser.Scene): void {
  const tex = canvasTexture(scene, 'abyss', 1, ABYSS_H);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, 1, ABYSS_H);
  for (let y = 0; y < ABYSS_H; y++) {
    const t = Math.min(1, y / (ABYSS_H * 0.7));
    ctx.fillStyle = `rgba(8, 10, 22, ${(0.92 * t * (2 - t)).toFixed(3)})`;
    ctx.fillRect(0, y, 1, 1);
  }
  tex.refresh();
}

/** Darkened corners, laid over the whole screen to draw the eye inward. */
function makeVignette(scene: Phaser.Scene): void {
  const W = 240;
  const H = 135;
  const tex = canvasTexture(scene, 'vignette', W, H);
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.45, W / 2, H / 2, W * 0.72);
  g.addColorStop(0, 'rgba(6, 8, 18, 0)');
  g.addColorStop(1, 'rgba(6, 8, 18, 0.5)');
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  tex.refresh();
}

/** A row of pillars and arches, for the keep. */
function makeArches(scene: Phaser.Scene, key: string, colour: string, shade: string, pillar: number, rise: number): void {
  const tex = canvasTexture(scene, key, HILLS_W, HILLS_H);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, HILLS_W, HILLS_H);
  const span = HILLS_W / 4;
  for (let i = 0; i < 4; i++) {
    const x0 = i * span;
    px(ctx, x0, HILLS_H - rise, pillar, rise, colour);
    px(ctx, x0, HILLS_H - rise, 2, rise, shade);
    // A stepped arch between this pillar and the next.
    for (let k = 0; k < 6; k++) {
      px(ctx, x0 + pillar + k * 2, HILLS_H - rise + k * 3, 2, 3, colour);
      px(ctx, x0 + span - 2 - k * 2, HILLS_H - rise + k * 3, 2, 3, colour);
    }
    px(ctx, x0, HILLS_H - rise - 6, span, 6, colour);
    px(ctx, x0, HILLS_H - rise - 6, span, 1, shade);
  }
  tex.refresh();
}

function makeNightSky(scene: Phaser.Scene): void {
  const stars = canvasTexture(scene, 'stars', STARS_W, STARS_H);
  let ctx = stars.getContext();
  ctx.clearRect(0, 0, STARS_W, STARS_H);
  // A fixed scatter, so the sky looks the same every time.
  let seed = 12345;
  const next = (): number => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  for (let i = 0; i < 46; i++) {
    const x = Math.floor(next() * STARS_W);
    const y = Math.floor(next() * STARS_H);
    const bright = next();
    px(ctx, x, y, 1, 1, bright > 0.7 ? '#ffffff' : bright > 0.35 ? '#b9c4ff' : '#6f79c4');
    if (bright > 0.93) {
      px(ctx, x - 1, y, 3, 1, '#ffffff');
      px(ctx, x, y - 1, 1, 3, '#ffffff');
    }
  }
  stars.refresh();

  const moon = canvasTexture(scene, 'moon', 26, 26);
  ctx = moon.getContext();
  ctx.clearRect(0, 0, 26, 26);
  for (let y = 0; y < 26; y++) {
    for (let x = 0; x < 26; x++) {
      const d = Math.hypot(x - 12.5, y - 12.5);
      if (d <= 12) px(ctx, x, y, 1, 1, d > 10.6 ? '#d7dcf5' : '#f6f7ff');
    }
  }
  for (const [x, y, r] of [[8, 9, 2], [16, 15, 3], [15, 6, 1], [9, 17, 1]] as const) {
    px(ctx, x, y, r + 1, r + 1, '#d7dcf5');
  }
  moon.refresh();
}

/**
 * Build every texture the game needs. Textures belong to the whole game, and
 * other scenes keep using them, so this only does the work once.
 */
export const LODGE_ART_W = 48;
export const LODGE_ART_H = 56;

/**
 * The lodge past each flag: a log cabin on a stone footing, with a lit
 * doorway the hero walks into when a level is won.
 */
function makeLodge(scene: Phaser.Scene): void {
  const W = LODGE_ART_W;
  const H = LODGE_ART_H;
  const tex = canvasTexture(scene, 'lodge', W, H);
  const ctx = tex.getContext();
  // Chimney, behind the roof.
  px(ctx, 33, 2, 7, 14, '#7c8088');
  px(ctx, 33, 2, 7, 2, '#9a9ea6');
  px(ctx, 35, 6, 3, 1, '#62666e');
  px(ctx, 33, 10, 3, 1, '#62666e');
  // Roof: shingle rows that widen towards the eaves.
  for (let r = 0; r < 16; r++) {
    const half = Math.min(23, 5 + Math.round(r * 1.25));
    const y = 3 + r;
    px(ctx, 24 - half, y, half * 2, 1, r % 4 === 3 ? '#4f2e22' : r % 4 === 0 ? '#8a543a' : '#70422e');
    if (r % 4 !== 3) for (let x = 24 - half + ((r >> 2) % 2) * 3; x < 24 + half; x += 6) px(ctx, x, y, 1, 1, '#4f2e22');
  }
  px(ctx, 19, 2, 10, 1, '#a36a4a'); // ridge
  px(ctx, 1, 19, 46, 2, '#4f2e22'); // eaves
  // Log walls.
  for (let y = 21; y < 52; y += 4) {
    const band = ((y - 21) / 4) % 2 === 0;
    px(ctx, 4, y, 40, 3, band ? '#8a6a48' : '#7c5e40');
    px(ctx, 4, y, 40, 1, band ? '#9c7a55' : '#8c6c4a');
    px(ctx, 4, y + 3, 40, 1, '#55402c');
    // Log ends at the corners.
    px(ctx, 3, y, 3, 3, '#a58560');
    px(ctx, 42, y, 3, 3, '#a58560');
    px(ctx, 4, y + 1, 1, 1, '#55402c');
    px(ctx, 43, y + 1, 1, 1, '#55402c');
  }
  // Stone footing.
  px(ctx, 2, 52, 44, 4, '#7c8088');
  px(ctx, 2, 52, 44, 1, '#9a9ea6');
  for (let x = 6; x < 46; x += 8) px(ctx, x, 53, 1, 3, '#5c6068');
  // Doorway: a dark frame around warm light from inside.
  px(ctx, 15, 23, 18, 29, '#3d2a1c');
  px(ctx, 17, 25, 14, 27, '#c9792e');
  px(ctx, 19, 29, 10, 23, '#eda544');
  px(ctx, 21, 36, 6, 16, '#ffd27a');
  px(ctx, 17, 25, 14, 1, '#8a4f1e');
  px(ctx, 14, 52, 20, 2, '#a58560'); // step
  // A lantern over the door.
  px(ctx, 23, 20, 3, 3, '#ffe066');
  px(ctx, 24, 19, 1, 1, '#3d2a1c');
  // A lit window each side.
  for (const x of [7, 36]) {
    px(ctx, x - 1, 30, 7, 8, '#3d2a1c');
    px(ctx, x, 31, 5, 6, '#ffd27a');
    px(ctx, x + 2, 31, 1, 6, '#3d2a1c');
    px(ctx, x, 33, 5, 1, '#3d2a1c');
  }
  finish(ctx, 0, 0, W, H, 0.9, 4, 5);
  outlineFrames(ctx, W, H, 1);
  tex.refresh();
}

export function makeTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('tiles')) return;
  makeTiles(scene);
  makeHeroTextures(scene, styleOf(loadWardrobe().worn));
  makeCoin(scene);
  makeFx(scene);
  makeObjects(scene);
  makeMobs(scene);
  makePickups(scene);
  makeLodge(scene);
  makeSky(scene, 'sky', SKY_STOPS.sky);
  makeSky(scene, 'cave-sky', SKY_STOPS.cave);
  makeSky(scene, 'night-sky', SKY_STOPS.night);
  makeSky(scene, 'keep-sky', SKY_STOPS.keep);
  // Day: two hazy ranges, then a line of pines.
  makeRidges(scene, 'hills-far', [
    { colour: '#8ea6c0', shade: '#7c95b1', rim: '#a4b9cf', snow: '#edf2f7', height: 0.62, rough: 0.55, seed: 1.3 },
    { colour: '#637f97', shade: '#526c85', rim: '#7895ac', snow: null, height: 0.36, rough: 0.34, seed: 4.1 },
  ]);
  makeSpires(scene, 'hills-near', '#2c4f41', '#3d6955', 7, 46);
  // Night: the same land under moonlight.
  makeRidges(scene, 'night-far', [
    { colour: '#232a5c', shade: '#1a2049', rim: '#3d4788', snow: '#8f9bd6', height: 0.62, rough: 0.55, seed: 3.4 },
    { colour: '#161b40', shade: '#101433', rim: '#2a3268', snow: null, height: 0.36, rough: 0.34, seed: 0.6 },
  ]);
  makeSpires(scene, 'night-near', '#0c1028', '#1b2248', 11, 46);
  // Underground: rock spires near and far.
  makeRidges(scene, 'cave-far', [{ colour: '#1b1836', shade: '#141228', rim: '#2a2650', snow: null, height: 0.5, rough: 0.6, seed: 2.2 }]);
  makeSpires(scene, 'cave-near', '#100e22', '#1e1b3c', 5, 40);
  makeClouds(scene);
  makeSun(scene);
  makeVignette(scene);
  makeAbyss(scene);
  makeNightSky(scene);
  makeArches(scene, 'keep-far', '#2c1a22', '#3a242d', 10, 74);
  makeArches(scene, 'keep-near', '#221319', '#301c25', 16, 52);
  makeDecor(scene);
  makeClouds(scene);
}
