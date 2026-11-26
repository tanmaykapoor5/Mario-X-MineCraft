import * as Phaser from 'phaser';
import { TILE } from '../sim/constants.ts';
import type { Grid } from '../sim/grid.ts';
import type { WeatherState } from '../sim/weather.ts';

// Draws the weather over the play screen: falling rain and snow, banks of
// fog, a darkened sky, lightning, and snow settling on the ground. What the
// weather is, and how strong, comes from the game rules; this file only
// shows it.

/** What part of the world is on screen, and when. All in game pixels. */
export interface WeatherView {
  camX: number;
  camY: number;
  viewW: number;
  viewH: number;
  /** Steps played, with the fraction of the step being drawn. */
  time: number;
  grid: Grid;
  /** The last row of the area the player is in. */
  maxTy: number;
  /** False under a roof, where no snow lies. */
  outdoors: boolean;
  /** How far night has fallen, 0 to 1: a storm darkens less when it is dark already. */
  dark: number;
}

export interface WeatherDepths {
  /** Lightning, behind the land. */
  bolt: number;
  /** Snow lying on the ground, just over the tiles. */
  caps: number;
  /** The wash of colour over the world, and the fog banks. */
  tint: number;
  /** Rain and snow in the air, over everything. */
  drops: number;
}

const FOG_KEY = 'weather-fog';
const FOG_W = 256;
const FOG_H = 64;

const RAIN_DROPS = 70;
const STORM_DROPS = 150;
const SNOW_FLAKES = 170;
/** Steps for snow to settle fully, and to melt away again. */
const SNOW_SETTLE = 540;
const SNOW_MELT = 420;
const BOLT_STEPS = 9;
const FLASH_STEPS = 7;
/** Steps for rain to thicken into a storm, or thin out of one. */
const STORM_TURN = 180;

/** The colour laid over the world for each kind of weather, and how strongly. */
const TINT: Record<WeatherState['kind'], [colour: number, alpha: number]> = {
  clear: [0x000000, 0],
  rain: [0x16233c, 0.2],
  storm: [0x0a1028, 0.4],
  snow: [0xdce6f4, 0.12],
  fog: [0xc3cdd8, 0.34],
};

/** A fixed pseudo-random number in 0..1 for item `i`, so each drop keeps its own path. */
function rand(i: number, salt: number): number {
  const v = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return v - Math.floor(v);
}

const wrap = (v: number, size: number): number => ((v % size) + size) % size;

/** A colour part of the way from `a` to `b`. */
function mixColour(a: number, b: number, k: number): number {
  const part = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * k) << shift;
  return part(16) | part(8) | part(0);
}

function makeFogTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(FOG_KEY)) return;
  const tex = scene.textures.createCanvas(FOG_KEY, FOG_W, FOG_H);
  if (!tex) return;
  const ctx = tex.getContext();
  // Long thin slabs of mist, overlapping. Each is drawn twice so the
  // picture joins up with itself when it repeats sideways.
  for (let i = 0; i < 46; i++) {
    const w = 28 + Math.floor(rand(i, 1) * 70);
    const h = 3 + Math.floor(rand(i, 2) * 7);
    const x = Math.floor(rand(i, 3) * FOG_W);
    // Thicker towards the middle of the band.
    const y = Math.floor(FOG_H / 2 + (rand(i, 4) - 0.5) * (rand(i, 5) + 0.3) * (FOG_H - 12) - h / 2);
    ctx.fillStyle = `rgba(226, 233, 242, ${0.1 + rand(i, 6) * 0.1})`;
    ctx.fillRect(x, y, w, h);
    ctx.fillRect(x - FOG_W, y, w, h);
  }
  tex.refresh();
}

export class WeatherFx {
  private readonly tint: Phaser.GameObjects.Rectangle;
  private readonly drops: Phaser.GameObjects.Graphics;
  private readonly caps: Phaser.GameObjects.Graphics;
  private readonly boltGfx: Phaser.GameObjects.Graphics;
  private readonly fog: Phaser.GameObjects.TileSprite[] = [];
  /** How much snow lies on the ground, 0 to 1. */
  private cover = 0;
  /** How far rain has turned to storm, 0 to 1: it eases over, so nothing jumps. */
  private stormy = 0;
  private bolt: Array<[number, number]> = [];
  private boltLife = 0;
  /** Steps left of the sheet of light that comes with a bolt. */
  private flashLife = 0;

