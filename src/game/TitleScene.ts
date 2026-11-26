import * as Phaser from 'phaser';
import { LEVEL_NAMES } from '../levels/index.ts';
import { TILE } from '../sim/constants.ts';
import { CLOUDS_H, CLOUDS_W, HILLS_H, HILLS_W, TileFrame, makeTextures, type HeroFrame } from './art.ts';
import { audio } from './audio.ts';
import { InputReader } from './input.ts';
import { PixelText, TEXT_HEIGHT } from './pixelfont.ts';
import { isTouchDevice } from './touch.ts';
import { loadWardrobe } from './wardrobe.ts';

export const GAME_TITLE = 'BLOCKBOUND';

const STEP_MS = 1000 / 60;

/** A level named in the address skips the title once, when the page loads. */
let skippedToLevel = false;

/** The opening screen: the name of the game, a little scene, and how to start. */
export class TitleScene extends Phaser.Scene {
  private keys!: InputReader;
  private sky!: Phaser.GameObjects.Image;
  private clouds!: Phaser.GameObjects.TileSprite;
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private ground: Phaser.GameObjects.Image[] = [];
  private hero!: Phaser.GameObjects.Sprite;
  private cast: Phaser.GameObjects.Sprite[] = [];
  private shade!: Phaser.GameObjects.Graphics;
  private name!: PixelText;
  private tagline!: PixelText;
  private prompt!: PixelText;
  private keysLine!: PixelText;
  private soundLine!: PixelText;
  private levelLine!: PixelText;
  private guideLine!: PixelText;
  private shopLine!: PixelText;
  /** Which level to start on. */
  private choice = 0;
  private texts: PixelText[] = [];
  private frames = 0;
  private starting = false;
  private zoom = 1;
  /** Milliseconds not yet turned into steps. */
  private clock = 0;

  constructor() {
    super('title');
  }

