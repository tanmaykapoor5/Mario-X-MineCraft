import * as Phaser from 'phaser';
import { EXTRA_LEVELS, LEVELS } from '../levels/index.ts';
import { createCamera, stepCamera, type Camera } from '../sim/camera.ts';
import { MAX_RUN, STEP_MS, TILE } from '../sim/constants.ts';
import { BOSS_HP, type Arrow, type Bomb, type Enemy } from '../sim/enemy.ts';
import { Tile } from '../sim/grid.ts';
import { LODGE_OFFSET, lodgeDoorX, standAt, type LevelFactory } from '../sim/level.ts';
import type { WeatherKind } from '../sim/weather.ts';
import { WeatherFx, type WeatherView } from './weatherFx.ts';
import { deposit, earnedIn, loadWardrobe, saveWardrobe } from './wardrobe.ts';
import { createPlayer } from '../sim/player.ts';
import {
  BUMP_FRAMES,
  NO_WORLD_INPUT,
  RECIPES,
  TNT_SLOT,
  areaBounds,
  blockCount,
  craft,
  createWorld,
  giveUp,
  TREASURE_COINS,
  nightness,
  weatherNow,
  stepWorld,
  type Cell,
  type Pickup,
  type Shot,
  type Wave,
  type World,
  type WorldEvent,
  type WorldInput,
} from '../sim/world.ts';
import {
  ABYSS_H,
  BACKDROP,
  BEETLE_OFFSET_X,
  BEETLE_OFFSET_Y,
  BACKDROP_KEYS,
  BOSS_OFFSET_X,
  BOSS_OFFSET_Y,
  CLOUDS_H,
  CLOUDS_W,
  COIN_FRAMES,
  FxFrame,
  HILLS_H,
  HILLS_W,
  MOB_OFFSET_X,
  MOB_OFFSET_Y,
  STARS_H,
  STARS_W,
  makeTextures,
  tileColours,
  tileFrameFor,
  type HeroFrame,
  type Theme,
  LODGE_ART_H,
} from './art.ts';
import { audio, type SfxName, type SongName } from './audio.ts';
import { InputReader } from './input.ts';
import { isTouchDevice, mountTouchControls } from './touch.ts';
import { PixelText } from './pixelfont.ts';

// The view shows at most this many world pixels; the zoom is the smallest
// whole number that keeps it within these limits, so pixels stay square.
const MAX_VIEW_W = 480;
const MAX_VIEW_H = 270;
const MIN_VIEW_W = 256;

const MAX_FRAME_MS = 100; // longer frames (tab switch, hitch) are cut to this
const MAX_PARTICLES = 240;

const DEPTH = {
  sky: -40,
  sun: -35,
  clouds: -30,
  far: -20,
  near: -10,
  abyss: -5,
  props: -2,
  heroInTube: -1,
  tiles: 0,
  coins: 1,
  bump: 2,
  mover: 3,
  crack: 4,
  shadows: 5,
  glow: 6,
  mobs: 8,
  arrows: 9,
  hero: 10,
  shots: 11,
  night: 13,
  light: 14,
  particles: 15,
  floaters: 16,
  cursor: 20,
} as const;

export interface DebugState {
  level: string;
  area: string;
  mode: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  coins: number;
  lives: number;
  hearts: number;
  blocks: number;
  score: number;
  timeLeft: number;
  ammo: number;
  invisible: number;
  enemies: number;
  checkpoint: number;
  camX: number;
  camY: number;
  zoom: number;
  viewW: number;
  viewH: number;
  steps: number;
  fps: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  colour: number;
  gravity: number;
}

/** An expanding shock-wave circle. */
interface Ring {
  x: number;
  y: number;
  t: number;
  life: number;
  radius: number;
}

interface Floater {
  text: PixelText;
  x: number;
  y: number;
  life: number;
}

interface CoinPop {
  sprite: Phaser.GameObjects.Sprite;
  x: number;
  y: number;
  t: number;
}

function hex(colour: string): number {
  return parseInt(colour.slice(1), 16);
}

/** The sound each kind of event makes, where one sound always fits. */
/** Steps a sword stroke stays on screen. */
const SLASH_STEPS = 9;

/** What the player is told when the weather turns. */
const WEATHER_NOTE: Record<WeatherKind, string> = {
  clear: 'THE SKY CLEARS',
  rain: 'RAIN. FUSES BURN SLOWLY',
  storm: 'A STORM BREAKS',
  snow: 'SNOW. THE MOBS SLOW DOWN',
  fog: 'FOG. THE MOBS SEE LESS FAR',
};

/** The throw the hero gets on losing a life: speed up, and pull down, in pixels a step. */
const DYING_POP = 3.2;
const DYING_GRAVITY = 0.17;

const EVENT_SOUND: Partial<Record<WorldEvent['type'], SfxName>> = {
  jump: 'jump',
  bump: 'bump',
  coin: 'coin',
  mined: 'break',
  placed: 'place',
  checkpoint: 'checkpoint',
  'pipe-in': 'tube',
  flag: 'flag',
  enter: 'tube',
  life: 'life',
  die: 'die',
  hurt: 'hurt',
  stomp: 'stomp',
  explode: 'explode',
  'fuse-cancel': 'fizzle',
  pound: 'pound',
  draw: 'bow',
  arrow: 'arrow',
  'arrow-stick': 'thud',
  'shot-hit': 'zap',
  grow: 'grow',
  shrink: 'shrink',
  summon: 'summon',
  'boss-slam': 'slam',
  kick: 'kick',
  'shell-bounce': 'thud',
  burn: 'explode',
  hurry: 'hurry',
  'time-up': 'die',
  'tnt-lit': 'fuse',
  'tnt-explode': 'explode',
  nightfall: 'night',
  daybreak: 'checkpoint',
  item: 'item',
  'invisible-end': 'wear-off',
  complete: 'clear',
  gameover: 'gameover',
  'boss-windup': 'boss-warn',
  'boss-throw': 'arrow',
  'boss-charge': 'boss-warn',
  'boss-stun': 'boss-stun',
  'boss-hit': 'boss-hit',
  'bomb-explode': 'explode',
  'bomb-throw': 'throw',
  slash: 'slash',
  unearth: 'unearth',
  treasure: 'treasure',
  'treasure-all': 'life',
  'stalker-windup': 'warn',
  'stalker-lunge': 'whoosh',
  'stalker-dodge': 'whoosh',
  'gate-open': 'gate',
};

/** What picking each thing up looks and sounds like. */
const PICKUP_FX: Record<Pickup['kind'], { text: string; colour: string; tint: number; sfx: SfxName | null }> = {
  flower: { text: '+1 HEART', colour: '#ff8fb8', tint: 0xff7eb6, sfx: 'flower' },
  bolt: { text: 'INVISIBLE!', colour: '#ffe066', tint: 0xffd23f, sfx: 'bolt' },
  grow: { text: 'GROW!', colour: '#a9d46c', tint: 0xe0b030, sfx: null },
  blaster: { text: 'INFERNO GUN!', colour: '#ffb347', tint: 0xff8b3c, sfx: 'blaster' },
  life: { text: '+1 LIFE', colour: '#ff8fa0', tint: 0xe0b030, sfx: null },
  powder: { text: '+1 POWDER', colour: '#c9c0b4', tint: 0x8a7a6a, sfx: 'item' },
  arrows: { text: '+3 ARROWS', colour: '#d8dce8', tint: 0xd8dce8, sfx: 'item' },
  sword: { text: 'SWORD! FIRE UP CLOSE TO SWING', colour: '#dfe6f0', tint: 0xdfe6f0, sfx: 'blaster' },
  bombs: { text: '+3 BOMBS', colour: '#ffb347', tint: 0xff8b3c, sfx: 'item' },
  // Treasure has its own note, with the count, from the 'treasure' event.
  treasure: { text: '', colour: '#ffe066', tint: 0xffd23f, sfx: null },
};

const THEME_SONG: Record<Theme, SongName> = { sky: 'greenway', cave: 'hollow', night: 'ridge', keep: 'keep' };

export const PAUSE_ITEMS = ['resume', 'restart', 'sound', 'music', 'controls', 'quit'] as const;
export type PauseItem = (typeof PAUSE_ITEMS)[number];

/** What the play scene is started with. */
export interface PlayData {
  level?: number;
  lives?: number;
  coins?: number;
  score?: number;
  /** Frames played in earlier levels, for the final time. */
  time?: number;
}

export class PlayScene extends Phaser.Scene {
  world!: World;
  zoom = 1;
  helpOn = false;
  /** Which level is being played, counting from 0; -1 for a test level. */
  levelIndex = 0;
  readonly levelCount = LEVELS.length;
  paused = false;
  menuIndex = 0;
  /** The last level has been cleared and the win screen is up. */
  victory = false;
  /** The crafting menu is open, and which recipe is picked. */
  craftOn = false;
  craftIndex = 0;
  /** Frames since the level began, for the level name card. */
  introTimer = 0;
  /** Frames played in earlier levels. */
  timeBefore = 0;

  private factory: LevelFactory = LEVELS[0]!;
  private carry: PlayData = {};
  private leaving = false;
  /** Frames the game holds still after a heavy hit. */
  private freeze = 0;
  private squashX = 1;
  private squashY = 1;
  private removeTouch: (() => void) | null = null;
  private stars: Phaser.GameObjects.TileSprite | null = null;
  private moon: Phaser.GameObjects.Image | null = null;
  private sun: Phaser.GameObjects.Image | null = null;
  private abyss: Phaser.GameObjects.Image | null = null;
  private nightShade: Phaser.GameObjects.Rectangle | null = null;
  private weatherFx: WeatherFx | null = null;
  /** Coins this level added to the wardrobe's bank when it was cleared. */
  banked = 0;
  /** Steps until the thunder that follows a flash of lightning. */
  private thunderIn = 0;
  private shadowGfx!: Phaser.GameObjects.Graphics;
  private torches: Phaser.GameObjects.Sprite[] = [];
  /** The fuse count last heard for each lit mob. */
  private fuseSeen = new WeakMap<Enemy, number>();
  private bombSprites = new Map<Bomb, Phaser.GameObjects.Image>();
  private waveSprites = new Map<Wave, Phaser.GameObjects.Image>();
  private glows: Phaser.GameObjects.Image[] = [];

  private cam!: Camera;
  private inputReader!: InputReader;