  constructor(scene: Phaser.Scene, depth: WeatherDepths) {
    makeFogTexture(scene);
    this.boltGfx = scene.add.graphics().setDepth(depth.bolt);
    this.caps = scene.add.graphics().setDepth(depth.caps);
    this.tint = scene.add.rectangle(0, 0, 4, 4, 0x000000).setOrigin(0, 0).setDepth(depth.tint).setVisible(false);
    for (let i = 0; i < 2; i++) {
      this.fog.push(scene.add.tileSprite(0, 0, FOG_W, FOG_H, FOG_KEY).setOrigin(0, 0).setDepth(depth.tint).setVisible(false));
    }
    this.drops = scene.add.graphics().setDepth(depth.drops);
  }

  /** How much snow is lying, for checks. */
  get snowCover(): number {
    return this.cover;
  }

  /** Start a flash of lightning somewhere in the sky on screen. */
  strike(view: WeatherView): void {
    const x0 = view.camX + view.viewW * (0.15 + Math.random() * 0.7);
    const reach = view.viewH * (0.34 + Math.random() * 0.22);
    const pieces = 7;
    this.bolt = [];
    let x = x0;
    for (let i = 0; i <= pieces; i++) {
      this.bolt.push([x, view.camY - 4 + (reach * i) / pieces]);
      x += (Math.random() - 0.5) * 26;
    }
    this.boltLife = BOLT_STEPS;
    this.flashLife = FLASH_STEPS;
  }

  /** One step of the game clock: snow settles or melts, a bolt fades. */
  step(state: WeatherState): void {
    if (state.kind === 'snow' && state.strength > 0.3) this.cover = Math.min(1, this.cover + state.strength / SNOW_SETTLE);
    else this.cover = Math.max(0, this.cover - 1 / SNOW_MELT);
    if (this.boltLife > 0) this.boltLife--;
    if (this.flashLife > 0) this.flashLife--;
    const want = state.kind === 'storm' ? 1 : 0;
    this.stormy += Math.max(-1 / STORM_TURN, Math.min(1 / STORM_TURN, want - this.stormy));
  }

  /** Forget lying snow and any bolt, for a new level or a new room. */
  reset(): void {
    this.cover = 0;
    this.boltLife = 0;
    this.flashLife = 0;
    this.stormy = 0;
  }

