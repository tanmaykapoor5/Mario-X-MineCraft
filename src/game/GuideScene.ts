import * as Phaser from 'phaser';
import { TILE } from '../sim/constants.ts';
import type { PickupKind } from '../sim/level.ts';
import { HILLS_H, HILLS_W, TileFrame, makeTextures, type HeroFrame } from './art.ts';
import { audio } from './audio.ts';
import {
  GUIDE,
  GUIDE_BODY_LINES,
  GUIDE_HEADER_Y,
  GUIDE_STAGE_H,
  GUIDE_STAGE_W,
  GUIDE_STAGE_Y,
  GUIDE_STRIP_Y,
  GUIDE_LINE_H,
  guideLines,
  planGuide,
  type DemoId,
} from './guide.ts';
import { InputReader } from './input.ts';
import { PixelText, TEXT_HEIGHT } from './pixelfont.ts';

const STEP_MS = 1000 / 60;
import { isTouchDevice } from './touch.ts';

// The guide: one page for every mob, power-up and tool, with its name, what
// it does, how to deal with it, and a small looping demo. Reached from the
// title screen.
//
// The demos are not the real game running: each is a short scripted scene,
// written as a function of the frame number, so it always loops cleanly and
// can never get stuck.

/** The demo stage, in game pixels (its size and place on the page come from guide.ts). */
const STAGE_W = GUIDE_STAGE_W;
const STAGE_H = GUIDE_STAGE_H;
/** The top of the ground inside the stage. */
const GROUND = 44;
const STAGE_COLS = STAGE_W / TILE;
const HEADER_Y = GUIDE_HEADER_Y;
const STRIP_Y = GUIDE_STRIP_Y;
const STAGE_Y = GUIDE_STAGE_Y;
const LINE_H = GUIDE_LINE_H;
/** Room for each icon in the strip: nineteen of them fit the narrowest screen. */
const ICON_PITCH = 13;
/** Icons are drawn for a 16 px cell and shrunk to fit. */
const ICON_SHRINK = ICON_PITCH / 16;

const RUN: HeroFrame[] = ['run1', 'run2', 'run3', 'run2'];

/** How many frames each demo lasts before it starts again. */
const PERIOD: Record<DemoId, number> = {
  chaser: 220,
  exploder: 240,
  archer: 210,
  beetle: 250,
  stalker: 270,
  boss: 290,
  grow: 210,
  flower: 190,
  bolt: 230,
  flame: 170,
  inferno: 230,
  sword: 200,
  bombs: 220,
  life: 200,
  treasure: 240,
  powder: 210,
  arrows: 220,
  tools: 250,
  tnt: 230,
};

/** The small picture of each entry in the strip along the top: texture, frame, scale. */
const ICON: Record<DemoId, [string, string, number]> = {
  chaser: ['mob-chaser', 'walk1', 0.7],
  exploder: ['mob-exploder', 'walk1', 0.7],
  archer: ['mob-archer', 'idle', 0.7],
  beetle: ['mob-beetle', 'walk1', 0.9],
  stalker: ['mob-stalker', 'walk1', 0.7],
  boss: ['mob-boss', 'idle', 0.5],
  grow: ['pickup', 'grow', 0.9],
  flower: ['pickup', 'flower', 0.9],
  bolt: ['pickup', 'bolt', 0.9],
  flame: ['flame', 'flame0', 1.3],
  inferno: ['pickup', 'blaster', 0.9],
  sword: ['pickup', 'sword', 0.9],
  bombs: ['pickup', 'bombs', 0.9],
  treasure: ['pickup', 'treasure', 0.9],
  life: ['pickup', 'life', 0.9],
  powder: ['pickup', 'powder', 0.9],
  arrows: ['pickup', 'arrows', 0.9],
  tools: ['tiles', `t${TileFrame.CRATE}`, 0.8],
  tnt: ['tiles', `t${TileFrame.TNT}`, 0.8],
};

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
/** How far `t` is from `a` to `b`, as 0..1. */
const span = (t: number, a: number, b: number): number => clamp01((t - a) / (b - a));
const mix = (a: number, b: number, u: number): number => a + (b - a) * u;
/** A jump: height above the ground going from `from` to `to`, rising `h` on the way. */
const arc = (u: number, from: number, to: number, h: number): number => mix(from, to, u) + 4 * h * u * (1 - u);
const walk = (t: number): string => (Math.floor(t / 12) % 2 === 0 ? 'walk1' : 'walk2');
const runFrame = (t: number): HeroFrame => RUN[Math.floor(t / 6) % RUN.length]!;