  private layer!: Phaser.Tilemaps.TilemapLayer;
  private hero!: Phaser.GameObjects.Sprite;
  private backdrops = new Map<Theme, {
    sky: Phaser.GameObjects.Image;
    far: Phaser.GameObjects.TileSprite;
    near: Phaser.GameObjects.TileSprite;
  }>();
  private clouds!: Phaser.GameObjects.TileSprite;
  private coinSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private bumpSprites = new Map<number, Phaser.GameObjects.Sprite>();
  private moverSprites: Phaser.GameObjects.TileSprite[] = [];
  private checkpointSprites: Phaser.GameObjects.Sprite[] = [];
  private banner: Phaser.GameObjects.Image | null = null;
  private crack!: Phaser.GameObjects.Sprite;
  private cursor!: Phaser.GameObjects.Sprite;
  private particleGfx!: Phaser.GameObjects.Graphics;
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private coinPops: CoinPop[] = [];
  private rings: Ring[] = [];
  /** Sword strokes being drawn. */
  private slashes: Array<{ x: number; y: number; dir: 1 | -1; t: number }> = [];
  private enemySprites = new Map<number, Phaser.GameObjects.Sprite>();
  private prevEnemies = new Map<number, [number, number]>();
  private arrowSprites = new Map<Arrow, Phaser.GameObjects.Image>();
  private shotSprites = new Map<Shot, Phaser.GameObjects.Image>();
  private pickupSprites = new Map<Pickup, Phaser.GameObjects.Sprite>();

  private viewW = MAX_VIEW_W;
  private viewH = MAX_VIEW_H;

  private accumulator = 0;
  private steps = 0;
  private runPhase = 0;

  // Previous-step values, for drawing smoothly between simulation steps.
  private prevX = 0;
  private prevY = 0;
  private prevCamX = 0;
  private prevCamY = 0;
  private prevMovers: Array<[number, number]> = [];
  /** Where the camera was last drawn; the mouse is read against this. */
  private drawnCamX = 0;
  private drawnCamY = 0;

  private debugEl: HTMLElement | null = null;
  private debugOn = false;
  /** Set by the test hook: the game then only advances when told to. */
  private scripted = false;

  constructor() {
    super('play');
  }

  // ------------------------------------------------------------ set-up

  init(data: PlayData): void {
    // The same scene object is reused for every level, so everything that
    // describes one play-through of a level is reset here.
    const named = new URLSearchParams(location.search).get('level');
    let index = Number.isInteger(data.level) ? (data.level as number) : 0;
    this.factory = LEVELS[index] ?? LEVELS[0]!;
    // (-1 is the extra level named in the address, when it is restarted.)
    if ((data.level === undefined || data.level === -1) && named) {
      // `?level=2` or `?level=test` jumps straight to a level, for testing.
      const n = Number(named);
      if (Number.isInteger(n) && n >= 1 && n <= LEVELS.length) {
        index = n - 1;
        this.factory = LEVELS[index]!;
      } else if (EXTRA_LEVELS[named]) {
        index = -1;
        this.factory = EXTRA_LEVELS[named]!;
      }
    }
    this.levelIndex = index >= LEVELS.length ? 0 : index;
    this.carry = data;
    this.banked = 0;
    this.timeBefore = Math.max(0, data.time ?? 0);
    this.helpOn = false;
    this.paused = false;
    this.menuIndex = 0;
    this.craftOn = false;
    this.craftIndex = 0;
    this.victory = false;
    this.introTimer = 0;
    this.leaving = false;
    this.freeze = 0;
    this.squashX = 1;
    this.squashY = 1;
    this.accumulator = 0;
    this.steps = 0;
    this.runPhase = 0;
    this.scripted = false;
    this.debugOn = false;
  }