  draw(state: WeatherState, view: WeatherView): void {
    const { camX, camY, viewW, viewH, time } = view;
    const s = state.strength;

    // The wash of colour.
    const wet = state.kind === 'rain' || state.kind === 'storm';
    const k = this.stormy;
    // Rain and storm share one wash, darkening as the storm comes on.
    const [colour, full] = wet ? [mixColour(TINT.rain[0], TINT.storm[0], k), TINT.rain[1] + (TINT.storm[1] - TINT.rain[1]) * k] : TINT[state.kind];
    // At night the wash is thinner, or a storm after dark would hide the pits and the mobs.
    const alpha = wet ? full * (1 - 0.55 * view.dark) : full;
    this.tint.setVisible(alpha * s > 0.003);
    if (this.tint.visible) {
      this.tint.setFillStyle(colour, 1).setPosition(camX, camY).setDisplaySize(viewW + 2, viewH + 2).setAlpha(alpha * s);
    }

    // Fog: two banks drifting at different speeds, low and middle.
    const foggy = state.kind === 'fog' && s > 0.01;
    this.fog.forEach((bank, i) => {
      bank.setVisible(foggy);
      if (!foggy) return;
      bank
        .setSize(viewW + 2, FOG_H)
        .setPosition(camX, camY + viewH * (i === 0 ? 0.5 : 0.18))
        .setAlpha(s * (i === 0 ? 0.7 : 0.5));
      bank.tilePositionX = camX * (i === 0 ? 0.5 : 0.25) + time * (i === 0 ? 0.22 : 0.1);
      bank.setScale(1, i === 0 ? 1.6 : 1.2);
    });

    // The highest ground in each column on screen: where snow lies and rain splashes.
    const g = this.drops;
    g.clear();
    const c = this.caps;
    c.clear();
    const raining = wet && s > 0.01;
    const lying = view.outdoors && this.cover > 0.01;
    const surfaces = lying || raining ? this.surfaces(view) : [];

    if (lying) {
      for (const [tx, ty] of surfaces) {
        // Lying snow: a white line that thickens, a little uneven from tile to tile.
        const deep = this.cover > 0.5 + rand(tx, 9) * 0.35 ? 3 : this.cover > 0.2 ? 2 : 1;
        c.fillStyle(0xf2f6fc, Math.min(1, this.cover * 1.4));
        c.fillRect(tx * TILE, ty * TILE - (deep - 1), TILE, deep);
        if (this.cover > 0.7 && rand(tx, 11) > 0.5) c.fillRect(tx * TILE + 3 + Math.floor(rand(tx, 12) * 6), ty * TILE - deep, 5, 1);
      }
    }

    if (raining) {
      const count = Math.round((RAIN_DROPS + (STORM_DROPS - RAIN_DROPS) * k) * s);
      const slant = 0.2 + 0.22 * k;
      const spanX = viewW + 60;
      const spanY = viewH + 30;
      g.lineStyle(1, mixColour(0xbcd3f5, 0xa9c4f0, k), 0.5 + 0.12 * k);
      for (let i = 0; i < count; i++) {
        const speed = (4.1 + 1.1 * k) * (0.75 + rand(i, 1) * 0.5);
        const len = 5 + rand(i, 2) * 5;
        // Each drop keeps its own lane in the world, so the rain does not
        // slide along with the camera.
        const y = wrap(rand(i, 3) * spanY + time * speed - camY, spanY) - 15;
        const x = wrap(rand(i, 4) * spanX - time * speed * slant - camX, spanX) - 30;
        g.lineBetween(camX + x, camY + y, camX + x - len * slant, camY + y + len);
      }
      // Splashes where it lands.
      g.fillStyle(0xdbe8ff, 0.7);
      const beat = Math.floor(time / 4);
      for (const [tx, ty] of surfaces) {
        if (rand(tx * 31 + beat, 5) > 0.3 * s) continue;
        const px = tx * TILE + Math.floor(rand(tx * 17 + beat, 6) * (TILE - 3));
        g.fillRect(px, ty * TILE - 1, 1, 1);
        g.fillRect(px + 2, ty * TILE - 2, 1, 1);
      }
    }

    if (state.kind === 'snow' && s > 0.01) {
      const count = Math.round(SNOW_FLAKES * s);
      const spanX = viewW + 40;
      const spanY = viewH + 20;
      for (let i = 0; i < count; i++) {
        const speed = 0.35 + rand(i, 1) * 0.6;
        const big = rand(i, 2) > 0.72;
        const sway = Math.sin(time * 0.03 + i * 1.7) * (4 + rand(i, 5) * 6);
        const y = wrap(rand(i, 3) * spanY + time * speed - camY, spanY) - 10;
        const x = wrap(rand(i, 4) * spanX + sway - time * 0.12 - camX, spanX) - 20;
        g.fillStyle(0xffffff, big ? 0.95 : 0.7);
        g.fillRect(camX + Math.round(x), camY + Math.round(y), big ? 2 : 1, big ? 2 : 1);
      }
    }

    // Lightning: a sheet of pale light over everything, gone in a blink. Drawn
    // here, not as a camera flash, so it never gets in the way of the flash
    // that shows a hit.
    if (this.flashLife > 0) {
      g.fillStyle(0xdbe6ff, 0.5 * (this.flashLife / FLASH_STEPS));
      g.fillRect(camX - 1, camY - 1, viewW + 2, viewH + 2);
    }
    // And a forked line that flickers out.
    const b = this.boltGfx;
    b.clear();
    if (this.boltLife > 0 && this.bolt.length > 1) {
      const fade = this.boltLife / BOLT_STEPS;
      const on = this.boltLife > BOLT_STEPS - 3 || this.boltLife % 2 === 0;
      if (on) {
        b.lineStyle(3, 0x9fb6ff, 0.35 * fade);
        this.trace(b);
        b.lineStyle(1, 0xffffff, Math.min(1, 0.5 + fade));
        this.trace(b);
      }
    }
  }

  private trace(g: Phaser.GameObjects.Graphics): void {
    for (let i = 1; i < this.bolt.length; i++) {
      const [x0, y0] = this.bolt[i - 1]!;
      const [x1, y1] = this.bolt[i]!;
      g.lineBetween(x0, y0, x1, y1);
    }
  }

  /** For each column on screen, the row of the highest solid tile open to the sky. */
  private surfaces(view: WeatherView): Array<[number, number]> {
    const out: Array<[number, number]> = [];
    const grid = view.grid;
    const tx0 = Math.max(0, Math.floor(view.camX / TILE));
    const tx1 = Math.min(grid.w - 1, Math.floor((view.camX + view.viewW) / TILE));
    const ty0 = Math.max(0, Math.floor(view.camY / TILE));
    const ty1 = Math.min(view.maxTy, Math.floor((view.camY + view.viewH) / TILE));
    for (let tx = tx0; tx <= tx1; tx++) {
      // A column whose top is already inside the ground has no open surface.
      if (grid.isSolid(tx, ty0)) continue;
      for (let ty = ty0 + 1; ty <= ty1; ty++) {
        if (grid.isSolid(tx, ty)) {
          out.push([tx, ty]);
          break;
        }
      }
    }
    return out;
  }

  destroy(): void {
    this.tint.destroy();
    this.drops.destroy();
    this.caps.destroy();
    this.boltGfx.destroy();
    for (const bank of this.fog) bank.destroy();
    this.fog.length = 0;
  }
}