interface HeroPose {
  /** Height of the feet above the ground. */
  up?: number;
  left?: boolean;
  big?: boolean;
  alpha?: number;
}

export class GuideScene extends Phaser.Scene {
  private keys!: InputReader;
  private sky!: Phaser.GameObjects.Image;
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private shade!: Phaser.GameObjects.Graphics;
  private marker!: Phaser.GameObjects.Graphics;

  private stage!: Phaser.GameObjects.Container;
  private ground: Phaser.GameObjects.Image[] = [];
  private blocks: Phaser.GameObjects.Image[] = [];
  private crack!: Phaser.GameObjects.Image;
  private item!: Phaser.GameObjects.Image;
  private mobs: Phaser.GameObjects.Sprite[] = [];
  private hero!: Phaser.GameObjects.Sprite;
  private shots: Phaser.GameObjects.Image[] = [];
  private burst!: Phaser.GameObjects.Image;
  private hearts: Phaser.GameObjects.Image[] = [];
  private label!: PixelText;

  private icons: Phaser.GameObjects.Image[] = [];
  private back!: PixelText;
  private count!: PixelText;
  private hint!: PixelText;
  private nameText!: PixelText;
  private groupText!: PixelText;
  private body: PixelText[] = [];
  private texts: PixelText[] = [];

  private index = 0;
  /** Frames since this entry's demo started. */
  private t = 0;
  private frames = 0;
  private zoom = 1;
  private leaving = false;
  /** Set by the check hook to freeze the demo on one frame. */
  private held = false;
  /** The level picked on the title, handed back when leaving. */
  private choice = 0;
  /** Milliseconds not yet turned into steps. */
  private clock = 0;
  /** Left edge of the strip of icons, in screen pixels. */
  private stripX = 0;
  private originY = 0;

  constructor() {
    super('guide');
  }