  create(): void {
    makeTextures(this);
    this.world = createWorld(this.factory, { lives: this.carry.lives, coins: this.carry.coins, score: this.carry.score });
    const w = this.world;
    const grid = w.grid;

    // Backgrounds, back to front. Each frame these are moved to the camera's
    // top-left corner and their texture offsets set by hand for parallax.
    const strip = (key: string, depth: number): Phaser.GameObjects.TileSprite =>
      this.add.tileSprite(0, 0, HILLS_W, HILLS_H, key).setOrigin(0, 0).setDepth(depth);
    this.backdrops.clear();
    for (const area of w.level.areas) {
      if (this.backdrops.has(area.theme)) continue;
      const [sky, far, near] = BACKDROP_KEYS[area.theme];
      this.backdrops.set(area.theme, {
        sky: this.add.image(0, 0, sky).setOrigin(0, 0).setDepth(DEPTH.sky),
        far: strip(far, DEPTH.far),
        near: strip(near, DEPTH.near),
      });
    }
    this.clouds = this.add.tileSprite(0, 0, CLOUDS_W, CLOUDS_H, 'clouds').setOrigin(0, 0).setDepth(DEPTH.clouds);
    this.stars = this.add.tileSprite(0, 0, STARS_W, STARS_H, 'stars').setOrigin(0, 0).setDepth(DEPTH.clouds);
    this.moon = this.add.image(0, 0, 'moon').setOrigin(0, 0).setDepth(DEPTH.clouds);
    this.sun = this.add.image(0, 0, 'sun').setOrigin(0.5, 0.5).setDepth(DEPTH.sun);
    this.abyss = this.add.image(0, 0, 'abyss').setOrigin(0, 0).setDepth(DEPTH.abyss);
    // Night falls as a dark blue wash over the world; lights are drawn above it.
    this.nightShade = this.add.rectangle(0, 0, 4, 4, 0x070b26).setOrigin(0, 0).setDepth(DEPTH.night).setAlpha(0);
    // Rain, snow, fog and lightning.
    this.weatherFx = new WeatherFx(this, { bolt: DEPTH.clouds + 1, caps: DEPTH.crack + 0.5, tint: DEPTH.night + 0.5, drops: DEPTH.particles + 0.5 });
    this.thunderIn = 0;

    // Tiles.
    const data: number[][] = [];
    for (let ty = 0; ty < grid.h; ty++) {
      const row: number[] = [];
      for (let tx = 0; tx < grid.w; tx++) row.push(tileFrameFor(grid, tx, ty, this.themeAt(tx, ty)));
      data.push(row);
    }
    const map = this.make.tilemap({ data, tileWidth: TILE, tileHeight: TILE });
    const tileset = map.addTilesetImage('tiles', 'tiles', TILE, TILE, 0, 0);
    if (!tileset) throw new Error('Tileset image missing');
    const layer = map.createLayer(0, tileset, 0, 0);
    if (!layer) throw new Error('Tile layer could not be created');
    this.layer = layer as Phaser.Tilemaps.TilemapLayer;
    this.layer.setDepth(DEPTH.tiles);

    // Keep the picture in step with the grid when cells change.
    grid.onChange = (tx, ty) => {
      this.refreshTile(tx, ty);
      this.refreshTile(tx, ty + 1); // grass and tube tops depend on the cell above
      this.refreshTile(tx + 1, ty); // tube halves depend on the cell to the left
      this.syncCoin(tx, ty);
    };
    grid.onReset = () => this.rebuildFromGrid();
    this.rebuildCoins();

    // Scenery. Torches flicker; the rest stand still.
    this.torches = [];
    this.glows = [];
    for (const d of w.level.decor) {
      const frame = d.kind === 'torch' ? 'torch0' : d.kind;
      // Each piece is 16 x 32: ground pieces stand on their row, banners hang from theirs.
      const y = d.kind === 'banner' ? d.ty * TILE : (d.ty - 2) * TILE;
      const sprite = this.add.sprite(d.tx * TILE, y, 'decor', frame).setOrigin(0, 0).setDepth(DEPTH.props);
      if (d.kind === 'torch') {
        this.torches.push(sprite);
        // A pool of warm light around each flame.
        this.glows.push(
          this.add.image(d.tx * TILE + 8, y + 10, 'glow').setDepth(DEPTH.light).setBlendMode(Phaser.BlendModes.ADD).setScale(1.4),
        );
      }
    }

    // Level objects.
    for (const c of w.level.checkpoints) {
      this.checkpointSprites.push(
        this.add.sprite(c.tx * TILE, (c.ty - 2) * TILE, 'checkpoint', 'cp0').setOrigin(0, 0).setDepth(DEPTH.props),
      );
    }
    const f = w.level.flag;
    if (f) {
      const top = (f.ty - f.height) * TILE;
      this.add
        .tileSprite(f.tx * TILE, top + TILE, TILE, (f.height - 1) * TILE, 'flag-pole')
        .setOrigin(0, 0)
        .setDepth(DEPTH.props);
      this.add.image(f.tx * TILE, top, 'flag-cap').setOrigin(0, 0).setDepth(DEPTH.props);
      this.banner = this.add.image(0, 0, 'flag-banner').setOrigin(0, 0).setDepth(DEPTH.props);
      // The lodge the hero walks into once the flag is taken.
      const lodgeX = (f.tx + LODGE_OFFSET) * TILE;
      this.add.image(lodgeX, f.ty * TILE - LODGE_ART_H, 'lodge').setOrigin(0, 0).setDepth(DEPTH.props);
      this.glows.push(
        this.add.image(lodgeDoorX(f.tx), f.ty * TILE - 14, 'glow').setDepth(DEPTH.light).setBlendMode(Phaser.BlendModes.ADD).setScale(1.2),
      );
    }
    for (const pl of w.platforms) {
      this.moverSprites.push(this.add.tileSprite(pl.x, pl.y, pl.w, pl.h, 'mover').setOrigin(0, 0).setDepth(DEPTH.mover));
      this.prevMovers.push([pl.x, pl.y]);
    }

    this.crack = this.add.sprite(0, 0, 'fx', `f${FxFrame.CRACK1}`).setOrigin(0, 0).setDepth(DEPTH.crack).setVisible(false);
    this.cursor = this.add.sprite(0, 0, 'fx', `f${FxFrame.CURSOR_MINE}`).setOrigin(0, 0).setDepth(DEPTH.cursor).setVisible(false);
    this.particleGfx = this.add.graphics().setDepth(DEPTH.particles);
    this.shadowGfx = this.add.graphics().setDepth(DEPTH.shadows);
    // The hero is anchored at the feet so squash and stretch stay grounded.
    this.hero = this.add.sprite(0, 0, 'hero', 'idle').setOrigin(0.5, 1).setDepth(DEPTH.hero);

    this.cameras.main.setRoundPixels(false);

    this.inputReader = new InputReader(this.game.canvas);
    this.inputReader.toCell = (cx, cy) => this.cellAtPage(cx, cy);
    this.debugEl = document.getElementById('debug');
    if (this.debugEl) this.debugEl.style.display = 'none';

    this.inputReader.flush();
    if (isTouchDevice()) this.removeTouch = mountTouchControls(this.inputReader);

    this.layout();
    this.snapCamera(false);
    this.cameras.main.fadeIn(350, 0, 0, 0);
    this.playThemeMusic();

    this.scale.on(Phaser.Scale.Events.RESIZE, this.onResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.onResize, this);
      this.inputReader.destroy();
      grid.onChange = null;
      grid.onReset = null;
      for (const fl of this.floaters) fl.text.destroy();
      this.floaters = [];
      this.coinSprites.clear();
      this.bumpSprites.clear();
      this.moverSprites = [];
      this.checkpointSprites = [];
      this.coinPops = [];
      this.particles = [];
      this.rings = [];
      this.slashes = [];
      this.prevMovers = [];
      this.enemySprites.clear();
      this.prevEnemies.clear();
      this.bombSprites.clear();
      this.waveSprites.clear();
      this.glows = [];
      this.backdrops.clear();
      this.torches = [];
      this.stars = null;
      this.moon = null;
      this.sun = null;
      this.abyss = null;
      this.nightShade = null;
      this.weatherFx = null;
      audio.ambience(null);
      this.removeTouch?.();
      this.removeTouch = null;
      this.arrowSprites.clear();
      this.shotSprites.clear();
      this.pickupSprites.clear();
    });

    if (!this.scene.isActive('hud')) this.scene.launch('hud');
    this.installTestHook();
  }

  /**
   * Hook for automated checks. Only present in development, or when the page
   * is opened with `?test` in the address.
   */
  private installTestHook(): void {
    if (!import.meta.env.DEV && !new URLSearchParams(location.search).has('test')) return;
    (window as unknown as { __game?: unknown }).__game = {
      ready: true,
      game: this.game,
      world: (): World => this.world,
      state: (): DebugState => this.debugState(),
      /** Run `frames` steps with the given buttons held, then redraw. */
      run: (frames: number, held: Partial<WorldInput> = {}): DebugState => {
        this.scripted = true;
        for (let i = 0; i < frames; i++) {
          this.fixedStep({ ...NO_WORLD_INPUT, ...held, jumpPressed: i === 0 && held.jump === true });
        }
        this.draw(1);
        return this.debugState();
      },
      /** Put the player on top of the given tile and re-aim the camera. */
      teleport: (tx: number, standOnTy: number): DebugState => {
        this.scripted = true;
        const at = standAt(tx, standOnTy);
        const ww = this.world;
        ww.player = createPlayer(at.x, at.y);
        ww.mode = 'play';
        ww.transit = null;
        ww.entered = false;
        ww.flagWait = 0;
        ww.flagRaise = 0;
        ww.big = false;
        ww.growPending = false;
        for (let i = 0; i < ww.level.areas.length; i++) {
          const a = ww.level.areas[i]!;
          if (tx >= a.tx && tx < a.tx + a.tw && standOnTy > a.ty && standOnTy <= a.ty + a.th) ww.area = i;
        }
        this.snapCamera(false);
        this.fixedStep({ ...NO_WORLD_INPUT });
        this.draw(1);
        return this.debugState();
      },
    };
  }

  private themeAt(tx: number, ty: number): Theme {
    for (const a of this.world.level.areas) {
      if (tx >= a.tx && tx < a.tx + a.tw && ty >= a.ty && ty < a.ty + a.th) return a.theme;
    }
    return 'cave';
  }

  private get theme(): Theme {
    return this.world.level.areas[this.world.area]!.theme;
  }

  /** Play the tune for where the player is; the boss has its own once it wakes. */
  private playThemeMusic(): void {
    const w = this.world;
    if (w.mode === 'complete' || w.mode === 'gameover' || this.victory) return;
    if (this.bossAwake()) audio.music('warden');
    // Level 1's night has the night tune.
    else audio.music(this.theme === 'sky' && nightness(w) > 0.5 ? 'ridge' : THEME_SONG[this.theme]);
  }

  private bossAwake(): boolean {
    const w = this.world;
    const p = w.player;
    return w.enemies.some((e) => e.kind === 'boss' && e.state !== 'dead' && Math.abs(e.x - p.x) < 15 * TILE);
  }

  /** The boss's health, while it is on the scene. */
  bossInfo(): { hp: number; max: number } | null {
    const boss = this.world.enemies.find((e) => e.kind === 'boss' && e.state !== 'dead');
    return boss && this.bossAwake() ? { hp: boss.hp, max: BOSS_HP } : null;
  }

  // ------------------------------------------------------------- menu

  setPaused(on: boolean): void {
    if (this.paused === on) return;
    const w = this.world;
    // Only a game in progress can be paused.
    if (on && (this.leaving || this.victory || w.mode === 'complete' || w.mode === 'gameover')) return;
    this.paused = on;
    this.menuIndex = 0;
    this.helpOn = false;
    this.craftOn = false; // the pause menu replaces the crafting menu, never joins it
    // Nothing pressed on one side of a menu carries over to the other.
    this.inputReader.flush();
    this.accumulator = 0;
    audio.duck(on);
    audio.sfx('pause');
  }

  /** Open or close the crafting menu. The game waits while it is open. */
  setCrafting(on: boolean): void {
    if (this.craftOn === on) return;
    if (on && (this.paused || this.leaving || this.victory || this.world.mode !== 'play')) return;
    this.craftOn = on;
    this.craftIndex = 0;
    this.helpOn = false;
    this.inputReader.flush();
    this.accumulator = 0;
    audio.sfx('pause');
  }

  /** Try to make the recipe at `index`. The HUD calls this for mouse clicks too. */
  craftChoose(index: number): void {
    this.craftIndex = index;
    if (craft(this.world, index)) {
      // The world has not stepped, so play its event here.
      audio.sfx('craft');
    } else {
      audio.sfx('thud');
    }
    this.world.events.length = 0;
  }

  /** Carry out a pause-menu choice. The HUD calls this for mouse clicks too. */
  choose(item: PauseItem): void {
    audio.sfx('select');
    switch (item) {
      case 'resume':
        this.setPaused(false);
        break;
      case 'restart':
        this.goTo({ level: this.levelIndex, lives: this.carry.lives, coins: this.carry.coins, score: this.carry.score, time: this.timeBefore });
        break;
      case 'sound':
        audio.setSfx(!audio.sfxOn);
        audio.sfx('select');
        break;
      case 'music':
        audio.setMusic(!audio.musicOn);
        break;
      case 'controls':
        this.helpOn = !this.helpOn;
        break;
      case 'quit':
        this.goTo(null);
        break;
    }
  }

  /** Fade out, then start a level, or the title screen for null. */
  private goTo(data: PlayData | null): void {
    if (this.leaving) return;
    this.leaving = true;
    this.paused = false;
    audio.duck(false);
    const cam = this.cameras.main;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (data) {
        this.scene.restart(data);
      } else {
        this.scene.stop('hud');
        this.scene.start('title');
      }
    });
    cam.fadeOut(280, 0, 0, 0);
  }

  /** The level-clear screen was dismissed: on to the next level, or the win screen. */
  private advance(): void {
    const w = this.world;
    const time = this.timeBefore + w.tick;
    if (this.levelIndex >= 0 && this.levelIndex + 1 < LEVELS.length) {
      this.goTo({ level: this.levelIndex + 1, lives: w.lives, coins: w.coins, score: w.score, time });
      return;
    }
    this.victory = true;
    this.introTimer = 0;
    this.timeBefore = time;
    audio.music(null);
    audio.sfx('victory');
  }

  /** Leave the win screen for the title. */
  finish(): void {
    if (this.victory && this.introTimer > 60) this.goTo(null);
  }

  /** Total frames played across the levels so far. */
  totalTime(): number {
    return this.victory ? this.timeBefore : this.timeBefore + this.world.tick;
  }

  // ------------------------------------------------- grid to picture

  private refreshTile(tx: number, ty: number): void {
    const grid = this.world.grid;
    if (!grid.inBounds(tx, ty)) return;
    const frame = tileFrameFor(grid, tx, ty, this.themeAt(tx, ty));
    if (frame < 0) {
      this.layer.removeTileAt(tx, ty, true, false);
      return;
    }
    this.layer.putTileAt(frame, tx, ty, false);
    // A tile is hidden while its stand-in hops (see drawBumps), and Phaser
    // keeps that when the tile is replaced. Make sure it shows.
    this.layer.getTileAt(tx, ty)?.setAlpha(1);
  }

  private syncCoin(tx: number, ty: number): void {
    const grid = this.world.grid;
    if (!grid.inBounds(tx, ty)) return;
    const key = grid.index(tx, ty);
    const have = this.coinSprites.get(key);
    const want = grid.get(tx, ty) === Tile.COIN;
    if (want && !have) {
      this.coinSprites.set(key, this.add.sprite(tx * TILE, ty * TILE, 'coin', 'c0').setOrigin(0, 0).setDepth(DEPTH.coins));
    } else if (!want && have) {
      have.destroy();
      this.coinSprites.delete(key);
    }
  }

  private rebuildCoins(): void {
    for (const s of this.coinSprites.values()) s.destroy();
    this.coinSprites.clear();
    const grid = this.world.grid;
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) {
        if (grid.get(tx, ty) === Tile.COIN) this.syncCoin(tx, ty);
      }
    }
  }

  /** The whole grid was replaced (a retry or restart): redraw everything. */
  private rebuildFromGrid(): void {
    const grid = this.world.grid;
    for (let ty = 0; ty < grid.h; ty++) {
      for (let tx = 0; tx < grid.w; tx++) this.refreshTile(tx, ty);
    }
    this.rebuildCoins();
    for (const s of this.bumpSprites.values()) s.destroy();
    this.bumpSprites.clear();
  }

  // ----------------------------------------------------------- layout

  private onResize(): void {
    this.layout();
    // Re-aim at once so a resize never leaves the view outside the level.
    stepCamera(this.cam, this.world.player, this.viewW, this.viewH, areaBounds(this.world));
    this.prevCamX = this.cam.x;
    this.prevCamY = this.cam.y;
  }

  /** Work out zoom and view size from the canvas size. */
  private layout(): void {
    const w = Math.max(1, this.scale.width);
    const h = Math.max(1, this.scale.height);
    let zoom = Math.max(1, Math.ceil(Math.max(w / MAX_VIEW_W, h / MAX_VIEW_H)));
    // Never so zoomed in that the view is narrower than a classic screen.
    zoom = Math.max(1, Math.min(zoom, Math.floor(w / MIN_VIEW_W)));
    this.zoom = zoom;
    this.viewW = w / zoom;
    this.viewH = h / zoom;

    const cam = this.cameras.main;
    cam.setViewport(0, 0, w, h);
    cam.setZoom(zoom);

    for (const set of this.backdrops.values()) {
      set.sky.setDisplaySize(this.viewW, this.viewH);
      set.far.setSize(this.viewW, HILLS_H);
      set.near.setSize(this.viewW, HILLS_H);
    }
    this.clouds.setSize(this.viewW, CLOUDS_H);
    this.stars?.setSize(this.viewW, this.viewH);
  }

  /** Aim the camera straight at the player, with no glide. */
  private snapCamera(fade: boolean): void {
    const w = this.world;
    this.cam = createCamera(w.player, this.viewW, this.viewH, areaBounds(w));
    this.prevX = w.player.x;
    this.prevY = w.player.y;
    this.prevCamX = this.cam.x;
    this.prevCamY = this.cam.y;
    this.cameras.main.setBackgroundColor(BACKDROP[this.theme]);
    if (fade) this.cameras.main.fadeIn(200, 0, 0, 0);
  }

  private cellAtPage(clientX: number, clientY: number): Cell | null {
    const canvas = this.game.canvas;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const px = ((clientX - rect.left) / rect.width) * canvas.width;
    const py = ((clientY - rect.top) / rect.height) * canvas.height;
    if (px < 0 || py < 0 || px >= canvas.width || py >= canvas.height) return null;
    return {
      tx: Math.floor((this.drawnCamX + px / this.zoom) / TILE),
      ty: Math.floor((this.drawnCamY + py / this.zoom) / TILE),
    };
  }

  /** The tip for where the player is standing, if any. */
  currentHint(): string | null {
    const w = this.world;
    if (w.mode !== 'play') return null;
    const col = Math.floor((w.player.x + w.player.w / 2) / TILE);
    for (const h of w.level.hints) {
      if (h.area === w.area && col >= h.tx0 && col <= h.tx1) return h.text;
    }
    return null;
  }

  // ------------------------------------------------------------- loop

  update(_time: number, delta: number): void {
    const raw = this.game.loop.rawDelta;
    let dt = Number.isFinite(raw) && raw > 0 ? raw : delta;
    // Displays tick at very nearly whole multiples of the step. Treating a
    // near-exact frame as exact stops slow drift causing a doubled or
    // skipped step now and then.
    for (const n of [1, 2]) {
      if (Math.abs(dt - STEP_MS * n) < 1.5) dt = STEP_MS * n;
    }
    this.accumulator += Math.min(dt, MAX_FRAME_MS);

    const keys = this.inputReader;
    // The mouse mines and builds only while the game itself is in play.
    keys.gameplayPointer = !(this.paused || this.craftOn || this.helpOn || this.victory || this.leaving);
    keys.pollPad();
    audio.update();

    if (keys.take('debug')) {
      this.debugOn = !this.debugOn;
      if (this.debugEl) this.debugEl.style.display = this.debugOn ? 'block' : 'none';
    }
    if (keys.take('mute')) {
      const on = !(audio.sfxOn || audio.musicOn);
      audio.setSfx(on);
      audio.setMusic(on);
    }
    // Leaving the window pauses the game rather than letting it run unseen.
    if (keys.take('blur') && !this.scripted) this.setPaused(true);
    // So does a phone held upright, which shows a "turn sideways" notice.
    if (this.removeTouch && window.innerHeight > window.innerWidth && !this.paused) this.setPaused(true);

    if (this.leaving) {
      keys.flush();
      this.accumulator = 0;
      this.draw(1);
      return;
    }

    if (this.victory) {
      // The win screen: any confirm goes back to the title.
      if (keys.take('confirm')) this.finish();
      this.introTimer++;
      keys.flush();
      this.accumulator = 0;
      this.draw(1);
      return;
    }

    if (keys.take('pause')) {
      if (this.craftOn) this.setCrafting(false);
      else if (this.helpOn && !this.paused) {
        this.helpOn = false;
        keys.flush();
      } else this.setPaused(!this.paused);
    }
    if (keys.take('help') && !this.paused && !this.craftOn) {
      this.helpOn = !this.helpOn;
      keys.flush();
    }
    if (keys.take('craft') && !this.paused) this.setCrafting(!this.craftOn);

    if (this.craftOn) {
      if (keys.take('up')) {
        this.craftIndex = (this.craftIndex + RECIPES.length - 1) % RECIPES.length;
        audio.sfx('move');
      }
      if (keys.take('down')) {
        this.craftIndex = (this.craftIndex + 1) % RECIPES.length;
        audio.sfx('move');
      }
      if (keys.take('confirm')) this.craftChoose(this.craftIndex);
      keys.flush();
      this.accumulator = 0;
      this.draw(1);
      return;
    }

    if (this.paused) {
      if (this.helpOn) {
        if (keys.take('confirm')) this.helpOn = false;
      } else {
        if (keys.take('up')) {
          this.menuIndex = (this.menuIndex + PAUSE_ITEMS.length - 1) % PAUSE_ITEMS.length;
          audio.sfx('move');
        }
        if (keys.take('down')) {
          this.menuIndex = (this.menuIndex + 1) % PAUSE_ITEMS.length;
          audio.sfx('move');
        }
        if (keys.take('confirm')) this.choose(PAUSE_ITEMS[this.menuIndex]!);
      }
      keys.flush();
      this.accumulator = 0;
      this.draw(1);
      return;
    }
    // Menu presses made during play mean nothing.
    keys.take('up');
    keys.take('down');
    keys.take('left');
    keys.take('right');
    keys.take('confirm');
    keys.take('any');

    if (keys.take('retry') && !this.helpOn) giveUp(this.world);
    // The next hotbar slot, for pads and touch screens without number keys.
    if (keys.take('cycle')) keys.pendingSelect = (this.world.slot + 1) % (TNT_SLOT + 1);

    // The game waits while the controls panel is open, and forgets
    // anything pressed behind it.
    if (this.scripted || this.helpOn) {
      if (this.helpOn) keys.flush();
      this.accumulator = 0;
      this.draw(1);
      return;
    }
    while (this.accumulator >= STEP_MS) {
      this.accumulator -= STEP_MS;
      this.fixedStep();
    }
    this.draw(this.accumulator / STEP_MS);
  }

  /** One 60 Hz tick of the game. All gameplay happens here. */
  private fixedStep(forced?: WorldInput): void {
    const w = this.world;
    this.introTimer++;
    if (this.freeze > 0) {
      // Hit-pause: the world holds still for a few frames so the hit lands.
      this.freeze--;
      this.prevX = w.player.x;
      this.prevY = w.player.y;
      this.prevCamX = this.cam.x;
      this.prevCamY = this.cam.y;
      return;
    }
    this.prevX = w.player.x;
    this.prevY = w.player.y;
    this.prevCamX = this.cam.x;
    this.prevCamY = this.cam.y;
    for (let i = 0; i < w.platforms.length; i++) {
      this.prevMovers[i] = [w.platforms[i]!.x, w.platforms[i]!.y];
    }
    this.prevEnemies.clear();
    for (const e of w.enemies) this.prevEnemies.set(e.id, [e.x, e.y]);

    stepWorld(w, forced ?? this.inputReader.sample());
    const jumped = this.handleEvents(w.events);
    this.weatherFx?.step(weatherNow(w));
    if (this.thunderIn > 0 && --this.thunderIn === 0) audio.sfx('thunder');

    if (jumped) {
      // The player was moved in one go: do not draw a glide between the two spots.
      this.snapCamera(true);
    } else {
      const follow = w.mode === 'play' || w.mode === 'flag' || w.mode === 'pipe';
      stepCamera(this.cam, w.player, this.viewW, this.viewH, areaBounds(w), follow);
    }
    if (w.player.onGround) this.runPhase += Math.abs(w.player.vx) * 0.11;
    this.squashX += (1 - this.squashX) * 0.22;
    this.squashY += (1 - this.squashY) * 0.22;

    // A lit fuse ticks, faster as it burns down.
    for (const e of w.enemies) {
      if (e.kind !== 'exploder' || e.state !== 'fuse' || e.fuse <= 0) continue;
      // Only while it is burning down: a fuse frozen by a menu, an end
      // screen or another room must not beep on every step.
      const burning = this.fuseSeen.get(e) !== e.fuse;
      this.fuseSeen.set(e, e.fuse);
      const every = e.fuse > 50 ? 12 : e.fuse > 24 ? 7 : 4;
      if (burning && e.fuse % every === 0) audio.sfx('fuse');
    }
    if (w.mining && w.mining.progress % 6 === 1) audio.sfx('mine');
    // Lava spits the odd ember. A few random cells in view are tried each step.
    for (let i = 0; i < 2 && this.particles.length < MAX_PARTICLES; i++) {
      const tx = Math.floor((this.cam.x + Math.random() * this.viewW) / TILE);
      const ty = Math.floor((this.cam.y + Math.random() * this.viewH) / TILE);
      if (w.grid.get(tx, ty) !== Tile.LAVA || w.grid.get(tx, ty - 1) === Tile.LAVA) continue;
      this.particles.push({
        x: tx * TILE + Math.random() * TILE,
        y: ty * TILE + 2,
        vx: (Math.random() - 0.5) * 0.4,
        vy: -0.6 - Math.random() * 0.8,
        life: 20 + Math.floor(Math.random() * 16),
        size: 1,
        colour: Math.random() < 0.5 ? 0xffd23f : 0xff8b3c,
        gravity: 0.03,
      });
    }
    // Flames leave a trail of embers.
    for (const shot of w.shots) {
      if (this.particles.length >= MAX_PARTICLES) break;
      const size = shot.big ? 8 : 4;
      this.particles.push({
        x: shot.x + size / 2 - Math.sign(shot.vx) * size,
        y: shot.y + size / 2 + (Math.random() - 0.5) * size,
        vx: -shot.vx * 0.08,
        vy: -0.2 - Math.random() * 0.3,
        life: shot.big ? 14 : 9,
        size: shot.big ? 2 : 1,
        colour: Math.random() < 0.5 ? 0xff8b3c : 0xffd23f,
        gravity: -0.01,
      });
    }
    if (this.steps % 30 === 0) this.playThemeMusic();

    this.stepEffects();
    this.steps++;
  }

  // ---------------------------------------------------------- effects

  /** React to what happened this step. Returns true if the player was moved to a new place. */
  private handleEvents(events: WorldEvent[]): boolean {
    let teleported = false;
    const p = this.world.player;
    for (const e of events) {
      const sound = EVENT_SOUND[e.type];
      if (sound) audio.sfx(sound);
      switch (e.type) {
        case 'mined': {
          const [a, b] = tileColours(e.id);
          this.burst(e.tx * TILE + 8, e.ty * TILE + 8, 9, [hex(a), hex(b)], 1.6, 2);
          break;
        }
        case 'placed':
          this.burst(e.tx * TILE + 8, e.ty * TILE + 8, 5, [0xf6d58a, 0xffffff], 0.9, 1);
          break;
        case 'coin':
          if (e.fromBlock) {
            const sprite = this.add.sprite(e.tx * TILE, e.ty * TILE, 'coin', 'c0').setOrigin(0, 0).setDepth(DEPTH.bump);
            this.coinPops.push({ sprite, x: e.tx * TILE, y: e.ty * TILE, t: 0 });
          } else {
            this.burst(e.tx * TILE + 8, e.ty * TILE + 8, 5, [0xfff2a8, 0xffd23f], 1.1, 1, 0.02);
          }
          break;
        case 'prize':
          if (e.kind === 'blocks') this.float(`+${e.amount} BLOCKS`, e.tx * TILE + 8, e.ty * TILE - 6, '#f6d58a');
          break;
        case 'land':
          if (e.speed > 2.2) {
            this.dust(p.x + p.w / 2, p.y + p.h, 4);
            audio.sfx('land');
            this.squashX = 1.25;
            this.squashY = 0.75;
          }
          break;
        case 'jump':
          this.dust(p.x + p.w / 2, p.y + p.h, 2);
          this.squashX = 0.8;
          this.squashY = 1.2;
          break;

        case 'checkpoint': {
          const c = this.world.level.checkpoints[e.index]!;
          this.burst(c.tx * TILE + 8, (c.ty - 2) * TILE + 6, 10, [0xffe066, 0xfffbe0], 1.4, 1, 0.03);
          this.float('CHECKPOINT', c.tx * TILE + 8, (c.ty - 3) * TILE, '#ffe066');
          break;
        }
        case 'flag':
          if (e.bonus > 0) this.float(`+${e.bonus} COINS`, p.x + p.w / 2, p.y - 10, '#ffd23f');
          if (e.timeBonus > 0) this.float(`TIME BONUS +${e.timeBonus}`, p.x + p.w / 2, p.y - 24, '#8df5b5');
          break;
        case 'life':
          this.float('+1 LIFE', p.x + p.w / 2, p.y - 10, '#ff8fa0');
          break;
        case 'die':
          this.freeze = 8;
          this.cameras.main.shake(160, 0.004);
          this.burst(p.x + p.w / 2, p.y + p.h / 2, 12, [0xff5d6c, 0xffffff, 0xffe066], 1.8, 2);
          break;
        case 'hurt':
          this.freeze = 5;
          this.cameras.main.shake(140, 0.006);
          this.cameras.main.flash(90, 255, 90, 90);
          this.burst(p.x + p.w / 2, p.y + p.h / 2, 8, [0xff5d6c, 0xffffff], 1.5, 2);
          break;
        case 'stomp':
          this.freeze = 3;
          this.squashX = 0.82;
          this.squashY = 1.18;
          this.burst(e.x, e.y + 4, 7, [0xffffff, 0xffe066], 1.3, 2);
          if (e.chain >= 2) this.float(`x${e.chain}`, e.x, e.y - 12, '#ffe066');
          break;
        case 'enemy-die': {
          if (e.kind === 'boss') {
            audio.sfx('boss-die');
            audio.music(null);
            this.freeze = 10;
            this.cameras.main.shake(700, 0.012);
            this.cameras.main.flash(160, 255, 255, 255);
            for (let i = 0; i < 4; i++) {
              this.burst(e.x + (i - 1.5) * 8, e.y + (i % 2) * 8 - 4, 22, [0xffd23f, 0xff8b3c, 0x7388b3, 0xffffff], 3, 3);
              this.rings.push({ x: e.x, y: e.y, t: -i * 5, life: 22, radius: 60 });
            }
            this.float('THE WARDEN FALLS!', e.x, e.y - 30, '#ffe066');
            break;
          }
          const colours = e.kind === 'chaser' ? [0xc8b6e2, 0x8c3b4a] : e.kind === 'archer' ? [0xefe9d6, 0x254a5c] : [0xe2553a, 0xffd23f];
          this.burst(e.x, e.y, 9, colours, 1.4, 2);
          break;
        }
        case 'boss-hit':
          this.freeze = 6;
          this.cameras.main.shake(180, 0.008);
          this.burst(e.x, e.y - 10, 14, [0x7ff3ff, 0xffffff, 0x7388b3], 2, 2);
          break;
        case 'boss-windup': {
          const boss = this.world.enemies.find((m) => m.kind === 'boss');
          if (boss) this.float(e.attack === 'charge' ? '!!' : '!', boss.x + boss.w / 2, boss.y - 14, '#ff6b6b');
          break;
        }
        case 'boss-stun':
          this.freeze = 4;
          this.cameras.main.shake(300, 0.012);
          this.burst(e.x, e.y, 16, [0x9aa6c4, 0xffffff, 0x5d6f93], 2.2, 2);
          break;
        case 'slash':
          this.slashes.push({ x: e.x, y: e.y, dir: e.dir, t: 0 });
          this.burst(e.x + e.dir * 6, e.y, 5, [0xffffff, 0xcfd8e6], 1.8, 1, 0.02);
          this.freeze = 2;
          break;
        case 'unearth':
          this.burst(e.x, e.y, 10, [0xffd23f, 0xfff6d8, 0xe0a400], 1.5, 2, 0.04);
          break;
        case 'treasure':
          this.float(`TREASURE ${e.found}/${e.total}  +${TREASURE_COINS} COINS`, p.x + p.w / 2, p.y - 26, '#ffe066');
          this.burst(p.x + p.w / 2, p.y, 14, [0xffd23f, 0xfff6d8, 0x7ff3ff], 1.9, 2, 0.05);
          break;
        case 'treasure-all':
          this.float(`ALL TREASURE FOUND! +${e.coins} COINS`, p.x + p.w / 2, p.y - 40, '#8df5b5');
          break;
        case 'stalker-lunge':
        case 'stalker-dodge': {
          const s = this.world.enemies.find((o) => o.kind === 'stalker' && (e.type === 'stalker-dodge' || o.id === e.id));
          if (s) this.dust(s.x + s.w / 2, s.y + s.h, 5);
          break;
        }
        case 'bomb-explode':
          this.burst(e.x, e.y, 16, [0xffd23f, 0xff8b3c, 0xf4f7ff, 0x3a2f52], 2.2, 2);
          this.rings.push({ x: e.x, y: e.y, t: 0, life: 12, radius: 26 });
          this.cameras.main.shake(140, 0.007);
          break;
        case 'gate-open':
          for (let i = 0; i < e.h; i++) this.burst((e.tx + e.w / 2) * TILE, (e.ty + i) * TILE + 8, 6, [0xa9bbdc, 0x5d6f93, 0xffffff], 1.8, 2);
          this.cameras.main.shake(260, 0.006);
          break;
        case 'complete':
          audio.music(null);
          // The coins picked up in this level go to the bank, to spend in the wardrobe.
          if (this.levelIndex >= 0) {
            const wardrobe = loadWardrobe();
            this.banked = deposit(wardrobe, earnedIn(this.world.coins, this.carry.coins ?? 0));
            saveWardrobe(wardrobe);
          }
          break;
        case 'gameover':
          audio.music(null);
          break;
        case 'advance':
          this.advance();
          break;
        case 'explode':
          this.freeze = 4;
          this.burst(e.x, e.y, 34, [0xffd23f, 0xff8b3c, 0xe2553a, 0xf4f7ff, 0x5d6f93], 3.2, 3);
          this.burst(e.x, e.y, 14, [0x3a2f52, 0x5d6f93], 1.4, 2, 0.02);
          this.rings.push({ x: e.x, y: e.y, t: 0, life: 16, radius: 44 });
          this.cameras.main.shake(260, 0.014);
          this.cameras.main.flash(80, 255, 244, 214);
          break;
        case 'fuse-start': {
          const mobHit = this.world.enemies.find((m) => m.id === e.id);
          if (mobHit) this.float('!', mobHit.x + mobHit.w / 2, mobHit.y - 12, '#ff6b6b');
          break;
        }
        case 'pound':
          this.burst(e.tx * TILE + 8, e.ty * TILE + 8, e.broke ? 10 : 4, [0xc98a3c, 0x8a5a24], e.broke ? 1.6 : 0.9, 2);
          if (e.broke) this.cameras.main.shake(90, 0.003);
          break;
        case 'arrow-stick':
          this.burst(e.x, e.y, 3, [0xd8dce8], 0.7, 1);
          break;
        case 'shot':
          audio.sfx(e.big ? 'inferno' : 'fire');
          this.burst(p.facing > 0 ? p.x + p.w + 3 : p.x - 3, p.y + p.h * 0.45, e.big ? 7 : 4, [0xff8b3c, 0xffd23f, 0xfff6d8], e.big ? 1.4 : 0.9, 1, 0);
          break;
        case 'shot-hit':
          this.burst(e.x, e.y, e.big ? 16 : 7, [0xff8b3c, 0xffd23f, 0xc8412b], e.big ? 2 : 1.3, e.big ? 2 : 1, 0.03);
          if (e.big) {
            this.rings.push({ x: e.x, y: e.y, t: 0, life: 10, radius: 22 });
            this.cameras.main.shake(90, 0.004);
          }
          break;
        case 'grow':
          this.squashX = 0.6;
          this.squashY = 1.3;
          this.burst(p.x + p.w / 2, p.y + p.h / 2, 16, [0xe0b030, 0xa9d46c, 0xffffff], 1.8, 2, 0.02);
          this.rings.push({ x: p.x + p.w / 2, y: p.y + p.h / 2, t: 0, life: 14, radius: 28 });
          break;
        case 'shrink':
          this.freeze = 5;
          this.squashX = 1.3;
          this.squashY = 0.7;
          this.cameras.main.shake(140, 0.006);
          this.burst(p.x + p.w / 2, p.y + p.h / 2, 12, [0xe0b030, 0xffffff], 1.6, 2);
          this.float('SHRUNK!', p.x + p.w / 2, p.y - 12, '#ffb8a0');
          break;
        case 'summon':
          this.burst(e.x, e.y, 12, [0x9d7bd8, 0xffffff, 0x3a2f52], 1.6, 2, 0.02);
          this.rings.push({ x: e.x, y: e.y, t: 0, life: 12, radius: 18 });
          break;
        case 'boss-slam':
          this.freeze = 3;
          this.cameras.main.shake(240, 0.012);
          for (const dir of [-1, 1]) this.dust(e.x + dir * 14, e.y, 6);
          break;
        case 'boss-phase':
          this.cameras.main.flash(120, 255, 120, 120);
          this.float(e.phase === 2 ? 'IT CALLS FOR HELP!' : 'IT IS ENRAGED!', e.x, e.y - 46, '#ff8fa0');
          break;
        case 'item':
          this.burst(e.tx * TILE + 8, e.ty * TILE + 12, 6, [0xfffbe0, 0xffe066], 1, 1, 0.02);
          break;
        case 'pickup': {
          const fx = PICKUP_FX[e.kind];
          if (fx.sfx) audio.sfx(fx.sfx);
          this.burst(e.x, e.y, 12, [fx.tint, 0xffffff], 1.6, 2, 0.03);
          this.rings.push({ x: e.x, y: e.y, t: 0, life: 12, radius: 20 });
          if (fx.text) this.float(fx.text, e.x, e.y - 16, fx.colour);
          break;
        }
        case 'kick':
          this.burst(e.x, e.y, 6, [0x6cc4a8, 0xffffff], 1.4, 2);
          break;
        case 'shell-bounce':
          this.burst(e.x, e.y, 4, [0xffffff, 0x9aa6c4], 1, 1);
          break;
        case 'burn':
          this.burst(p.x + p.w / 2, p.y + p.h, 20, [0xffd23f, 0xff8b3c, 0xc8412b], 2.4, 2, -0.02);
          this.cameras.main.flash(120, 255, 150, 60);
          break;
        case 'hurry':
          this.float('HURRY UP!', p.x + p.w / 2, p.y - 18, '#ff8fa0');
          break;
        case 'time-up':
          this.float('TIME UP!', p.x + p.w / 2, p.y - 18, '#ff8fa0');
          break;
        case 'tnt-lit':
          this.burst(e.tx * TILE + 8, e.ty * TILE, 5, [0xffd23f, 0xffffff], 1, 1, -0.02);
          break;
        case 'tnt-explode':
          this.freeze = 4;
          this.burst(e.x, e.y, 36, [0xffd23f, 0xff8b3c, 0xb8342a, 0xf4f7ff, 0x5d6f93], 3.4, 3);
          this.burst(e.x, e.y, 14, [0x3a2f52, 0x5d6f93], 1.4, 2, 0.02);
          this.rings.push({ x: e.x, y: e.y, t: 0, life: 16, radius: 46 });
          this.cameras.main.shake(280, 0.015);
          this.cameras.main.flash(80, 255, 244, 214);
          break;
        case 'weather': {
          const note = WEATHER_NOTE[e.kind];
          // In the middle of the screen, so it reads wherever the hero stands.
          this.float(note, this.cam.x + this.viewW / 2, Math.max(this.cam.y + 40, p.y - 30), '#cfe0ff');
          break;
        }
        case 'lightning':
          // The flash now, the thunder a moment behind it.
          this.weatherFx?.strike(this.weatherView(this.cam.x, this.cam.y, this.steps));
          this.thunderIn = 12 + Math.floor(Math.random() * 16);
          break;
        case 'nightfall':
          this.float('NIGHT FALLS. THE MOBS QUICKEN', p.x + p.w / 2, p.y - 26, '#b9c4ff');
          break;
        case 'daybreak':
          this.float('DAYBREAK', p.x + p.w / 2, p.y - 26, '#ffe066');
          break;
        case 'invisible-end':
          this.burst(p.x + p.w / 2, p.y + p.h / 2, 8, [0xffd23f, 0xffffff], 1.2, 1, 0.02);
          break;
        case 'restart':
          // A fresh start: no snow lying from the last try.
          this.weatherFx?.reset();
          teleported = true;
          break;
        case 'area':
        case 'respawn':
          teleported = true;
          break;
        default:
          break;
      }
    }
    if (teleported) {
      this.playThemeMusic();
      this.particles = [];
      for (const fl of this.floaters) fl.text.destroy();
      this.floaters = [];
      for (const c of this.coinPops) c.sprite.destroy();
      this.coinPops = [];
      this.rings = [];
      this.slashes = [];
      this.prevEnemies.clear();
    }
    return teleported;
  }

  private burst(x: number, y: number, count: number, colours: number[], speed: number, size: number, gravity = 0.14): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - speed * 0.6,
        life: 18 + Math.floor(Math.random() * 14),
        size,
        colour: colours[i % colours.length]!,
        gravity,
      });
    }
  }

  private dust(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
      const dir = i % 2 === 0 ? -1 : 1;
      this.particles.push({
        x: x + dir * 3,
        y: y - 1,
        vx: dir * (0.3 + Math.random() * 0.5),
        vy: -0.15 - Math.random() * 0.25,
        life: 10 + Math.floor(Math.random() * 8),
        size: 2,
        colour: 0xf4f7ff,
        gravity: 0,
      });
    }
  }

  private float(text: string, x: number, y: number, colour: string): void {
    const t = new PixelText(this, text, colour);
    t.image.setDepth(DEPTH.floaters);
    this.floaters.push({ text: t, x: x - t.width / 2, y, life: 60 });
  }

  /** Advance particles and pop-ups by one step. */
  private stepEffects(): void {
    for (const pt of this.particles) {
      pt.vy += pt.gravity;
      pt.x += pt.vx;
      pt.y += pt.vy;
      pt.life--;
    }
    if (this.particles.length > 0) this.particles = this.particles.filter((pt) => pt.life > 0);

    for (const fl of this.floaters) {
      fl.y -= 0.35;
      fl.life--;
      if (fl.life <= 0) fl.text.destroy();
    }
    if (this.floaters.length > 0) this.floaters = this.floaters.filter((fl) => fl.life > 0);

    for (const c of this.coinPops) {
      c.t++;
      if (c.t >= 26) c.sprite.destroy();
    }
    if (this.coinPops.length > 0) this.coinPops = this.coinPops.filter((c) => c.t < 26);

    for (const sl of this.slashes) sl.t++;
    if (this.slashes.length > 0) this.slashes = this.slashes.filter((sl) => sl.t < SLASH_STEPS);
    for (const r of this.rings) r.t++;
    if (this.rings.length > 0) this.rings = this.rings.filter((r) => r.t < r.life);
  }

  // ------------------------------------------------------------- draw

  private weatherView(camX: number, camY: number, time: number): WeatherView {
    const a = this.world.level.areas[this.world.area]!;
    return {
      camX,
      camY,
      viewW: this.viewW,
      viewH: this.viewH,
      time,
      grid: this.world.grid,
      maxTy: a.ty + a.th - 1,
      outdoors: a.theme === 'sky' || a.theme === 'night',
      dark: nightness(this.world),
    };
  }

  /** How far above where it fell the hero is drawn, `t` steps into losing a life. */
  private dyingRise(t: number): number {
    return DYING_POP * t - 0.5 * DYING_GRAVITY * t * t;
  }

  private heroFrame(): HeroFrame {
    const w = this.world;
    const p = w.player;
    if (w.mode === 'pipe') return 'idle';
    if (w.mode === 'flag' && !p.onGround) return 'jump';
    if (!p.onGround) return p.vy < 0 ? 'jump' : 'fall';
    if (p.skidding) return 'skid';
    if (Math.abs(p.vx) < 0.05) return 'idle';
    const cycle: HeroFrame[] = ['run1', 'run2', 'run3', 'run2'];
    return cycle[Math.floor(this.runPhase) % cycle.length]!;
  }

  /** Draw the state between the last two steps; `alpha` is how far along. */
  private draw(alpha: number): void {
    const w = this.world;
    const z = this.zoom;
    // Positions are snapped to whole screen pixels, never to whole art
    // pixels, so motion is as smooth as the screen allows and never blurry.
    const snap = (v: number): number => Math.round(v * z) / z;
    const lerp = (a: number, b: number): number => a + (b - a) * alpha;

    const camX = snap(lerp(this.prevCamX, this.cam.x));
    const camY = snap(lerp(this.prevCamY, this.cam.y));
    this.drawnCamX = camX;
    this.drawnCamY = camY;
    // Phaser zooms about the centre of the screen. Shifting the scroll by
    // this amount puts world point (camX, camY) exactly on the top-left
    // screen pixel, whatever the canvas size.
    const main = this.cameras.main;
    main.setScroll(camX - (main.width / 2) * (1 - 1 / z), camY - (main.height / 2) * (1 - 1 / z));

    // Hero.
    const p = w.player;
    this.hero.setPosition(snap(lerp(this.prevX, p.x)) + p.w / 2, snap(lerp(this.prevY, p.y)) + p.h);
    this.hero.setScale(w.mode === 'play' ? this.squashX : 1, w.mode === 'play' ? this.squashY : 1);
    const heroTexture = w.big ? 'hero-big' : 'hero';
    if (this.hero.texture.key !== heroTexture) this.hero.setTexture(heroTexture);
    this.hero.setFrame(this.heroFrame());
    this.hero.setFlipX(p.facing < 0);
    // Losing a life: the hero is thrown up, turns over and drops off the
    // screen. Drawing only: the rules hold the world still meanwhile.
    const dying = w.mode === 'dying';
    this.hero.setFlipY(dying && this.dyingRise(w.modeTimer + alpha) < this.dyingRise(w.modeTimer + alpha - 1));
    if (dying) {
      this.hero.setFrame('fall');
      this.hero.y -= this.dyingRise(w.modeTimer + alpha);
    }
    // Flashing after a hit; see-through while invisible, blinking as it runs out.
    const blinkOut = w.mode === 'play' && w.mercy > 0 && w.invisible === 0 && Math.floor(w.mercy / 4) % 2 === 0;
    this.hero.setVisible(w.mode !== 'gameover' && !blinkOut && !w.entered);
    this.hero.setDepth(w.mode === 'pipe' ? DEPTH.heroInTube : DEPTH.hero);
    let heroAlpha = 1;
    if (w.invisible > 0) {
      const ending = w.invisible < 60 && Math.floor(w.invisible / 5) % 2 === 0;
      heroAlpha = ending ? 0.85 : 0.35;
    }
    this.hero.setAlpha(heroAlpha);

    this.drawMobs(alpha, snap);

    // Soft shadows under everything standing on the ground.
    const sh = this.shadowGfx;
    sh.clear();
    sh.fillStyle(0x05060f, 0.28);
    if (p.onGround && this.hero.visible && w.invisible === 0 && w.mode !== 'pipe' && !dying) {
      sh.fillEllipse(this.hero.x, this.hero.y + 0.5, 11, 3);
    }
    for (const e of w.enemies) {
      if (!e.onGround || e.state === 'dead') continue;
      const sprite = this.enemySprites.get(e.id);
      if (sprite) sh.fillEllipse(snap(e.x + e.w / 2), snap(e.y + e.h) + 0.5, e.w, e.kind === 'boss' ? 5 : 3);
    }

    this.drawBackdrop(camX, camY, snap);

    // Weather over it all. The sun goes in while anything is falling.
    const sky = weatherNow(w);
    this.weatherFx?.draw(sky, this.weatherView(camX, camY, this.steps + alpha));
    if (sky.strength > 0 && this.sun) this.sun.setAlpha(this.sun.alpha * (1 - 0.9 * sky.strength));
    // Quieter behind a menu or an end screen.
    const hushed = this.paused || this.craftOn || w.mode === 'complete' || w.mode === 'gameover';
    audio.ambience(sky.kind === 'clear' ? null : sky.kind, sky.strength * (hushed ? 0.3 : 1));

    // Coins spin together.
    const coinFrame = `c${Math.floor(this.steps / 7) % COIN_FRAMES}`;
    for (const s of this.coinSprites.values()) s.setFrame(coinFrame);
    for (const c of this.coinPops) {
      const u = c.t / 26;
      c.sprite.setPosition(c.x, snap(c.y - 34 * u * (2 - u)));
      c.sprite.setFrame(`c${Math.floor(c.t / 2) % COIN_FRAMES}`);
      c.sprite.setAlpha(u > 0.75 ? 1 - (u - 0.75) * 4 : 1);
    }

    // Moving platforms.
    for (let i = 0; i < w.platforms.length; i++) {
      const pl = w.platforms[i]!;
      const prev = this.prevMovers[i] ?? [pl.x, pl.y];
      this.moverSprites[i]?.setPosition(snap(lerp(prev[0], pl.x)), snap(lerp(prev[1], pl.y)));
    }

    // Checkpoints and flag.
    for (let i = 0; i < this.checkpointSprites.length; i++) {
      this.checkpointSprites[i]!.setFrame(i === w.checkpoint ? 'cp1' : 'cp0');
    }
    const f = w.level.flag;
    if (f && this.banner) {
      const low = f.ty * TILE - 14;
      const high = (f.ty - f.height) * TILE + 9;
      this.banner.setPosition(f.tx * TILE + 10, snap(low + (high - low) * w.flagRaise));
    }

    this.drawBumps(snap);

    // Mining cracks and the build cursor.
    if (w.mining) {
      const stage = Math.min(2, Math.floor((w.mining.progress / w.mining.total) * 3));
      this.crack.setPosition(w.mining.tx * TILE, w.mining.ty * TILE).setFrame(`f${FxFrame.CRACK1 + stage}`).setVisible(true);
    } else {
      this.crack.setVisible(false);
    }
    if (w.cursor && w.mode === 'play') {
      const frame =
        w.cursor.kind === 'mine' ? FxFrame.CURSOR_MINE : w.cursor.kind === 'place' ? FxFrame.CURSOR_PLACE : FxFrame.CURSOR_BLOCKED;
      this.cursor.setPosition(w.cursor.tx * TILE, w.cursor.ty * TILE).setFrame(`f${frame}`).setVisible(true);
      this.cursor.setAlpha(w.cursor.kind === 'blocked' ? 0.6 : 0.75 + 0.25 * Math.sin(this.steps * 0.2));
    } else {
      this.cursor.setVisible(false);
    }

    // Particles and pop-up text.
    const g = this.particleGfx;
    g.clear();
    for (const pt of this.particles) {
      g.fillStyle(pt.colour, pt.life < 6 ? pt.life / 6 : 1);
      g.fillRect(snap(pt.x), snap(pt.y), pt.size, pt.size);
    }
    // Lit TNT flashes white, faster as its fuse runs down.
    for (const q of w.primed) {
      const rate = q.t > 24 ? 6 : 3;
      if (Math.floor(q.t / rate) % 2 === 0) {
        g.fillStyle(0xffffff, 0.75);
        g.fillRect(q.tx * TILE, q.ty * TILE, TILE, TILE);
      }
    }
    // A sword stroke: a bright crescent that sweeps and fades.
    for (const sl of this.slashes) {
      const u = sl.t / SLASH_STEPS;
      const mid = sl.dir > 0 ? 0 : Math.PI;
      g.lineStyle(3 * (1 - u) + 1, 0xffffff, 1 - u);
      g.beginPath();
      g.arc(sl.x - sl.dir * 8, sl.y, 15, mid - 1.1 + u * 0.5, mid + 0.4 + u * 0.9);
      g.strokePath();
    }
    for (const r of this.rings) {
      if (r.t < 0) continue; // not started yet
      const u = r.t / r.life;
      g.lineStyle(3 * (1 - u) + 1, 0xfff4d6, 1 - u);
      g.strokeCircle(r.x, r.y, r.radius * (0.25 + 0.75 * u));
    }
    for (const fl of this.floaters) {
      fl.text.image.setPosition(snap(fl.x), snap(fl.y)).setAlpha(fl.life < 15 ? fl.life / 15 : 1);
    }

    if (this.debugOn && this.debugEl) {
      const s = this.debugState();
      this.debugEl.textContent =
        `fps ${s.fps.toFixed(0)}  zoom ${s.zoom}x  view ${s.viewW.toFixed(0)}x${s.viewH.toFixed(0)}\n` +
        `${s.level} / ${s.area}  mode ${s.mode}\n` +
        `pos ${s.x.toFixed(2)}, ${s.y.toFixed(2)}  tile ${Math.floor(s.x / TILE)}, ${Math.floor(s.y / TILE)}\n` +
        `vel ${s.vx.toFixed(3)}, ${s.vy.toFixed(3)}  ${((Math.abs(s.vx) / MAX_RUN) * 100).toFixed(0)}% run\n` +
        `${s.onGround ? 'ground' : 'air'}${p.skidding ? ' skid' : ''}${p.jumping ? ' jump-held' : ''}  coyote ${p.coyote}  buffer ${p.buffer}  ride ${p.ride}`;
    }
  }

  private drawBackdrop(camX: number, camY: number, snap: (v: number) => number): void {
    const theme = this.theme;
    const bounds = areaBounds(this.world);
    // Vertical parallax is measured from the top of the current area.
    const dy = camY - bounds.y;
    for (const [name, set] of this.backdrops) {
      const on = name === theme;
      set.sky.setVisible(on);
      set.far.setVisible(on);
      set.near.setVisible(on);
      if (!on) continue;
      set.sky.setPosition(camX, camY);
      set.far.setPosition(camX, camY + snap(this.viewH - HILLS_H - 30 - dy * 0.1));
      set.far.tilePositionX = snap(camX * 0.25);
      set.near.setPosition(camX, camY + snap(this.viewH - HILLS_H - 26 - dy * 0.2));
      set.near.tilePositionX = snap(camX * 0.45);
    }
    this.clouds.setVisible(theme === 'sky');
    this.clouds.setPosition(camX, camY + snap(8 - dy * 0.05));
    this.clouds.tilePositionX = snap(camX * 0.12 + this.steps * 0.02);
    if (this.stars && this.moon) {
      const night = theme === 'night';
      this.stars.setVisible(night);
      this.moon.setVisible(night);
      this.stars.setPosition(camX, camY);
      this.stars.tilePositionX = snap(camX * 0.04);
      // Stars twinkle a little; the moon barely moves.
      this.stars.setAlpha(0.8 + 0.2 * Math.sin(this.steps * 0.05));
      this.moon.setPosition(camX + snap(this.viewW * 0.72 - camX * 0.01), camY + snap(18 - dy * 0.03));
    }
    // Pits fade to dark at the bottom of the area. The ground hides this
    // strip everywhere else.
    this.abyss?.setPosition(camX, bounds.y + bounds.h - ABYSS_H).setDisplaySize(this.viewW, ABYSS_H);
    if (this.sun) {
      this.sun.setVisible(theme === 'sky');
      this.sun.setPosition(camX + snap(this.viewW * 0.76 - camX * 0.01), camY + snap(this.viewH * 0.34 - dy * 0.03));
    }
    const flame = `torch${Math.floor(this.steps / 8) % 2}`;
    for (const t of this.torches) t.setFrame(flame);
    // Night: a wash of darkness, with the stars and moon coming out.
    const dark = nightness(this.world);
    if (this.nightShade) {
      this.nightShade.setPosition(camX, camY).setDisplaySize(this.viewW + 2, this.viewH + 2).setAlpha(dark * 0.46).setVisible(dark > 0);
    }
    if (dark > 0 && theme === 'sky' && this.stars && this.moon && this.sun) {
      this.stars.setVisible(true).setPosition(camX, camY).setAlpha(dark * 0.9);
      this.moon.setVisible(true).setAlpha(dark).setPosition(camX + snap(this.viewW * 0.6), camY + snap(34));
      this.sun.setAlpha(1 - dark);
      this.clouds.setAlpha(1 - dark * 0.6);
    } else if (theme === 'sky') {
      this.sun?.setAlpha(1);
      this.clouds.setAlpha(1);
    }
    // The light breathes with the flame, stronger where it is dark.
    const lit = (theme === 'sky' ? 0.22 : 0.5) + dark * 0.4;
    this.glows.forEach((g, i) => g.setAlpha(lit + 0.08 * Math.sin(this.steps * 0.21 + i * 1.7)));
  }

  /** Mobs, arrows, shots and power-ups. */
  private drawMobs(alpha: number, snap: (v: number) => number): void {
    const w = this.world;
    const lerp = (a: number, b: number): number => a + (b - a) * alpha;

    const seen = new Set<number>();
    for (const e of w.enemies) {
      seen.add(e.id);
      let sprite = this.enemySprites.get(e.id);
      if (!sprite) {
        const first = e.kind === 'boss' ? 'idle' : e.kind === 'archer' ? 'idle' : 'walk1';
        sprite = this.add.sprite(0, 0, `mob-${e.kind}`, first).setOrigin(0, 0).setDepth(DEPTH.mobs);
        this.enemySprites.set(e.id, sprite);
      }
      const prev = this.prevEnemies.get(e.id) ?? [e.x, e.y];
      const boss = e.kind === 'boss';
      // The boss trembles while it winds up a charge.
      const tremble = boss && e.state === 'windup' ? (Math.floor(this.steps / 2) % 2 === 0 ? 1 : -1) : 0;
      sprite.setPosition(
        snap(lerp(prev[0], e.x)) - (boss ? BOSS_OFFSET_X : e.kind === 'beetle' ? BEETLE_OFFSET_X : MOB_OFFSET_X) + tremble,
        snap(lerp(prev[1], e.y)) - (boss ? BOSS_OFFSET_Y : e.kind === 'beetle' ? BEETLE_OFFSET_Y : MOB_OFFSET_Y),
      );
      sprite.setFlipX(e.state === 'slide' ? Math.floor(this.steps / 4) % 2 === 0 : e.facing < 0);
      sprite.setFrame(this.mobFrame(e));
      const knockedOut = e.state === 'dead' && e.deathBy !== 'stomp';
      sprite.setFlipY(knockedOut);
      sprite.setAlpha(e.state === 'dead' ? Math.max(0, 1 - e.timer / 26) * (knockedOut ? 1 : 1.4) : 1);
    }
    for (const [id, sprite] of this.enemySprites) {
      if (seen.has(id)) continue;
      sprite.destroy();
      this.enemySprites.delete(id);
    }

    const arrows = new Set(w.arrows);
    for (const a of w.arrows) {
      let img = this.arrowSprites.get(a);
      if (!img) {
        img = this.add.image(0, 0, 'arrow').setOrigin(0.9, 0.5).setDepth(DEPTH.arrows);
        this.arrowSprites.set(a, img);
      }
      img.setPosition(snap(a.x), snap(a.y));
      if (a.stuck === 0) img.setRotation(Math.atan2(a.vy, a.vx));
      img.setAlpha(a.stuck > 70 ? Math.max(0, (90 - a.stuck) / 20) : 1);
    }
    for (const [a, img] of this.arrowSprites) {
      if (arrows.has(a)) continue;
      img.destroy();
      this.arrowSprites.delete(a);
    }

    const bombs = new Set(w.bombs);
    for (const b of w.bombs) {
      let img = this.bombSprites.get(b);
      if (!img) {
        img = this.add.image(0, 0, 'bomb').setOrigin(0.5, 0.5).setDepth(DEPTH.arrows);
        this.bombSprites.set(b, img);
      }
      img.setPosition(snap(b.x), snap(b.y)).setRotation(this.steps * 0.3);
    }
    for (const [b, img] of this.bombSprites) {
      if (bombs.has(b)) continue;
      img.destroy();
      this.bombSprites.delete(b);
    }

    const shots = new Set(w.shots);
    const flicker = Math.floor(this.steps / 3) % 2;
    for (const s of w.shots) {
      let img = this.shotSprites.get(s);
      if (!img) {
        img = this.add.image(0, 0, s.big ? 'inferno' : 'flame').setDepth(DEPTH.shots);
        this.shotSprites.set(s, img);
      }
      // The bright head of the flame sits on the shot; the tail trails behind.
      const size = s.big ? 8 : 4;
      const right = s.vx > 0;
      img.setFrame(`${s.big ? 'inferno' : 'flame'}${flicker}`);
      img.setOrigin(right ? 1 : 0, 0.5).setFlipX(!right);
      img.setPosition(snap(right ? s.x + size : s.x), snap(s.y + size / 2));
    }
    for (const [s, img] of this.shotSprites) {
      if (shots.has(s)) continue;
      img.destroy();
      this.shotSprites.delete(s);
    }

    const waves = new Set(w.waves);
    for (const v of w.waves) {
      let img = this.waveSprites.get(v);
      if (!img) {
        img = this.add.image(0, 0, 'wave').setOrigin(0.5, 1).setDepth(DEPTH.arrows);
        this.waveSprites.set(v, img);
      }
      img.setPosition(snap(v.x), snap(v.y)).setFlipX(v.vx < 0).setAlpha(Math.min(1, v.life / 16));
    }
    for (const [v, img] of this.waveSprites) {
      if (waves.has(v)) continue;
      img.destroy();
      this.waveSprites.delete(v);
    }

    const pickups = new Set(w.pickups);
    for (const k of w.pickups) {
      let sprite = this.pickupSprites.get(k);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, 'pickup', k.kind).setOrigin(0, 0);
        this.pickupSprites.set(k, sprite);
      }
      // A power-up from a block rises out of it, then bobs gently.
      const rising = k.age < 16;
      const lift = rising ? 16 - k.age : Math.sin((this.steps + k.x) * 0.08) * 1.5;
      sprite.setPosition(k.x, snap(k.y + (k.falls ? 0 : lift)));
      const buried = w.grid.isSolid(Math.floor((k.x + 8) / TILE), Math.floor((k.y + 8) / TILE));
      sprite.setDepth(rising || buried ? DEPTH.props : DEPTH.coins);
      // What is buried in a block is not shown at all until the block goes.
      sprite.setVisible(k.buried !== true);
    }
    for (const [k, sprite] of this.pickupSprites) {
      if (pickups.has(k)) continue;
      sprite.destroy();
      this.pickupSprites.delete(k);
    }
  }

  private mobFrame(e: Enemy): string {
    const step = Math.floor(this.steps / 9) % 2 === 0;
    if (e.kind === 'boss') {
      if (e.state === 'dead') return 'hurt';
      // It flashes white while it cannot be hurt.
      if (e.invuln > 0 && Math.floor(e.invuln / 4) % 2 === 0) return 'hurt';
      if (e.state === 'throw') return 'raise';
      if (e.state === 'windup') return 'stamp';
      if (e.state === 'charge') return 'charge';
      if (e.state === 'stunned') return 'dazed';
      return Math.abs(e.vx) > 0.05 && step ? 'walk' : 'idle';
    }
    if (e.kind === 'beetle') {
      if (e.state === 'shell' || e.state === 'slide' || e.state === 'dead') return 'shell';
      return step ? 'walk2' : 'walk1';
    }
    if (e.kind === 'chaser') {
      if (e.state === 'dead') return e.deathBy === 'stomp' ? 'flat' : 'walk1';
      return Math.abs(e.vx) > 0.05 && step ? 'walk2' : 'walk1';
    }
    if (e.kind === 'stalker') {
      if (e.state === 'dead') return e.deathBy === 'stomp' ? 'flat' : 'walk1';
      if (e.state === 'windup') return 'crouch';
      if (e.state === 'lunge') return 'dash';
      if (e.state === 'recover') return 'spent';
      // It flickers while it reels from a hit.
      if (e.state === 'hurt') return Math.floor(e.timer / 3) % 2 === 0 ? 'crouch' : 'walk1';
      return Math.abs(e.vx) > 0.05 && step ? 'walk2' : 'walk1';
    }
    if (e.kind === 'archer') {
      if (e.state === 'dead') return 'flat';
      return e.state === 'draw' ? 'draw' : 'idle';
    }
    if (e.state === 'fuse') {
      // The flashing speeds up as the fuse burns down.
      const rate = e.fuse > 50 ? 9 : e.fuse > 24 ? 5 : 3;
      const on = Math.floor(e.fuse / rate) % 2 === 0;
      return on ? 'flash' : e.fuse < 24 ? 'swell' : 'walk1';
    }
    return Math.abs(e.vx) > 0.05 && step ? 'walk2' : 'walk1';
  }

  /** Blocks hit from below hop up and settle back. */
  private drawBumps(snap: (v: number) => number): void {
    const w = this.world;
    const grid = w.grid;
    const live = new Set<number>();
    for (const b of w.bumps) {
      const key = grid.index(b.tx, b.ty);
      live.add(key);
      const frame = tileFrameFor(grid, b.tx, b.ty, this.themeAt(b.tx, b.ty));
      if (frame < 0) continue;
      let sprite = this.bumpSprites.get(key);
      if (!sprite) {
        sprite = this.add.sprite(0, 0, 'tiles', `t${frame}`).setOrigin(0, 0).setDepth(DEPTH.bump);
        this.bumpSprites.set(key, sprite);
      }
      sprite.setFrame(`t${frame}`);
      sprite.setPosition(b.tx * TILE, snap(b.ty * TILE - Math.sin((Math.PI * b.t) / BUMP_FRAMES) * 5));
      // Hide the real tile while its stand-in is hopping.
      this.layer.getTileAt(b.tx, b.ty)?.setAlpha(0);
    }
    for (const [key, sprite] of this.bumpSprites) {
      if (live.has(key)) continue;
      sprite.destroy();
      this.bumpSprites.delete(key);
      this.layer.getTileAt(key % grid.w, Math.floor(key / grid.w))?.setAlpha(1);
    }
  }

  private debugState(): DebugState {
    const w = this.world;
    const p = w.player;
    return {
      level: w.level.name,
      area: w.level.areas[w.area]!.name,
      mode: w.mode,
      x: p.x,
      y: p.y,
      vx: p.vx,
      vy: p.vy,
      onGround: p.onGround,
      coins: w.coins,
      lives: w.lives,
      hearts: w.hearts,
      blocks: blockCount(w),
      score: w.score,
      timeLeft: w.timeLeft,
      ammo: w.ammo,
      invisible: w.invisible,
      enemies: w.enemies.length,
      checkpoint: w.checkpoint,
      camX: this.cam.x,
      camY: this.cam.y,
      zoom: this.zoom,
      viewW: this.viewW,
      viewH: this.viewH,
      steps: this.steps,
      fps: this.game.loop.actualFps,
    };
  }
}
