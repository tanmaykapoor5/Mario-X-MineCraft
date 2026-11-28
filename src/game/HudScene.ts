import * as Phaser from 'phaser';
import { STEP_HZ } from '../sim/constants.ts';
import {
  END_SCREEN_LOCK,
  HEAT_MAX,
  HURRY_SECONDS,
  INVISIBLE_FRAMES,
  MAX_HEARTS,
  RECIPES,
  START_HEARTS,
  TNT_SLOT,
  canCraft,
  nearestTreasure,
  placeSlot,
  treasureTotal,
  weatherNow,
} from '../sim/world.ts';
import type { WeatherKind } from '../sim/weather.ts';
import { audio } from './audio.ts';
import { PAUSE_ITEMS, type PauseItem, type PlayScene } from './PlayScene.ts';
import { PixelText, TEXT_HEIGHT } from './pixelfont.ts';
import { isTouchDevice } from './touch.ts';

const HELP_LINES = [
  'MOVE    ARROWS OR A / D',
  'JUMP    SPACE',
  'RUN     SHIFT',
  'MINE    E OR LEFT CLICK',
  'BUILD   Q OR RIGHT CLICK',
  'AIM     UP / DOWN, OR THE MOUSE',
  'FIRE    F - FLAME GUN, REFILLS ITSELF',
  'SWORD   F WITH A MOB IN REACH',
  'BOMB    B - THROWS ONE',
  'STOMP   LAND ON A MOB',
  'TUBE    DOWN',
  'BLOCK   1-5 CHOOSE, T NEXT',
  'CRAFT   C',
  'RETRY   R - COSTS A LIFE',
  'MENU    ESC      SOUND   M',
];

const INTRO_FRAMES = 170;
const LINE_H = TEXT_HEIGHT + 3;

/** The weather as the counter shows it. */
const WEATHER_NAME: Record<WeatherKind, string> = { clear: '', rain: 'RAIN', storm: 'STORM', snow: 'SNOW', fog: 'FOG' };