  create(data?: { choice?: number }): void {
    makeTextures(this);
    this.choice = data?.choice ?? 0;
    this.clock = 0;
    this.index = 0;
    this.t = 0;
    this.frames = 0;
    this.leaving = false;
    this.held = false;
    this.ground = [];
    this.blocks = [];
    this.mobs = [];
    this.shots = [];
    this.hearts = [];
    this.icons = [];
    this.body = [];

    this.sky = this.add.image(0, 0, 'sky').setOrigin(0, 0);
    this.far = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-far').setOrigin(0, 0);
    this.near = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-near').setOrigin(0, 0);
    this.shade = this.add.graphics().setDepth(3);
    this.marker = this.add.graphics().setDepth(6);

    // The demo stage and its cast, all inside one container so the whole
    // scene is placed and scaled in one go.
    this.stage = this.add.container(0, 0).setDepth(5);
    for (let c = 0; c < STAGE_COLS; c++) {
      this.ground.push(this.add.image(c * TILE, GROUND, 'tiles', `t${c % 3 === 1 ? TileFrame.GRASS_B : TileFrame.GRASS}`).setOrigin(0, 0));
    }
    for (let i = 0; i < 3; i++) this.blocks.push(this.add.image(0, 0, 'tiles', `t${TileFrame.SOIL}`).setOrigin(0, 0));
    this.crack = this.add.image(0, 0, 'fx', 'f0').setOrigin(0, 0);
    this.item = this.add.image(0, 0, 'pickup', 'flower').setOrigin(0.5, 1);
    for (let i = 0; i < 2; i++) this.mobs.push(this.add.sprite(0, 0, 'mob-chaser', 'walk1').setOrigin(0.5, 1));
    this.hero = this.add.sprite(0, 0, 'hero', 'idle').setOrigin(0.5, 1);
    for (let i = 0; i < 2; i++) this.shots.push(this.add.image(0, 0, 'flame', 'flame0').setOrigin(0.5, 0.5));
    // Tinted and drawn solid, so a blast shows against the bright stage.
    this.burst = this.add.image(0, 0, 'glow').setTint(0xffa63d);
    for (let i = 0; i < 3; i++) this.hearts.push(this.add.image(0, 0, 'icons', 'heart').setOrigin(0.5, 0.5));
    this.label = new PixelText(this, '', '#ffe066');
    this.stage.add([...this.ground, ...this.blocks, this.crack, this.item, ...this.mobs, this.hero, ...this.shots, this.burst, ...this.hearts, this.label.image]);

    for (const entry of GUIDE) {
      const [key, frame, scale] = ICON[entry.id];
      this.icons.push(this.add.image(0, 0, key, frame).setOrigin(0.5, 0.5).setDepth(6).setData('scale', scale));
    }

    const touch = isTouchDevice();
    this.back = new PixelText(this, touch ? '< BACK' : '', '#8df5b5');
    this.count = new PixelText(this, '', '#ffe066');
    this.hint = new PixelText(this, touch ? 'TAP LEFT OR RIGHT TO BROWSE' : 'ARROWS: BROWSE   ESC: BACK', '#c9d4f0');
    this.nameText = new PixelText(this, '', '#ffe066');
    this.groupText = new PixelText(this, '', '#7fd6ff');
    for (let i = 0; i < GUIDE_BODY_LINES; i++) this.body.push(new PixelText(this, ''));
    this.texts = [this.back, this.count, this.hint, this.nameText, this.groupText, ...this.body, this.label];

    this.keys = new InputReader(this.game.canvas);
    this.keys.flush();
    audio.music('greenway');

    const onDown = (ptr: Phaser.Input.Pointer): void => this.tap(ptr.x, ptr.y);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, onDown);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.keys.destroy();
      for (const t of this.texts) t.destroy();
      this.texts = [];
      delete (window as unknown as { __guide?: unknown }).__guide;
    });

    // A hook for checks: jump to an entry and freeze its demo at a frame.
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('test')) {
      (window as unknown as { __guide?: unknown }).__guide = {
        show: (index: number, frame = 0): string => {
          this.show(index);
          this.t = frame;
          this.held = true;
          this.play(GUIDE[this.index]!.id, frame % PERIOD[GUIDE[this.index]!.id]);
          return GUIDE[this.index]!.name;
        },
        resume: (): void => {
          this.held = false;
        },
      };
    }

    this.layout();
    this.cameras.main.fadeIn(250, 0, 0, 0);
  }

  // ------------------------------------------------------------ paging

  private show(index: number): void {
    const n = GUIDE.length;
    const next = ((index % n) + n) % n;
    if (next === this.index) return;
    this.index = next;
    this.t = 0;
    audio.sfx('move');
    this.layout();
  }

  private leave(): void {
    if (this.leaving || this.frames < 12) return;
    this.leaving = true;
    audio.sfx('select');
    const cam = this.cameras.main;
    const choice = this.choice;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('title', { choice }));
    cam.fadeOut(200, 0, 0, 0);
  }

  private tap(x: number, y: number): void {
    audio.unlock();
    const z = this.zoom;
    const row = this.originY + STRIP_Y * z;
    // The strip of icons: a tap picks that entry.
    if (y >= row - 4 * z && y <= row + (ICON_PITCH + 4) * z) {
      const i = Math.floor((x - this.stripX) / (ICON_PITCH * z));
      if (i >= 0 && i < GUIDE.length) {
        this.show(i);
        return;
      }
    }
    // The top-left corner goes back; the rest of the page turns it.
    if (y < row - 4 * z && x < this.scale.width * 0.3) this.leave();
    else if (x < this.scale.width / 2) this.show(this.index - 1);
    else this.show(this.index + 1);
  }

  // ------------------------------------------------------------ layout

  private layout(): void {
    if (this.texts.length === 0) return;
    const W = Math.max(1, this.scale.width);
    const H = Math.max(1, this.scale.height);
    const plan = planGuide(W, H);
    const z = plan.zoom;
    this.zoom = z;
    const viewW = plan.viewW;
    this.cameras.main.setBackgroundColor('#3f8fe8');

    this.sky.setDisplaySize(W, H);
    this.far.setScale(z).setSize(viewW, HILLS_H).setPosition(0, H - (HILLS_H - 2) * z);
    this.near.setScale(z).setSize(viewW, HILLS_H).setPosition(0, H - (HILLS_H - 22) * z);

    const entry = GUIDE[this.index]!;
    const touch = isTouchDevice();
    const { what, tip } = guideLines(entry, plan, touch);

    // The page is placed a little below the top when there is room to spare.
    const pageH = plan.bodyY + (plan.lines * 2 + 1) * LINE_H;
    const top = Math.max(0, Math.floor((plan.viewH - pageH) / 3));
    this.originY = top * z;
    const at = (t: PixelText, x: number, y: number, k = 1): void => {
      t.image.setPosition(Math.round(x * z), Math.round((top + y) * z)).setScale(z * k).setDepth(6);
    };

    // Header.
    this.count.set(`GUIDE ${this.index + 1}/${GUIDE.length}`);
    at(this.back, 6, HEADER_Y);
    at(this.count, touch ? 6 + this.back.width + 10 : 6, HEADER_Y);
    at(this.hint, viewW - 6 - this.hint.width, HEADER_Y);
    this.hint.image.setVisible(this.hint.width + this.count.width + this.back.width + 30 <= viewW);

    // The strip of icons, with a frame round the chosen one.
    const stripW = GUIDE.length * ICON_PITCH;
    const stripLeft = Math.round((viewW - stripW) / 2);
    this.stripX = stripLeft * z;
    this.icons.forEach((icon, i) => {
      const k = icon.getData('scale') as number;
      icon
        .setPosition((stripLeft + i * ICON_PITCH + ICON_PITCH / 2) * z, (top + STRIP_Y + ICON_PITCH / 2) * z)
        .setScale(z * k * ICON_SHRINK)
        .setAlpha(i === this.index ? 1 : 0.55);
    });
    this.marker.clear();
    this.marker.lineStyle(z, 0xffe066, 1);
    this.marker.strokeRect((stripLeft + this.index * ICON_PITCH) * z - z / 2, (top + STRIP_Y) * z - z / 2, ICON_PITCH * z + z, ICON_PITCH * z + z);

    // The stage: centred with the words under it, or on the left with the
    // words beside it when the window is short.
    const stageLeft = plan.stageX;
    this.stage.setPosition(stageLeft * z, (top + STAGE_Y) * z).setScale(z);

    // Name, kind, and the two paragraphs.
    const textLeft = plan.textX;
    this.nameText.set(entry.name);
    this.groupText.set(entry.group);
    const nameScale = plan.bigName ? 2 : 1;
    at(this.nameText, textLeft, plan.nameY, nameScale);
    at(this.groupText, textLeft + this.nameText.width * nameScale + 10, plan.nameY + (plan.bigName ? TEXT_HEIGHT - 2 : 0));
    let y = plan.bodyY;
    this.body.forEach((line, i) => {
      const fromTip = i >= what.length;
      const text = fromTip ? tip[i - what.length] : what[i];
      line.set(text ?? '', fromTip ? '#8df5b5' : '#f4f7ff');
      line.image.setVisible(text !== undefined);
      if (text === undefined) return;
      // A small gap between the two paragraphs.
      if (fromTip && i === what.length) y += 3;
      at(line, textLeft, y);
      y += LINE_H;
    });

    // A dark wash over the backdrop so the words read, and a panel for the stage.
    this.shade.clear();
    this.shade.fillStyle(0x0b1020, 0.72);
    this.shade.fillRect(0, 0, W, H);
    this.shade.fillStyle(0x6fa8dc, 0.9);
    this.shade.fillRect(stageLeft * z, (top + STAGE_Y) * z, STAGE_W * z, STAGE_H * z);
    this.shade.lineStyle(z, 0x0b1020, 1);
    this.shade.strokeRect(stageLeft * z - z / 2, (top + STAGE_Y) * z - z / 2, STAGE_W * z + z, STAGE_H * z + z);
  }

  // ------------------------------------------------------------ the demos

  private clearStage(): void {
    for (const g of this.ground) g.setVisible(true);
    for (const b of this.blocks) b.setVisible(false).setAlpha(1);
    this.crack.setVisible(false);
    this.item.setVisible(false);
    for (const m of this.mobs) m.setVisible(false).setAlpha(1);
    this.hero.setVisible(false).setAlpha(1);
    for (const s of this.shots) s.setVisible(false).setRotation(0).setFlipX(false);
    this.burst.setVisible(false);
    for (const h of this.hearts) h.setVisible(false).setScale(1);
    this.label.image.setVisible(false);
  }

  private heroAt(x: number, frame: HeroFrame, pose: HeroPose = {}): void {
    this.hero
      .setTexture(pose.big ? 'hero-big' : 'hero', frame)
      .setPosition(Math.round(x), Math.round(GROUND - (pose.up ?? 0)))
      .setFlipX(pose.left === true)
      .setAlpha(pose.alpha ?? 1)
      .setVisible(true);
  }

  /** Mobs face the hero (left) unless told otherwise. */
  private mobAt(i: number, key: string, frame: string, x: number, up = 0, faceRight = false): void {
    this.mobs[i]!
      .setTexture(key, frame)
      .setPosition(Math.round(x), Math.round(GROUND - up))
      .setFlipX(!faceRight)
      .setVisible(true);
  }

  private itemAt(kind: PickupKind, x: number, t: number): void {
    this.item
      .setFrame(kind)
      .setPosition(Math.round(x), Math.round(GROUND - 1 - Math.sin(t * 0.12)))
      .setVisible(true);
  }

  /** A tile in column `col`; row 0 stands on the ground, row -1 fills a pit. */
  private blockAt(i: number, tile: number, col: number, row = 0, alpha = 1): void {
    this.blocks[i]!
      .setFrame(`t${tile}`)
      .setPosition(col * TILE, GROUND - (row + 1) * TILE)
      .setAlpha(alpha)
      .setVisible(true);
  }

  /** Cracks spreading over the block in slot `i` as it is mined. */
  private crackOn(i: number, u: number): void {
    const b = this.blocks[i]!;
    this.crack
      .setFrame(`f${Math.min(2, Math.floor(u * 3))}`)
      .setPosition(b.x, b.y)
      .setVisible(true);
  }

  private shotAt(i: number, key: string, frame: string | undefined, x: number, up: number, rotation = 0): void {
    this.shots[i]!
      .setTexture(key, frame)
      .setPosition(Math.round(x), Math.round(GROUND - up))
      .setRotation(rotation)
      .setVisible(true);
  }

  /** A flash that swells and fades as `u` goes from 0 to 1. */
  private burstAt(x: number, up: number, u: number, size = 1): void {
    if (u <= 0 || u >= 1) return;
    this.burst
      .setPosition(x, GROUND - up)
      .setScale((0.3 + 1.1 * u) * size)
      .setAlpha(1 - u * u)
      .setVisible(true);
  }

  /** Words that rise and fade, like the game's pickup notes. */
  private note(text: string, x: number, t: number, from: number): void {
    const u = span(t, from, from + 55);
    if (t < from || u >= 1) return;
    this.label.set(text);
    this.label.image
      .setPosition(Math.round(Math.max(2, Math.min(STAGE_W - this.label.width - 2, x - this.label.width / 2))), Math.round(GROUND - 26 - 12 * u))
      .setAlpha(1 - u * u)
      .setVisible(true);
  }

  /** The hero standing, or running between two points over a stretch of frames. */
  private heroRun(t: number, from: number, to: number, a: number, b: number, pose: HeroPose = {}): void {
    const moving = t >= a && t < b;
    this.heroAt(mix(from, to, span(t, a, b)), moving ? runFrame(t) : 'idle', { ...pose, left: moving ? to < from : pose.left });
  }

  private play(id: DemoId, t: number): void {
    this.clearStage();
    switch (id) {
      case 'chaser': {
        // It closes in; the hero jumps on its head.
        const down = t >= 126;
        if (t < 172) this.mobAt(0, 'mob-chaser', down ? 'flat' : walk(t), mix(160, 80, span(t, 0, 112)));
        if (t < 96) this.heroAt(44, 'idle');
        else if (t < 126) this.heroAt(mix(44, 80, span(t, 96, 126)), 'jump', { up: arc(span(t, 96, 126), 0, 20, 16) });
        else if (t < 148) this.heroAt(mix(80, 100, span(t, 126, 148)), 'fall', { up: arc(span(t, 126, 148), 20, 0, 8) });
        else this.heroAt(100, 'idle');
        break;
      }
      case 'exploder': {
        // It creeps up to a soil wall, lights its fuse and blows the wall away.
        const boom = t >= 150;
        if (!boom) {
          this.blockAt(0, TileFrame.SOIL, 4, 0);
          this.blockAt(1, TileFrame.SOIL, 4, 1);
          const fuse = t >= 80;
          const frame = !fuse ? walk(t) : t >= 132 ? 'swell' : Math.floor(t / 6) % 2 === 0 ? 'flash' : 'walk1';
          this.mobAt(0, 'mob-exploder', frame, mix(160, 92, span(t, 0, 80)));
        }
        this.burstAt(88, 12, span(t, 150, 178), 1.5);
        if (t >= 164) this.itemAt('powder', 92, t);
        if (t < 90) this.heroAt(34, 'idle');
        else if (t < 186) this.heroRun(t, 34, 14, 90, 126);
        else this.heroRun(t, 14, 34, 186, 216);
        break;
      }
      case 'archer': {
        // The hero shelters behind crates; the arrow arcs over and sticks in them.
        this.blockAt(0, TileFrame.CRATE, 4, 0);
        this.blockAt(1, TileFrame.CRATE, 4, 1);
        this.heroAt(48, 'idle');
        this.mobAt(0, 'mob-archer', t >= 50 && t < 96 ? 'draw' : 'idle', 150);
        if (t >= 96 && t < 150) {
          const u = span(t, 96, 150);
          const at = (v: number): [number, number] => [mix(140, 84, v), arc(v, 14, 22, 16)];
          const [x, up] = at(u);
          const [x2, up2] = at(u + 0.02);
          this.shotAt(0, 'arrow', undefined, x, up, Math.atan2(up - up2, x2 - x));
        } else if (t >= 150 && t < 188) {
          this.shotAt(0, 'arrow', undefined, 84, 22, Math.PI * 0.9);
        }
        break;
      }
      case 'beetle': {
        // Stomp it into its shell, kick the shell into a husk, hop it on the way back.
        const shell = t >= 86;
        let bx = 112 + Math.sin(t / 14) * 6;
        if (shell) bx = t < 112 ? 112 : t < 138 ? mix(112, 166, span(t, 112, 138)) : mix(166, 8, span(t, 138, 200));
        if (t < 200) this.mobAt(0, 'mob-beetle', shell ? 'shell' : walk(t), bx, 0, !shell && Math.cos(t / 14) > 0);
        if (t < 132) this.mobAt(1, 'mob-chaser', walk(t), 154);
        else if (t < 166) this.mobAt(1, 'mob-chaser', 'flat', 154);
        if (t < 60) this.heroRun(t, 40, 84, 24, 60);
        else if (t < 86) this.heroAt(mix(84, 112, span(t, 60, 86)), 'jump', { up: arc(span(t, 60, 86), 0, 13, 20) });
        else if (t < 104) this.heroAt(mix(112, 98, span(t, 86, 104)), 'fall', { up: arc(span(t, 86, 104), 13, 0, 8) });
        else if (t < 150) this.heroRun(t, 98, 103, 104, 112);
        else if (t < 180) this.heroAt(103, 'jump', { up: arc(span(t, 150, 180), 0, 0, 22) });
        else this.heroAt(103, 'idle');
        break;
      }
      case 'stalker': {
        // It jumps the shot, lunges when the hero turns away, and is stomped as it recovers.
        const dodge = t >= 56 && t < 86;
        const crouch = t >= 112 && t < 136;
        const dash = t >= 136 && t < 160;
        const down = t >= 190;
        const sx = t < 136 ? 124 : t < 160 ? mix(124, 72, span(t, 136, 160)) : 72;
        if (t < 232) this.mobAt(0, 'mob-stalker', down ? 'flat' : crouch ? 'crouch' : dash ? 'dash' : 'walk1', sx, dodge ? arc(span(t, 56, 86), 0, 0, 24) : 0);
        if (t >= 34 && t < 84) this.shotAt(0, 'flame', `flame${Math.floor(t / 4) % 2}`, mix(56, 172, span(t, 34, 84)), 8);
        if (t < 100) this.heroAt(44, 'idle');
        else if (t < 162) this.heroAt(44, 'idle', { left: true });
        else if (t < 190) this.heroAt(mix(44, 72, span(t, 162, 190)), 'jump', { up: arc(span(t, 162, 190), 0, 20, 14) });
        else if (t < 210) this.heroAt(mix(72, 90, span(t, 190, 210)), 'fall', { up: arc(span(t, 190, 210), 20, 0, 8) });
        else this.heroAt(90, 'idle');
        break;
      }
      case 'boss': {
        // A bomb, then a leap whose landing sends a wave each way along the floor.
        const leap = t >= 168 && t < 196;
        const frame = t >= 40 && t < 72 ? 'raise' : (t >= 140 && t < 168) || (t >= 196 && t < 212) ? 'stamp' : 'idle';
        this.mobAt(0, 'mob-boss', frame, 134, leap ? arc(span(t, 168, 196), 0, 0, 11) : 0);
        if (t >= 72 && t < 124) this.shotAt(0, 'bomb', undefined, mix(120, 66, span(t, 72, 124)), arc(span(t, 72, 124), 28, 4, 12));
        this.burstAt(66, 8, span(t, 124, 150), 1.2);
        if (t >= 196) {
          const reach = (t - 196) * 1.7;
          if (118 - reach > 6) this.shotAt(0, 'wave', undefined, 118 - reach, 5);
          if (150 + reach < STAGE_W - 6) this.shotAt(1, 'wave', undefined, 150 + reach, 5);
          this.shots[0]!.setFlipX(true);
        }
        if (t < 84) this.heroAt(46, 'idle');
        else if (t < 236) this.heroRun(t, 46, 22, 84, 116);
        else if (t < 266) this.heroAt(22, 'jump', { up: arc(span(t, 236, 266), 0, 0, 20) });
        else this.heroAt(22, 'idle');
        break;
      }
      case 'grow': {
        if (t < 72) this.itemAt('grow', 104, t);
        const big = t >= 96 || (t >= 72 && Math.floor(t / 4) % 2 === 0);
        if (t < 72) this.heroRun(t, 36, 104, 12, 72);
        else if (t < 96) this.heroAt(104, 'idle', { big });
        else this.heroRun(t, 104, 150, 96, 150, { big: true });
        break;
      }
      case 'flower': {
        // Two hearts of three; the flower fills the third.
        if (t < 76) this.itemAt('flower', 110, t);
        this.hearts.forEach((h, i) => {
          const healed = i < 2 || t >= 76;
          h.setFrame(healed ? 'heart' : 'heart-empty')
            .setPosition(76 + i * 12, 9)
            .setScale(i === 2 && t >= 76 ? 1 + 0.6 * (1 - span(t, 76, 96)) : 1)
            .setVisible(true);
        });
        this.heroRun(t, 36, 110, 12, 76);
        break;
      }
      case 'bolt': {
        // Unseen, the hero is walked straight past.
        if (t < 50) this.itemAt('bolt', 72, t);
        const unseen = t >= 50 && t < 205;
        const fading = t >= 170 && Math.floor(t / 5) % 2 === 0;
        this.heroRun(t, 36, 72, 10, 50, { alpha: unseen ? (fading ? 0.7 : 0.3) : 1 });
        if (t >= 50 && t < 205) this.mobAt(0, 'mob-chaser', walk(t), mix(168, 8, span(t, 50, 205)));
        break;
      }
      case 'flame': {
        this.heroAt(44, 'idle');
        if (t < 74) this.mobAt(0, 'mob-archer', 'idle', 146);
        else if (t < 110) this.mobAt(0, 'mob-archer', 'flat', 146);
        if (t >= 30 && t < 74) this.shotAt(0, 'flame', `flame${Math.floor(t / 4) % 2}`, mix(56, 138, span(t, 30, 74)), 8);
        break;
      }
      case 'inferno': {
        // The shot fells the husk it hits; its burst takes the archer beside it.
        if (t < 46) this.itemAt('blaster', 72, t);
        this.heroRun(t, 36, 72, 10, 46);
        if (t < 104) {
          this.mobAt(0, 'mob-chaser', walk(t), 136);
          this.mobAt(1, 'mob-archer', 'idle', 154);
        } else if (t < 150) {
          this.mobAt(0, 'mob-chaser', 'flat', 136);
          this.mobAt(1, 'mob-archer', 'flat', 154);
        }
        if (t >= 70 && t < 104) this.shotAt(0, 'inferno', `inferno${Math.floor(t / 4) % 2}`, mix(88, 132, span(t, 70, 104)), 9);
        this.burstAt(140, 10, span(t, 104, 132), 1.4);
        break;
      }
      case 'sword': {
        // Dig it out of ore, then one swing for the zombie that comes too close.
        if (t < 50) {
          this.blockAt(0, TileFrame.ORE, 5, 0);
          if (t >= 12) this.crackOn(0, span(t, 12, 50));
        } else if (t < 78) {
          this.itemAt('sword', 88, t);
        }
        const cut = t >= 128;
        if (t >= 60 && t < 168) this.mobAt(0, 'mob-chaser', cut ? 'flat' : walk(t), mix(168, 106, span(t, 60, 120)));
        if (t < 58) this.heroAt(64, 'idle');
        else this.heroRun(t, 64, 88, 58, 78);
        // The swing: the blade sweeps over and down in front of the hero.
        if (t >= 120 && t < 132) this.shotAt(0, 'pickup', 'sword', 100, 12 - span(t, 120, 132) * 6, mix(-0.4, 1.9, span(t, 120, 132)));
        break;
      }
      case 'bombs': {
        // A lobbed bomb takes out a stone wall and the zombie behind it.
        this.heroAt(40, 'idle');
        const gone = t >= 68;
        if (!gone) {
          this.blockAt(0, TileFrame.STONE, 7, 0);
          this.blockAt(1, TileFrame.STONE, 7, 1);
        }
        if (t < 68) this.mobAt(0, 'mob-chaser', walk(t), 146);
        else if (t < 112) this.mobAt(0, 'mob-chaser', 'flat', 146);
        if (t >= 30 && t < 68) this.shotAt(0, 'bomb', undefined, mix(46, 108, span(t, 30, 68)), arc(span(t, 30, 68), 12, 8, 18), t * 0.3);
        this.burstAt(116, 12, span(t, 68, 98), 1.7);
        break;
      }
      case 'treasure': {
        // The compass says where; dig the stone out and take the chest.
        if (t < 112) {
          this.blockAt(0, TileFrame.STONE, 6, 0);
          this.blockAt(1, TileFrame.STONE, 7, 0);
          if (t >= 72) this.crackOn(0, span(t, 72, 112));
        } else {
          this.blockAt(1, TileFrame.STONE, 7, 0);
          if (t < 150) this.itemAt('treasure', 104, t);
        }
        if (t < 126) this.heroRun(t, 36, 86, 10, 62);
        else this.heroRun(t, 86, 104, 126, 150);
        this.note('DIG HERE', 104, t, 56);
        this.note('+20 COINS', 104, t, 150);
        break;
      }
      case 'life': {
        // Hidden behind soil: dig it out and take it.
        if (t < 90) {
          this.blockAt(0, TileFrame.SOIL, 6, 0);
          if (t >= 50) this.crackOn(0, span(t, 50, 90));
        } else if (t < 126) {
          this.itemAt('life', 104, t);
        }
        if (t < 100) this.heroRun(t, 40, 86, 12, 50);
        else this.heroRun(t, 86, 104, 100, 126);
        this.note('+1 LIFE', 104, t, 126);
        break;
      }
      case 'powder': {
        if (t < 36) this.mobAt(0, 'mob-exploder', t >= 20 ? 'swell' : Math.floor(t / 5) % 2 === 0 ? 'flash' : 'walk1', 124);
        this.burstAt(124, 10, span(t, 36, 64), 1.4);
        if (t >= 50 && t < 130) this.itemAt('powder', 124, t);
        this.heroRun(t, 36, 124, 72, 130);
        this.note('+1 POWDER', 124, t, 130);
        break;
      }
      case 'arrows': {
        if (t < 78) this.mobAt(0, 'mob-archer', 'idle', 128);
        else if (t < 104) this.mobAt(0, 'mob-archer', 'flat', 128);
        if (t >= 104 && t < 136) this.itemAt('arrows', 128, t);
        if (t < 52) this.heroRun(t, 40, 100, 6, 52);
        else if (t < 78) this.heroAt(mix(100, 128, span(t, 52, 78)), 'jump', { up: arc(span(t, 52, 78), 0, 20, 14) });
        else if (t < 98) this.heroAt(mix(128, 110, span(t, 78, 98)), 'fall', { up: arc(span(t, 78, 98), 20, 0, 8), left: true });
        else this.heroRun(t, 110, 128, 116, 136);
        this.note('+3 ARROWS', 128, t, 136);
        break;
      }
      case 'tools': {
        // Dig a soil block out, then lay two crates across a pit and walk over.
        this.ground[7]!.setVisible(false);
        this.ground[8]!.setVisible(false);
        if (t < 60) {
          this.blockAt(0, TileFrame.SOIL, 4, 0);
          if (t >= 14) this.crackOn(0, span(t, 14, 60));
        }
        if (t >= 126) this.blockAt(1, TileFrame.CRATE, 7, -1);
        if (t >= 152) this.blockAt(2, TileFrame.CRATE, 8, -1);
        if (t < 70) this.heroAt(52, 'idle');
        else if (t < 176) this.heroRun(t, 52, 104, 70, 110);
        else this.heroRun(t, 104, 160, 176, 230);
        break;
      }
      case 'tnt': {
        // A flame shot lights it; it flashes, then takes the stone with it.
        this.heroAt(44, 'idle');
        if (t < 104) {
          const flash = t >= 58 && Math.floor(t / 5) % 2 === 0;
          this.blockAt(0, TileFrame.TNT, 7, 0, flash ? 0.45 : 1);
          this.blockAt(1, TileFrame.STONE, 8, 0);
          this.blockAt(2, TileFrame.STONE, 8, 1);
        }
        if (t >= 20 && t < 58) this.shotAt(0, 'flame', `flame${Math.floor(t / 4) % 2}`, mix(56, 110, span(t, 20, 58)), 8);
        this.burstAt(128, 14, span(t, 104, 136), 1.8);
        break;
      }
    }
  }

  // ------------------------------------------------------------ loop

  update(_time: number, delta: number): void {
    if (this.texts.length === 0) return;
    // Count steps at 60 a second whatever the display's refresh rate.
    this.clock += Math.min(delta, 100);
    const steps = Math.floor(this.clock / STEP_MS);
    this.clock -= steps * STEP_MS;
    this.frames += steps;
    this.keys.pollPad();
    audio.update();

    if (this.keys.take('mute')) {
      const on = !(audio.sfxOn || audio.musicOn);
      audio.setSfx(on);
      audio.setMusic(on);
    }
    if (!this.leaving) {
      if (this.keys.take('left')) this.show(this.index - 1);
      if (this.keys.take('right') || this.keys.take('confirm')) this.show(this.index + 1);
      if (this.keys.take('pause') || this.keys.take('guide')) this.leave();
    }
    this.keys.flush();

    const id = GUIDE[this.index]!.id;
    this.play(id, this.t % PERIOD[id]);
    if (!this.held) this.t += steps;
    this.far.tilePositionX = this.frames * 0.05;
    this.near.tilePositionX = this.frames * 0.12;
  }
}