  create(data?: { choice?: number }): void {
    // A level named in the address goes straight to play, for testing.
    if (!skippedToLevel && new URLSearchParams(location.search).has('level')) {
      skippedToLevel = true;
      this.scene.start('play', {});
      return;
    }
    makeTextures(this);
    this.frames = 0;
    this.starting = false;
    this.clock = 0;
    // Coming back from the guide keeps the level that was picked.
    const kept = data?.choice;
    this.choice = typeof kept === 'number' && Number.isInteger(kept) && kept >= 0 && kept < LEVEL_NAMES.length ? kept : 0;
    this.ground = [];
    this.cast = [];

    this.sky = this.add.image(0, 0, 'sky').setOrigin(0, 0);
    this.clouds = this.add.tileSprite(0, 0, CLOUDS_W, CLOUDS_H, 'clouds').setOrigin(0, 0);
    this.far = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-far').setOrigin(0, 0);
    this.near = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-near').setOrigin(0, 0);
    this.hero = this.add.sprite(0, 0, 'hero', 'run1').setOrigin(0, 1);
    this.cast = [
      this.add.sprite(0, 0, 'mob-chaser', 'walk1').setOrigin(0, 1),
      this.add.sprite(0, 0, 'mob-exploder', 'walk1').setOrigin(0, 1),
      this.add.sprite(0, 0, 'mob-archer', 'idle').setOrigin(0, 1),
    ];
    this.shade = this.add.graphics();

    const touch = isTouchDevice();
    this.name = new PixelText(this, GAME_TITLE, '#ffe066');
    this.tagline = new PixelText(this, 'RUN. JUMP. DIG. BUILD.', '#f4f7ff');
    this.prompt = new PixelText(this, touch ? 'TAP TO START' : 'PRESS SPACE TO START', '#8df5b5');
    this.keysLine = new PixelText(this, touch ? 'USE THE ON-SCREEN BUTTONS' : 'ARROWS MOVE   SPACE JUMP   E MINE   Q BUILD', '#c9d4f0');
    this.soundLine = new PixelText(this, '', '#c9d4f0');
    this.levelLine = new PixelText(this, '', '#ffe066');
    this.guideLine = new PixelText(this, touch ? 'TAP HERE: GUIDE' : 'G: GUIDE TO MOBS AND POWERS', '#8df5b5');
    const bank = loadWardrobe().bank;
    this.shopLine = new PixelText(this, touch ? `TAP HERE: WARDROBE (${bank} COINS)` : `O: WARDROBE - ${bank} COINS TO SPEND`, '#ffe066');
    this.texts = [this.name, this.tagline, this.prompt, this.keysLine, this.soundLine, this.levelLine, this.guideLine, this.shopLine];

    this.keys = new InputReader(this.game.canvas);
    this.keys.flush();
    audio.music('greenway');
    audio.ambience(null);

    const onDown = (ptr: Phaser.Input.Pointer): void => {
      // A tap on the guide line opens the guide, one on the level line
      // changes the level; anywhere else starts the game.
      const g = this.guideLine.image.getBounds();
      const b = this.levelLine.image.getBounds();
      const o = this.shopLine.image.getBounds();
      // The two lines sit one above the other: each takes the taps nearest it.
      if (ptr.y >= g.top - 8 && ptr.y < (g.bottom + o.top) / 2 && ptr.x >= g.left - 8 && ptr.x <= g.right + 8) this.openGuide();
      else if (ptr.y >= (g.bottom + o.top) / 2 && ptr.y <= o.bottom + 8 && ptr.x >= o.left - 8 && ptr.x <= o.right + 8) this.openPage('wardrobe');
      else if (ptr.y >= b.top - 8 && ptr.y <= b.bottom + 8 && ptr.x >= b.left - 8 && ptr.x <= b.right + 8) this.setLevel((this.choice + 1) % LEVEL_NAMES.length);
      else this.begin();
    };
    this.input.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, onDown);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.keys.destroy();
      for (const t of this.texts) t.destroy();
      this.texts = [];
    });

    this.layout();
    this.cameras.main.fadeIn(350, 0, 0, 0);
  }

  private begin(): void {
    if (this.starting || this.frames < 20) return;
    this.starting = true;
    audio.unlock();
    audio.sfx('select');
    const cam = this.cameras.main;
    const level = this.choice;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start('play', { level }));
    cam.fadeOut(300, 0, 0, 0);
  }

  /** The page that lists every mob, power-up and tool. */
  private openGuide(): void {
    this.openPage('guide');
  }

  /** Leave for the guide or the wardrobe; the level picked here comes back with the player. */
  private openPage(page: 'guide' | 'wardrobe'): void {
    if (this.starting || this.frames < 12) return;
    this.starting = true;
    audio.unlock();
    audio.sfx('select');
    const cam = this.cameras.main;
    const choice = this.choice;
    cam.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(page, { choice }));
    cam.fadeOut(200, 0, 0, 0);
  }

  private layout(): void {
    if (this.texts.length === 0) return;
    const W = Math.max(1, this.scale.width);
    const H = Math.max(1, this.scale.height);
    let z = Math.max(1, Math.min(Math.ceil(Math.max(W / 480, H / 270)), Math.floor(W / 256)));
    // A short, wide window: step the zoom down until the screen has room for everything.
    while (z > 1 && H / z < 170) z--;
    this.zoom = z;
    this.cameras.main.setBackgroundColor('#3f8fe8');

    this.sky.setDisplaySize(W, H);
    this.clouds.setScale(z).setSize(W / z, CLOUDS_H).setPosition(0, 10 * z);
    const groundY = H - 2 * TILE * z;
    this.far.setScale(z).setSize(W / z, HILLS_H).setPosition(0, groundY - (HILLS_H - 2) * z);
    this.near.setScale(z).setSize(W / z, HILLS_H).setPosition(0, groundY - (HILLS_H - 6) * z);

    // Two rows of ground across the bottom.
    for (const g of this.ground) g.destroy();
    this.ground = [];
    const cols = Math.ceil(W / (TILE * z)) + 1;
    for (let row = 0; row < 2; row++) {
      for (let c = 0; c < cols; c++) {
        const frame = `t${row === 0 ? TileFrame.GRASS : TileFrame.DIRT}`;
        this.ground.push(this.add.image(c * TILE * z, groundY + row * TILE * z, 'tiles', frame).setOrigin(0, 0).setScale(z).setDepth(1));
      }
    }
    this.hero.setScale(z).setDepth(2).setPosition(Math.round(W * 0.3), groundY);
    this.cast.forEach((sprite, i) => sprite.setScale(z).setDepth(2).setFlipX(true).setPosition(Math.round(W * 0.56) + i * 26 * z, groundY));

    // The words, in a soft panel so they read against any background.
    const fit = (t: PixelText, max: number): number => {
      let k = max;
      while (k > 1 && t.width * k > W - 24 * z) k--;
      return k;
    };
    const centre = (t: PixelText, y: number, k: number): void => {
      t.image.setPosition(Math.round((W - t.width * k) / 2), Math.round(y)).setScale(k).setDepth(5);
    };
    // The guide and wardrobe lines sit in the top right corner, further apart
    // on a touch screen, where a finger has to tell them apart.
    const lineGap = isTouchDevice() ? 9 : 2;
    const cornerBottom = 6 + TEXT_HEIGHT * 2 + lineGap;
    const ts = fit(this.tagline, z);
    const top = Math.max((cornerBottom + 5) * z, H * 0.16);
    // The name is as big as fits between those lines and the hero on the ground.
    let ns = fit(this.name, z * 4);
    const below = (TEXT_HEIGHT + 12) * ts + (TEXT_HEIGHT + 6) * z + TEXT_HEIGHT * z;
    while (ns > z && top + (TEXT_HEIGHT + 3) * ns + below > groundY - 20 * z) ns -= z;
    centre(this.name, top, ns);
    centre(this.tagline, top + (TEXT_HEIGHT + 3) * ns, ts);
    const promptY = top + (TEXT_HEIGHT + 3) * ns + (TEXT_HEIGHT + 12) * ts;
    centre(this.prompt, promptY, fit(this.prompt, z));
    this.setLevelLine();
    centre(this.levelLine, promptY + (TEXT_HEIGHT + 6) * z, fit(this.levelLine, z));
    centre(this.keysLine, H - (TEXT_HEIGHT + 4) * z, fit(this.keysLine, z));
    this.soundLine.image.setPosition(6 * z, 6 * z).setScale(z).setDepth(5);
    // The way into the guide sits in the top right corner, clear of everything else.
    this.guideLine.image.setPosition(W - (this.guideLine.width + 6) * z, 6 * z).setScale(z).setDepth(5);
    this.shopLine.image.setPosition(W - (this.shopLine.width + 6) * z, (6 + TEXT_HEIGHT + lineGap) * z).setScale(z).setDepth(5);

    this.shade.clear().setDepth(4);
    this.shade.fillStyle(0x0b1020, 0.55);
    this.shade.fillRect(0, H - (TEXT_HEIGHT + 8) * z, W, (TEXT_HEIGHT + 8) * z);
  }

  private setLevelLine(): void {
    const how = isTouchDevice() ? '' : '   (KEYS 1 2 3)';
    this.levelLine.set(`START AT: LEVEL ${this.choice + 1} - ${LEVEL_NAMES[this.choice]}${how}`);
  }

  /** Pick the level to start on, so a visitor short of time can see any of them. */
  private setLevel(index: number): void {
    if (index < 0 || index >= LEVEL_NAMES.length || index === this.choice) return;
    this.choice = index;
    audio.sfx('move');
    this.layout();
  }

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
    // The starting level is chosen with the number keys only. The arrow
    // keys do nothing here, so nobody picks a later level by accident while
    // reaching for the controls.
    if (!this.starting && this.keys.pendingSelect !== null) this.setLevel(this.keys.pendingSelect);
    if (this.keys.take('guide')) this.openGuide();
    if (this.keys.take('wardrobe')) this.openPage('wardrobe');
    if (this.keys.take('confirm')) this.begin();
    this.keys.flush();

    const z = this.zoom;
    this.soundLine.set(isTouchDevice() ? '' : `M: SOUND ${audio.sfxOn || audio.musicOn ? 'ON' : 'OFF'}`);
    this.prompt.image.setVisible(Math.floor(this.frames / 32) % 2 === 0);
    // The hero runs on the spot while the world scrolls gently past.
    const cycle: HeroFrame[] = ['run1', 'run2', 'run3', 'run2'];
    this.hero.setFrame(cycle[Math.floor(this.frames / 7) % cycle.length]!);
    this.clouds.tilePositionX = this.frames * 0.06;
    this.far.tilePositionX = this.frames * 0.12;
    this.near.tilePositionX = this.frames * 0.3;
    const step = Math.floor(this.frames / 14) % 2 === 0;
    this.cast[0]?.setFrame(step ? 'walk1' : 'walk2');
    this.cast[1]?.setFrame(step ? 'walk2' : 'walk1');
    // The name bobs a pixel, so the screen never looks frozen.
    this.name.image.y += Math.sin(this.frames * 0.05) * 0.12 * z * steps;
  }
}