function clock(ticks: number): string {
  const total = Math.floor(ticks / STEP_HZ);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

/** The same tip, worded for on-screen buttons instead of keys. */
function touchHint(text: string): string {
  if (text.startsWith('ARROWS:')) return 'ARROWS MOVE. JUMP AND RUN ARE ON THE RIGHT';
  return text
    .replace('PRESS F TO', 'PRESS FIRE TO')
    .replace('HOLD E: MINE', 'HOLD THE MINE BUTTON')
    .replace('DOWN + Q:', 'DOWN + BUILD:')
    .replace('C: CRAFT.', 'CRAFT:')
    .replace('B: THROW A BOMB.', 'BOMB BUTTON: THROW ONE.')
    .replace('DOWN: ENTER', 'PRESS DOWN: ENTER');
}

function pauseLabel(item: PauseItem): string {
  switch (item) {
    case 'resume':
      return 'RESUME';
    case 'restart':
      return 'RESTART LEVEL';
    case 'sound':
      return `SOUND: ${audio.sfxOn ? 'ON' : 'OFF'}`;
    case 'music':
      return `MUSIC: ${audio.musicOn ? 'ON' : 'OFF'}`;
    case 'controls':
      return 'CONTROLS';
    case 'quit':
      return 'QUIT TO TITLE';
  }
}

/**
 * Everything drawn over the game: counters, tips, the level card, the boss's
 * health, the pause menu and the end screens. It reads the play scene's
 * state and passes menu clicks back to it.
 */
export class HudScene extends Phaser.Scene {
  private head!: Phaser.GameObjects.Image;
  private hearts: Phaser.GameObjects.Image[] = [];
  private coin!: Phaser.GameObjects.Image;
  private ammoIcon!: Phaser.GameObjects.Image;
  private flameIcon!: Phaser.GameObjects.Image;
  private lives!: PixelText;
  private coins!: PixelText;
  private ammo!: PixelText;
  private slotIcons: Phaser.GameObjects.Image[] = [];
  private slotCounts: PixelText[] = [];
  private powderIcon!: Phaser.GameObjects.Image;
  private arrowsIcon!: Phaser.GameObjects.Image;
  /** Sword swings left and bombs held, shown only while there are some. */
  private swordIcon!: Phaser.GameObjects.Image;
  private bombIcon!: Phaser.GameObjects.Image;
  private sword!: PixelText;
  private bombs!: PixelText;
  /** The treasure compass: how many found, and how far the next one is. */
  private hunt!: PixelText;
  private huntFar!: PixelText;
  private powder!: PixelText;
  private quiver!: PixelText;
  private score!: PixelText;
  private clock!: PixelText;
  /** The weather, under the clock while there is any. */
  private sky!: PixelText;
  private craftTitle!: PixelText;
  private craftRows: PixelText[] = [];
  private craftHave!: PixelText;
  /** Screen rectangles of the crafting rows, for the mouse. */
  private craftRects: Phaser.Geom.Rectangle[] = [];
  private cloak!: PixelText;
  private bossName!: PixelText;
  private helpTip!: PixelText;
  private hint!: PixelText;
  private panel!: Phaser.GameObjects.Graphics;
  private vignette!: Phaser.GameObjects.Image;
  private title!: PixelText;
  private lines: PixelText[] = [];
  private menu: PixelText[] = [];
  private help: PixelText[] = [];
  private all: PixelText[] = [];
  private shownHint = '';
  private hintAlpha = 0;
  /** Screen rectangles of the pause-menu items, for the mouse. */
  private menuRects: Phaser.Geom.Rectangle[] = [];
  private readonly touch = isTouchDevice();

  constructor() {
    super('hud');
  }

  create(): void {
    // Darkened corners sit under every other HUD element.
    this.vignette = this.add.image(0, 0, 'vignette').setOrigin(0, 0);
    this.panel = this.add.graphics();
    this.head = this.add.image(0, 0, 'icons', 'head').setOrigin(0, 0);
    this.hearts = [];
    for (let i = 0; i < MAX_HEARTS; i++) this.hearts.push(this.add.image(0, 0, 'icons', 'heart').setOrigin(0, 0));
    this.coin = this.add.image(0, 0, 'icons', 'coin').setOrigin(0, 0);
    this.ammoIcon = this.add.image(0, 0, 'icons', 'ammo').setOrigin(0, 0);
    this.flameIcon = this.add.image(0, 0, 'icon-flame').setOrigin(0, 0);
    this.lives = new PixelText(this, 'x3');
    this.coins = new PixelText(this, 'x0');
    this.slotIcons = [0, 1, 2, 3, 4].map((i) => this.add.image(0, 0, 'slots', `s${i}`).setOrigin(0, 0));
    this.slotCounts = [0, 1, 2, 3, 4].map(() => new PixelText(this, '0'));
    this.powderIcon = this.add.image(0, 0, 'pickup', 'powder').setOrigin(0, 0);
    this.arrowsIcon = this.add.image(0, 0, 'pickup', 'arrows').setOrigin(0, 0);
    this.powder = new PixelText(this, '0');
    this.quiver = new PixelText(this, '0');
    this.swordIcon = this.add.image(0, 0, 'pickup', 'sword').setOrigin(0, 0);
    this.bombIcon = this.add.image(0, 0, 'pickup', 'bombs').setOrigin(0, 0);
    this.sword = new PixelText(this, '0');
    this.bombs = new PixelText(this, '0');
    this.hunt = new PixelText(this, '', '#ffe066');
    this.huntFar = new PixelText(this, '', '#f4f7ff');
    this.score = new PixelText(this, 'SCORE 0');
    this.clock = new PixelText(this, 'TIME 0');
    this.sky = new PixelText(this, '', '#cfe0ff');
    this.craftTitle = new PixelText(this, 'CRAFT', '#8df5b5');
    this.craftRows = RECIPES.map((r) => new PixelText(this, r.name));
    this.craftHave = new PixelText(this, '', '#c9d4f0');
    this.craftRects = RECIPES.map(() => new Phaser.Geom.Rectangle(0, 0, 0, 0));
    this.ammo = new PixelText(this, 'x0', '#ffb347');
    this.cloak = new PixelText(this, 'INVISIBLE', '#ffe066');
    this.bossName = new PixelText(this, 'THE WARDEN', '#ff8fa0');
    this.helpTip = new PixelText(this, 'ESC: MENU  H: HELP  C: CRAFT', '#c9d4f0');
    this.hint = new PixelText(this, '');
    this.title = new PixelText(this, '');
    this.lines = [0, 1, 2, 3].map(() => new PixelText(this, ''));
    this.menu = PAUSE_ITEMS.map((it) => new PixelText(this, pauseLabel(it)));
    this.help = HELP_LINES.map((l) => new PixelText(this, l));
    this.all = [
      this.lives,
      this.coins,
      this.ammo,
      this.cloak,
      this.bossName,
      this.helpTip,
      this.hint,
      this.title,
      this.powder,
      this.quiver,
      this.score,
      this.clock,
      this.sky,
      this.sword,
      this.bombs,
      this.hunt,
      this.huntFar,
      this.craftTitle,
      this.craftHave,
      ...this.slotCounts,
      ...this.craftRows,
      ...this.lines,
      ...this.menu,
      ...this.help,
    ];
    this.menuRects = PAUSE_ITEMS.map(() => new Phaser.Geom.Rectangle(0, 0, 0, 0));
    this.shownHint = '';
    this.hintAlpha = 0;

    const itemAt = (x: number, y: number): number => this.menuRects.findIndex((r) => r.width > 0 && r.contains(x, y));
    const onMove = (ptr: Phaser.Input.Pointer): void => {
      const play = this.scene.get('play') as PlayScene;
      if (play.craftOn) {
        const c = this.craftRects.findIndex((r) => r.width > 0 && r.contains(ptr.x, ptr.y));
        if (c >= 0) play.craftIndex = c;
        return;
      }
      if (!play.paused || play.helpOn) return;
      const i = itemAt(ptr.x, ptr.y);
      if (i >= 0 && play.menuIndex !== i) play.menuIndex = i;
    };
    const onDown = (ptr: Phaser.Input.Pointer): void => {
      const play = this.scene.get('play') as PlayScene;
      audio.unlock();
      if (play.victory) {
        play.finish();
        return;
      }
      if (play.craftOn) {
        const c = this.craftRects.findIndex((r) => r.width > 0 && r.contains(ptr.x, ptr.y));
        if (c >= 0) play.craftChoose(c);
        else play.setCrafting(false);
        return;
      }
      if (!play.paused) return;
      if (play.helpOn) {
        play.helpOn = false;
        return;
      }
      const i = itemAt(ptr.x, ptr.y);
      if (i < 0) return;
      play.menuIndex = i;
      play.choose(PAUSE_ITEMS[i]!);
    };
    this.input.on(Phaser.Input.Events.POINTER_MOVE, onMove);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, onDown);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_MOVE, onMove);
      this.input.off(Phaser.Input.Events.POINTER_DOWN, onDown);
      for (const t of this.all) t.destroy();
      this.all = [];
      this.lines = [];
      this.menu = [];
      this.help = [];
      this.hearts = [];
      this.slotIcons = [];
      this.slotCounts = [];
      this.craftRows = [];
    });
  }

  update(): void {
    const play = this.scene.get('play') as PlayScene;
    const w = play.world;
    if (!w || this.all.length === 0) return;

    const s = play.zoom; // one HUD pixel is one game pixel
    const W = this.scale.width;
    const H = this.scale.height;
    const m = 6 * s;
    const g = this.panel;
    g.clear();
    this.vignette.setDisplaySize(W, H);
    const centre = (t: PixelText, y: number, scale: number): void => {
      t.image.setPosition(Math.round((W - t.width * scale) / 2), Math.round(y)).setScale(scale);
    };
    /** The largest whole scale, up to `max`, at which `width` game pixels fit across the screen. */
    const fit = (width: number, max: number): number => {
      let k = max;
      while (k > 1 && width * k > W - 2 * m) k--;
      return k;
    };

    // ---- Counters, top left. Row one: lives, hearts, coins, the flame
    // gun's meter and, if held, shots in the better gun.
    this.lives.set(`x${w.lives}`);
    this.coins.set(`x${w.coins}`);
    this.ammo.set(`x${w.ammo}`);
    const slots = Math.max(START_HEARTS, w.hearts);
    const hasAmmo = w.ammo > 0;
    const meterW = HEAT_MAX * 5;
    const row1 = 10 + this.lives.width + 8 + slots * 10 + 8 + 10 + this.coins.width + 8 + 11 + meterW + (hasAmmo ? 8 + 10 + this.ammo.width : 0) + 4;
    // Row two: the hotbar, then the crafting materials.
    const active = placeSlot(w);
    const counts = [w.inv[0]!, w.inv[1]!, w.inv[2]!, w.inv[3]!, w.tnt];
    counts.forEach((n, i) => this.slotCounts[i]!.set(String(n), n > 0 ? '#f4f7ff' : '#6f7896'));
    this.powder.set(String(w.powder), w.powder > 0 ? '#f4f7ff' : '#6f7896');
    this.quiver.set(String(w.quiver), w.quiver > 0 ? '#f4f7ff' : '#6f7896');
    const slotW = (i: number): number => 10 + this.slotCounts[i]!.width + 3;
    this.sword.set(String(w.sword));
    this.bombs.set(String(w.grenades));
    const hasSword = w.sword > 0;
    const hasBombs = w.grenades > 0;
    const row2 =
      [0, 1, 2, 3, 4].reduce((sum, i) => sum + slotW(i), 0) +
      6 + 10 + this.powder.width + 4 + 10 + this.quiver.width + 4 +
      (hasSword ? 10 + this.sword.width + 4 : 0) +
      (hasBombs ? 10 + this.bombs.width + 4 : 0);
    const cs = fit(Math.max(row1, row2) + 8, s);
    const rowH = TEXT_HEIGHT + 5;
    g.fillStyle(0x0b1020, 0.55);
    g.fillRoundedRect(m - 3 * cs, m - 3 * cs, (Math.max(row1, row2) + 4) * cs, (rowH * 2 + 4) * cs, 3 * cs);
    let x = m;
    const place = (icon: Phaser.GameObjects.Image, text: PixelText): void => {
      icon.setPosition(x, m).setScale(cs);
      x += 11 * cs;
      text.image.setPosition(x, m + cs).setScale(cs);
      x += (text.width + 8) * cs;
    };
    place(this.head, this.lives);
    this.hearts.forEach((h, i) => {
      h.setVisible(i < slots);
      if (i >= slots) return;
      // The extra heart from a flower is gold; lost hearts are hollow.
      h.setFrame(i >= w.hearts ? 'heart-empty' : i >= START_HEARTS ? 'heart-gold' : 'heart');
      // The last heart beats as a warning.
      const beat = w.hearts === 1 && i === 0 && w.mode === 'play' && Math.floor(w.modeTimer / 12) % 2 === 0;
      h.setPosition(x, m + (beat ? -cs : 0)).setScale(cs);
      x += 10 * cs;
    });
    x += 8 * cs;
    place(this.coin, this.coins);
    // The flame gun's meter: one pip per shot ready.
    this.flameIcon.setPosition(x, m).setScale(cs);
    x += 11 * cs;
    for (let i = 0; i < HEAT_MAX; i++) {
      const ready = i < w.heat;
      g.fillStyle(ready ? 0xff8b3c : 0x3a4466, 1);
      g.fillRect(x + i * 5 * cs, m + 2 * cs, 4 * cs, 6 * cs);
      if (ready) {
        g.fillStyle(0xffd23f, 1);
        g.fillRect(x + i * 5 * cs, m + 2 * cs, 4 * cs, 2 * cs);
      }
    }
    x += (meterW + 8) * cs;
    this.ammoIcon.setVisible(hasAmmo);
    this.ammo.image.setVisible(hasAmmo);
    if (hasAmmo) place(this.ammoIcon, this.ammo);
    const row1End = x;

    // The hotbar. The slot the next block will come from is outlined.
    x = m;
    const y2 = m + rowH * cs;
    for (let i = 0; i <= TNT_SLOT; i++) {
      if (i === active) {
        g.fillStyle(0x8df5b5, 0.9);
        g.fillRect(x - cs, y2 - cs, 10 * cs, 10 * cs);
      } else if (i === w.slot) {
        g.fillStyle(0x8df5b5, 0.35);
        g.fillRect(x - cs, y2 - cs, 10 * cs, 10 * cs);
      }
      this.slotIcons[i]!.setPosition(x, y2).setScale(cs).setAlpha(counts[i]! > 0 ? 1 : 0.35);
      this.slotCounts[i]!.image.setPosition(x + 10 * cs, y2).setScale(cs);
      x += slotW(i) * cs;
    }
    x += 6 * cs;
    // Icons for the crafting materials are 16 px pictures, shown at half size.
    const half = cs / 2;
    this.powderIcon.setPosition(x, y2).setScale(half);
    this.powder.image.setPosition(x + 10 * cs, y2).setScale(cs);
    x += (10 + this.powder.width + 4) * cs;
    this.arrowsIcon.setPosition(x, y2).setScale(half);
    this.quiver.image.setPosition(x + 10 * cs, y2).setScale(cs);
    x += (10 + this.quiver.width + 4) * cs;
    // The sword and the bombs take their place in the row only while held.
    this.swordIcon.setVisible(hasSword).setPosition(x, y2).setScale(half);
    this.sword.image.setVisible(hasSword).setPosition(x + 10 * cs, y2).setScale(cs);
    if (hasSword) x += (10 + this.sword.width + 4) * cs;
    this.bombIcon.setVisible(hasBombs).setPosition(x, y2).setScale(half);
    this.bombs.image.setVisible(hasBombs).setPosition(x + 10 * cs, y2).setScale(cs);
    if (hasBombs) x += (10 + this.bombs.width + 4) * cs;
    // Whichever row runs further right decides where the score block can go.
    const leftEnd = Math.max(row1End, x);
    x = row1End;
    const countersBottom = m + (rowH * 2 + 2) * cs;

    // ---- Score and clock, top right.
    const seconds = Math.ceil(w.timeLeft / STEP_HZ);
    const hurry = seconds <= HURRY_SECONDS && w.mode === 'play';
    this.score.set(`SCORE ${w.score}`);
    this.clock.set(`TIME ${seconds}`, hurry ? (Math.floor(w.modeTimer / 15) % 2 === 0 ? '#ff8fa0' : '#ffe066') : '#f4f7ff');
    const weather = weatherNow(w);
    const skyOn = weather.kind !== 'clear' && weather.strength > 0.15;
    this.sky.set(skyOn ? WEATHER_NAME[weather.kind] : '');
    const rightRows = skyOn ? 3 : 2;
    const rightW = Math.max(this.score.width, this.clock.width, this.sky.width);
    const showRight = W - m - rightW * s > leftEnd + 4 * s;
    const rs = showRight ? s : fit(rightW + 8, s);
    // If the screen is too narrow for both, the score and clock move below the counters.
    const rightY = showRight ? m : countersBottom + 2 * s;
    this.score.image.setPosition(W - m - this.score.width * rs, rightY).setScale(rs);
    this.clock.image.setPosition(W - m - this.clock.width * rs, rightY + rowH * rs).setScale(rs);
    this.sky.image.setPosition(W - m - this.sky.width * rs, rightY + rowH * 2 * rs).setScale(rs).setVisible(skyOn);
    g.fillStyle(0x0b1020, 0.55);
    g.fillRoundedRect(W - m - (rightW + 3) * rs, rightY - 3 * rs, (rightW + 6) * rs, (rowH * rightRows + 4) * rs, 3 * rs);

    // ---- The treasure compass, under that block: shown wherever there is
    // treasure left to find. An arrow points to the nearest, with how far.
    const near = w.mode === 'play' || w.mode === 'pipe' ? nearestTreasure(w) : null;
    this.hunt.image.setVisible(near !== null);
    this.huntFar.image.setVisible(near !== null);
    if (near) {
      const close = near.tiles < 1.8;
      this.hunt.set(`TREASURE ${w.treasure}/${treasureTotal(w)}`);
      this.huntFar.set(close ? (near.buried ? 'DIG HERE' : 'HERE') : String(Math.round(near.tiles)), close ? '#8df5b5' : '#f4f7ff');
      const arrow = close ? 0 : 12;
      const wide = this.hunt.width + 6 + arrow + this.huntFar.width;
      const hy = rightY + (rowH * rightRows + 6) * rs;
      const hx = W - m - wide * rs;
      g.fillStyle(0x0b1020, 0.55);
      g.fillRoundedRect(hx - 3 * rs, hy - 3 * rs, (wide + 6) * rs, (rowH + 3) * rs, 3 * rs);
      this.hunt.image.setPosition(hx, hy).setScale(rs);
      this.huntFar.image.setPosition(hx + (this.hunt.width + 6 + arrow) * rs, hy).setScale(rs);
      if (!close) {
        // A small arrowhead turned toward the treasure.
        const ax = hx + (this.hunt.width + 6 + 5) * rs;
        const ay = hy + (TEXT_HEIGHT / 2 - 1) * rs;
        const angle = Math.atan2(near.dy, near.dx);
        const tip = (len: number, turn: number): [number, number] => [ax + Math.cos(angle + turn) * len * rs, ay + Math.sin(angle + turn) * len * rs];
        const [x1, y1] = tip(5, 0);
        const [x2, y2b] = tip(4, 2.5);
        const [x3, y3] = tip(4, -2.5);
        g.fillStyle(0xffe066, 1);
        g.fillTriangle(x1, y1, x2, y2b, x3, y3);
      }
    }

    // ---- Key reminder, bottom right, out of the way of everything else.
    const tipX = W - m - this.helpTip.width * s;
    this.helpTip.image
      .setPosition(tipX, H - m - TEXT_HEIGHT * s)
      .setScale(s)
      .setAlpha(0.8)
      .setVisible(!this.touch && !play.paused && !play.helpOn && !play.craftOn && !play.victory && W > 220 * s);

    // ---- Timers and boss health, stacked under the counters at top centre.
    let stackY = showRight && W - 2 * m - rightW * s - row1End > 150 * s ? m : countersBottom + (showRight ? 2 : rowH * 2 + 6) * s;
    const cloaked = w.invisible > 0 && w.mode === 'play';
    this.cloak.image.setVisible(cloaked);
    if (cloaked) {
      const barW = 64 * s;
      const bx = Math.round((W - barW) / 2);
      const by = stackY + (TEXT_HEIGHT + 2) * s;
      const ending = w.invisible < 60 && Math.floor(w.invisible / 5) % 2 === 0;
      centre(this.cloak, stackY, s);
      g.fillStyle(0x0b1020, 0.7);
      g.fillRect(bx - s, by - s, barW + 2 * s, 5 * s);
      g.fillStyle(ending ? 0xffffff : 0xffd23f, 1);
      g.fillRect(bx, by, Math.round(barW * Math.min(1, w.invisible / INVISIBLE_FRAMES)), 3 * s);
      stackY = by + 8 * s;
    }
    const boss = w.mode === 'play' || w.mode === 'dying' ? play.bossInfo() : null;
    this.bossName.image.setVisible(boss !== null);
    if (boss) {
      centre(this.bossName, stackY, s);
      const pip = (boss.max > 8 ? 7 : 10) * s;
      const gap = 2 * s;
      const total = boss.max * pip + (boss.max - 1) * gap;
      const bx = Math.round((W - total) / 2);
      const by = stackY + (TEXT_HEIGHT + 2) * s;
      g.fillStyle(0x0b1020, 0.7);
      g.fillRect(bx - 2 * s, by - 2 * s, total + 4 * s, 8 * s);
      for (let i = 0; i < boss.max; i++) {
        g.fillStyle(i < boss.hp ? 0xff5d6c : 0x3a4466, 1);
        g.fillRect(bx + i * (pip + gap), by, pip, 4 * s);
      }
    }

    // ---- Tip, bottom centre. It fades in and out as the player moves through it.
    // On a touch screen the tip waits for the level's name card to clear,
    // since both sit in the upper part of the screen there.
    const blocked = play.helpOn || play.paused || play.craftOn || (this.touch && play.introTimer < INTRO_FRAMES);
    const raw = blocked ? null : play.currentHint();
    const hint = raw && this.touch ? touchHint(raw) : raw;
    if (hint) {
      this.shownHint = hint;
      this.hintAlpha = Math.min(1, this.hintAlpha + 0.08);
    } else if (play.paused || play.helpOn || play.craftOn) {
      this.hintAlpha = 0; // never show through a menu
    } else {
      this.hintAlpha = Math.max(0, this.hintAlpha - 0.08);
    }
    this.hint.set(this.shownHint);
    const hs = fit(this.hint.width + 10, s);
    const hw = this.hint.width * hs;
    const hx = Math.round((W - hw) / 2);
    // On a touch screen the tip sits clear of the buttons.
    const hy = this.touch ? countersBottom + 34 * s : H - m - (TEXT_HEIGHT * 2 + 12) * hs;
    this.hint.image.setPosition(hx, hy).setScale(hs).setAlpha(this.hintAlpha).setVisible(this.hintAlpha > 0);
    if (this.hintAlpha > 0) {
      g.fillStyle(0x0b1020, 0.6 * this.hintAlpha);
      g.fillRoundedRect(hx - 5 * hs, hy - 3 * hs, hw + 10 * hs, (TEXT_HEIGHT + 6) * hs, 3 * hs);
    }

    // ---- Centre screen: one of the level card, an end screen, the win screen.
    const press = this.touch ? 'TAP JUMP' : 'PRESS SPACE';
    let title = '';
    let titleColour = '#f4f7ff';
    const text: Array<[string, string]> = [];
    let dim = 0;
    let fade = 1;
    let promptLine = -1;
    const cy = Math.round(H / 2);

    if (play.victory) {
      title = 'YOU WIN!';
      titleColour = '#ffe066';
      dim = 0.72;
      text.push(['THE WARDEN IS BEATEN AND THE KEEP IS YOURS', '#f4f7ff']);
      text.push([`SCORE ${w.score}   COINS x${w.coins}   TIME ${clock(play.totalTime())}`, '#8df5b5']);
      text.push([this.touch ? 'TAP TO RETURN TO THE TITLE' : 'PRESS SPACE TO RETURN TO THE TITLE', '#ffe066']);
      promptLine = play.introTimer > 60 ? 2 : -2;
    } else if (w.mode === 'complete') {
      const last = play.levelIndex + 1 >= play.levelCount || play.levelIndex < 0;
      title = 'LEVEL CLEAR!';
      titleColour = '#8df5b5';
      dim = 0.6;
      text.push([`SCORE ${w.score}   COINS x${w.coins}   TIME ${clock(w.tick)}`, '#f4f7ff']);
      text.push([`${play.banked} COINS BANKED FOR THE WARDROBE`, '#8df5b5']);
      text.push([last ? `${press} TO FINISH` : `${press} FOR THE NEXT LEVEL`, '#ffe066']);
      promptLine = w.modeTimer > END_SCREEN_LOCK && !w.advanced ? 2 : -2;
    } else if (w.mode === 'gameover') {
      title = 'GAME OVER';
      titleColour = '#ff8fa0';
      dim = 0.6;
      text.push(['OUT OF LIVES', '#f4f7ff']);
      text.push([`${press} TO TRY AGAIN`, '#ffe066']);
      promptLine = w.modeTimer > END_SCREEN_LOCK ? 1 : -2;
    } else if (play.introTimer < INTRO_FRAMES && !play.paused && !play.craftOn && !play.helpOn) {
      // The level's name, shown briefly as play begins. It does not stop the game.
      const t = play.introTimer;
      fade = Math.min(1, t / 20, (INTRO_FRAMES - t) / 30);
      title = play.levelIndex >= 0 ? `LEVEL ${play.levelIndex + 1}` : 'TEST';
      titleColour = '#ffe066';
      text.push([w.level.name.toUpperCase(), '#f4f7ff']);
    }

    const showCentre = title !== '';
    this.title.image.setVisible(showCentre);
    this.lines.forEach((l, i) => l.image.setVisible(showCentre && i < text.length));
    if (showCentre) {
      if (dim > 0) {
        g.fillStyle(0x0b1020, dim);
        g.fillRect(0, 0, W, H);
      }
      this.title.set(title, titleColour);
      const ts = fit(this.title.width, s * 2);
      text.forEach(([str, colour], i) => this.lines[i]!.set(str, colour));
      const ls = fit(Math.max(...text.map((_, i) => this.lines[i]!.width)), s);
      const top = cy - (TEXT_HEIGHT * ts + 8 * ls + text.length * LINE_H * ls) / 2 - (dim > 0 ? 0 : H * 0.14);
      centre(this.title, top, ts);
      this.title.image.setAlpha(fade);
      text.forEach((_, i) => {
        const line = this.lines[i]!;
        centre(line, top + TEXT_HEIGHT * ts + 8 * ls + i * (LINE_H + 2) * ls, ls);
        // The prompt appears once the button is live, then blinks.
        const blink = i === promptLine ? Math.floor((w.modeTimer + play.introTimer) / 30) % 2 === 0 : true;
        line.image.setAlpha(fade).setVisible(blink && !(promptLine === -2 && i === text.length - 1));
      });
    }

    // ---- Pause menu.
    const menuOn = play.paused && !play.helpOn;
    this.menu.forEach((t) => t.image.setVisible(menuOn));
    for (const r of this.menuRects) r.setTo(0, 0, 0, 0);
    if (play.paused) {
      g.fillStyle(0x0b1020, 0.66);
      g.fillRect(0, 0, W, H);
    }
    if (menuOn) {
      PAUSE_ITEMS.forEach((it, i) => {
        const on = i === play.menuIndex;
        this.menu[i]!.set(`${on ? '> ' : '  '}${pauseLabel(it)}`, on ? '#ffe066' : '#f4f7ff');
      });
      const widest = Math.max(...this.menu.map((t) => t.width), 60);
      const rowH = TEXT_HEIGHT + 6;
      let ps = s;
      while (ps > 1 && ((widest + 28) * ps > W - 2 * m || (PAUSE_ITEMS.length * rowH + 34) * ps > H - 2 * m)) ps--;
      const pw = (widest + 28) * ps;
      const ph = (PAUSE_ITEMS.length * rowH + 30) * ps;
      const px = Math.round((W - pw) / 2);
      const py = Math.round((H - ph) / 2);
      g.fillStyle(0x0b1020, 0.92);
      g.fillRoundedRect(px, py, pw, ph, 4 * ps);
      g.lineStyle(ps, 0x8df5b5, 1);
      g.strokeRoundedRect(px, py, pw, ph, 4 * ps);
      this.title.set('PAUSED', '#8df5b5');
      this.title.image.setVisible(true).setAlpha(1);
      centre(this.title, py + 7 * ps, ps);
      this.menu.forEach((t, i) => {
        const iy = py + (22 + i * rowH) * ps;
        t.image.setPosition(px + 12 * ps, iy).setScale(ps);
        this.menuRects[i]!.setTo(px, iy - 3 * ps, pw, rowH * ps);
        if (i === play.menuIndex) {
          g.fillStyle(0x8df5b5, 0.14);
          g.fillRect(px + 4 * ps, iy - 3 * ps, pw - 8 * ps, rowH * ps);
        }
      });
    }

    // ---- Crafting menu.
    const crafting = play.craftOn;
    this.craftTitle.image.setVisible(crafting);
    this.craftHave.image.setVisible(crafting);
    this.craftRows.forEach((t) => t.image.setVisible(crafting));
    for (const r of this.craftRects) r.setTo(0, 0, 0, 0);
    if (crafting) {
      g.fillStyle(0x0b1020, 0.66);
      g.fillRect(0, 0, W, H);
      RECIPES.forEach((r, i) => {
        const on = i === play.craftIndex;
        const can = canCraft(w, i);
        // Bright if it can be made now, dim if something is missing.
        this.craftRows[i]!.set(`${on ? '> ' : '  '}${r.name}  -  ${r.needs}`, can ? (on ? '#ffe066' : '#f4f7ff') : on ? '#b8a66a' : '#6f7896');
      });
      this.craftHave.set(`YOU HAVE: POWDER ${w.powder}  ARROWS ${w.quiver}  SOIL ${w.inv[0]}  CRATE ${w.inv[3]}`);
      const widest = Math.max(...this.craftRows.map((t) => t.width), this.craftHave.width, 80);
      const rowHt = TEXT_HEIGHT + 6;
      let ps = s;
      while (ps > 1 && ((widest + 28) * ps > W - 2 * m || (RECIPES.length * rowHt + 60) * ps > H - 2 * m)) ps--;
      const pw = (widest + 28) * ps;
      const ph = (RECIPES.length * rowHt + 52) * ps;
      const px = Math.round((W - pw) / 2);
      const py = Math.round((H - ph) / 2);
      g.fillStyle(0x0b1020, 0.94);
      g.fillRoundedRect(px, py, pw, ph, 4 * ps);
      g.lineStyle(ps, 0x8df5b5, 1);
      g.strokeRoundedRect(px, py, pw, ph, 4 * ps);
      centre(this.craftTitle, py + 7 * ps, ps);
      this.craftRows.forEach((t, i) => {
        const iy = py + (22 + i * rowHt) * ps;
        t.image.setPosition(px + 12 * ps, iy).setScale(ps);
        this.craftRects[i]!.setTo(px, iy - 3 * ps, pw, rowHt * ps);
        if (i === play.craftIndex) {
          g.fillStyle(0x8df5b5, 0.14);
          g.fillRect(px + 4 * ps, iy - 3 * ps, pw - 8 * ps, rowHt * ps);
        }
      });
      this.craftHave.image.setPosition(px + 12 * ps, py + (26 + RECIPES.length * rowHt) * ps).setScale(ps);
    }

    // ---- Controls panel.
    for (const t of this.help) t.image.setVisible(play.helpOn);
    if (play.helpOn) {
      if (!play.paused) {
        g.fillStyle(0x0b1020, 0.5);
        g.fillRect(0, 0, W, H);
      }
      const widest = Math.max(...this.help.map((t) => t.width));
      let ps = s;
      while (ps > 1 && ((widest + 16) * ps > W - 2 * m || (this.help.length * LINE_H + 13) * ps > H - 2 * m)) ps--;
      const pw = (widest + 16) * ps;
      const ph = (this.help.length * LINE_H + 13) * ps;
      const px = Math.round((W - pw) / 2);
      const py = Math.round((H - ph) / 2);
      g.fillStyle(0x0b1020, 0.94);
      g.fillRoundedRect(px, py, pw, ph, 4 * ps);
      g.lineStyle(ps, 0x8df5b5, 1);
      g.strokeRoundedRect(px, py, pw, ph, 4 * ps);
      this.help.forEach((t, i) => t.image.setPosition(px + 8 * ps, py + (8 + i * LINE_H) * ps).setScale(ps));
    }
  }
}
