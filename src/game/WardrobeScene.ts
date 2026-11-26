import * as Phaser from 'phaser';
import { TILE } from '../sim/constants.ts';
import { HILLS_H, HILLS_W, TileFrame, makeHeroTextures, makeTextures, type HeroFrame } from './art.ts';
import { audio } from './audio.ts';
import { InputReader } from './input.ts';
import { PixelText, TEXT_HEIGHT } from './pixelfont.ts';
import { isTouchDevice } from './touch.ts';
import {
  SHOP_W,
  SLOTS,
  SLOT_NAME,
  buy,
  deposit,
  itemsIn,
  loadWardrobe,
  owns,
  planShop,
  saveWardrobe,
  styleOf,
  wear,
  type Item,
  type Slot,
  type Wardrobe,
} from './wardrobe.ts';

// The wardrobe: spend banked coins on outfits, hats, armour and looks, and
// choose what the hero wears. Reached from the title screen. The words and
// the rules of buying are in wardrobe.ts; this file is the page.

const STEP_MS = 1000 / 60;
/** The hero being dressed is drawn from its own pictures, so trying a thing on does not change the game's hero. */
const TRY_KEY = 'hero-try';

/** Layout, in game pixels from the top left of the page. */
const PANEL = { x: 0, y: 16, w: 80, h: 80 };
const ROW_X = 94;
const ROW_Y = 18;
const ROW_PITCH = 20;
const NOTE_Y = 104;
const TIP_Y = 118;
/** Width of one letter of the pixel font, with its gap. */
const CHAR_W = 6;

const RUN: HeroFrame[] = ['run1', 'run2', 'run3', 'run2'];
const TIP = 'CLEAR A LEVEL TO BANK ITS COINS';

export class WardrobeScene extends Phaser.Scene {
  private keys!: InputReader;
  private sky!: Phaser.GameObjects.Image;
  private far!: Phaser.GameObjects.TileSprite;
  private near!: Phaser.GameObjects.TileSprite;
  private shade!: Phaser.GameObjects.Graphics;
  private ground: Phaser.GameObjects.Image[] = [];
  private hero: Phaser.GameObjects.Sprite | null = null;
  private coin!: Phaser.GameObjects.Image;

  private back!: PixelText;
  private heading!: PixelText;
  private bank!: PixelText;
  private marker!: PixelText;
  private names: PixelText[] = [];
  private states: PixelText[] = [];
  private note!: PixelText;
  private tips: PixelText[] = [];
  private texts: PixelText[] = [];

  private wardrobe: Wardrobe = loadWardrobe();
  /** The row chosen, and the item showing in each row. */
  private row = 0;
  private showing: Record<Slot, number> = { outfit: 0, hat: 0, armour: 0, look: 0 };
  /** What the pictures of the hero being dressed were last drawn as. */
  private drawnAs = '';
  private message = '';
  private messageLife = 0;
  private frames = 0;
  private clock = 0;
  private zoom = 1;
  private originX = 0;
  private originY = 0;
  private leaving = false;
  /** The level picked on the title, handed back when leaving. */
  private choice = 0;

  constructor() {
    super('wardrobe');
  }

  create(data?: { choice?: number }): void {
    makeTextures(this);
    this.choice = data?.choice ?? 0;
    this.wardrobe = loadWardrobe();
    this.row = 0;
    this.frames = 0;
    this.clock = 0;
    this.leaving = false;
    this.message = '';
    this.messageLife = 0;
    this.drawnAs = '';
    this.hero = null;
    this.ground = [];
    this.names = [];
    this.states = [];
    this.tips = [];
    // Each row opens on what is being worn.
    for (const slot of SLOTS) {
      this.showing[slot] = Math.max(0, itemsIn(slot).findIndex((i) => i.id === this.wardrobe.worn[slot]));
    }

    this.sky = this.add.image(0, 0, 'sky').setOrigin(0, 0);
    this.far = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-far').setOrigin(0, 0);
    this.near = this.add.tileSprite(0, 0, HILLS_W, HILLS_H, 'hills-near').setOrigin(0, 0);
    this.shade = this.add.graphics().setDepth(3);
    for (let c = 0; c < PANEL.w / TILE; c++) {
      this.ground.push(this.add.image(0, 0, 'tiles', `t${c % 3 === 1 ? TileFrame.GRASS_B : TileFrame.GRASS}`).setOrigin(0, 0).setDepth(4));
    }
    this.coin = this.add.image(0, 0, 'icons', 'coin').setOrigin(0, 0).setDepth(6);

    const touch = isTouchDevice();
    this.back = new PixelText(this, touch ? '< BACK' : '', '#8df5b5');
    this.heading = new PixelText(this, 'WARDROBE', '#ffe066');
    this.bank = new PixelText(this, '', '#ffe066');
    this.marker = new PixelText(this, '>', '#ffe066');
    for (let i = 0; i < SLOTS.length; i++) {
      this.names.push(new PixelText(this, ''));
      this.states.push(new PixelText(this, ''));
    }
    this.note = new PixelText(this, '', '#cfe0ff');
    this.tips = touch
      ? [new PixelText(this, 'TAP A ROW TO CHANGE IT', '#c9d4f0'), new PixelText(this, 'TAP HERE TO BUY OR WEAR', '#8df5b5')]
      : [new PixelText(this, 'UP DOWN: ROW   LEFT RIGHT: CHANGE', '#c9d4f0'), new PixelText(this, 'SPACE: BUY OR WEAR   ESC: BACK', '#c9d4f0')];
    this.texts = [this.back, this.heading, this.bank, this.marker, ...this.names, ...this.states, this.note, ...this.tips];

    this.keys = new InputReader(this.game.canvas);
    this.keys.flush();
    audio.music('greenway');
    audio.ambience(null);

    const onDown = (ptr: Phaser.Input.Pointer): void => this.tap(ptr.x, ptr.y);
    this.input.on(Phaser.Input.Events.POINTER_DOWN, onDown);
    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off(Phaser.Input.Events.POINTER_DOWN, onDown);
      this.scale.off(Phaser.Scale.Events.RESIZE, this.layout, this);
      this.keys.destroy();
      for (const t of this.texts) t.destroy();
      this.texts = [];
      this.hero = null;
      // The check hook must not outlive the page it drives.
      delete (window as unknown as { __wardrobe?: unknown }).__wardrobe;
    });

    // A hook for checks: read the wardrobe, add coins, pick an item.
    if (import.meta.env.DEV || new URLSearchParams(location.search).has('test')) {
      (window as unknown as { __wardrobe?: unknown }).__wardrobe = {
        state: (): Wardrobe => this.wardrobe,
        deposit: (coins: number): number => {
          const added = deposit(this.wardrobe, coins);
          saveWardrobe(this.wardrobe);
          this.layout();
          return added;
        },
        show: (slot: Slot, id: string): void => {
          const at = itemsIn(slot).findIndex((i) => i.id === id);
          if (at < 0) return;
          this.row = SLOTS.indexOf(slot);
          this.showing[slot] = at;
          this.layout();
        },
        act: (): void => this.act(),
      };
    }

    this.layout();
    this.cameras.main.fadeIn(250, 0, 0, 0);
  }

  // ------------------------------------------------------------ choosing

  private item(slot: Slot): Item {
    return itemsIn(slot)[this.showing[slot]]!;
  }

  private say(text: string): void {
    this.message = text;
    this.messageLife = 150;
  }

  private moveRow(by: number): void {
    this.row = (this.row + by + SLOTS.length) % SLOTS.length;
    audio.sfx('move');
    this.layout();
  }

  private change(by: number): void {
    const slot = SLOTS[this.row]!;
    const n = itemsIn(slot).length;
    this.showing[slot] = (this.showing[slot] + by + n) % n;
    audio.sfx('move');
    this.layout();
  }

  /** Buy the item showing in the chosen row if it is not owned, then put it on. */
  private act(): void {
    const item = this.item(SLOTS[this.row]!);
    // Read the saved wardrobe again first: a level cleared in another tab may have added coins.
    this.wardrobe = loadWardrobe();
    const w = this.wardrobe;
    let changed = true;
    if (w.worn[item.slot] === item.id) {
      this.say('YOU ARE WEARING IT');
      audio.sfx('move');
      changed = false;
    } else if (owns(w, item.id)) {
      wear(w, item.id);
      this.say(`NOW WEARING: ${item.name}`);
      audio.sfx('select');
    } else if (buy(w, item.id)) {
      wear(w, item.id);
      this.say(`BOUGHT: ${item.name}`);
      audio.sfx('coin');
      audio.sfx('craft');
    } else {
      this.say(`NOT ENOUGH COINS. ${item.price - w.bank} MORE NEEDED`);
      audio.sfx('bump');
      changed = false;
    }
    if (changed) {
      saveWardrobe(w);
      // The game's own hero changes at once. Nothing on this page shows those pictures.
      makeHeroTextures(this, styleOf(w.worn));
    }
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
    if (this.leaving) return;
    const z = this.zoom;
    const gx = (x - this.originX) / z;
    const gy = (y - this.originY) / z;
    if (gy < PANEL.y - 2 && gx < 70) {
      this.leave();
      return;
    }
    // A row: the first tap chooses it and shows its arrows; after that a tap
    // left of the middle of the name steps back, right of it steps on.
    const row = Math.floor((gy - ROW_Y + 2) / ROW_PITCH);
    if (gx >= ROW_X - 10 && gx <= SHOP_W + 10 && row >= 0 && row < SLOTS.length && gy < ROW_Y + SLOTS.length * ROW_PITCH) {
      if (row !== this.row) {
        this.row = row;
        audio.sfx('move');
        this.layout();
        return;
      }
      const slot = SLOTS[row]!;
      const start = ROW_X + (SLOT_NAME[slot].length + 2) * CHAR_W;
      const middle = start + ((this.item(slot).name.length + 4) * CHAR_W) / 2;
      this.change(gx < middle ? -1 : 1);
      return;
    }
    // Buying is by the one line that says so, on a touch screen. A stray
    // click anywhere else must never spend coins.
    const buyLine = this.tips[1];
    if (isTouchDevice() && buyLine) {
      const b = buyLine.image.getBounds();
      if (x >= b.left - 10 * z && x <= b.right + 10 * z && y >= b.top - 6 * z && y <= b.bottom + 8 * z) this.act();
    }
  }

  // ------------------------------------------------------------ layout

  private layout(): void {
    if (this.texts.length === 0) return;
    const W = Math.max(1, this.scale.width);
    const H = Math.max(1, this.scale.height);
    const plan = planShop(W, H);
    const z = plan.zoom;
    this.zoom = z;
    this.originX = plan.x * z;
    this.originY = plan.y * z;
    this.cameras.main.setBackgroundColor('#3f8fe8');
    this.sky.setDisplaySize(W, H);
    this.far.setScale(z).setSize(plan.viewW, HILLS_H).setPosition(0, H - (HILLS_H - 2) * z);
    this.near.setScale(z).setSize(plan.viewW, HILLS_H).setPosition(0, H - (HILLS_H - 22) * z);

    const sx = (x: number): number => Math.round((plan.x + x) * z);
    const sy = (y: number): number => Math.round((plan.y + y) * z);
    const at = (t: PixelText, x: number, y: number): void => {
      t.image.setPosition(sx(x), sy(y)).setScale(z).setDepth(6);
    };
    const w = this.wardrobe;

    // Header: the name of the page, and the coins in the bank.
    at(this.back, 0, 2);
    at(this.heading, isTouchDevice() ? this.back.width + 10 : 0, 2);
    this.bank.set(`x${w.bank}`);
    at(this.bank, SHOP_W - this.bank.width, 2);
    this.coin.setPosition(sx(SHOP_W - this.bank.width - 12), sy(1)).setScale(z);

    // The four rows.
    SLOTS.forEach((slot, i) => {
      const item = this.item(slot);
      const chosen = i === this.row;
      const y = ROW_Y + i * ROW_PITCH;
      this.names[i]!.set(chosen ? `${SLOT_NAME[slot]}  < ${item.name} >` : `${SLOT_NAME[slot]}  ${item.name}`, chosen ? '#ffe066' : '#f4f7ff');
      at(this.names[i]!, ROW_X, y);
      const worn = w.worn[slot] === item.id;
      const short = item.price - w.bank;
      const [text, colour] = worn
        ? ['WORN', '#8df5b5']
        : owns(w, item.id)
          ? ['OWNED', '#7fd6ff']
          : short > 0
            ? [`${item.price} COINS  (${short} MORE)`, '#ff8fa0']
            : [`${item.price} COINS`, '#ffe066'];
      this.states[i]!.set(text, colour);
      at(this.states[i]!, ROW_X, y + TEXT_HEIGHT);
    });
    at(this.marker, ROW_X - 8, ROW_Y + this.row * ROW_PITCH);

    // The note under the rows, and the reminders of the keys.
    this.note.set(this.messageLife > 0 ? this.message : TIP, this.messageLife > 0 ? '#ffe066' : '#cfe0ff');
    at(this.note, Math.round((SHOP_W - this.note.width) / 2), NOTE_Y);
    this.tips.forEach((tip, i) => at(tip, Math.round((SHOP_W - tip.width) / 2), TIP_Y + i * (TEXT_HEIGHT + 1)));

    // The hero trying on whatever is showing in every row.
    const trying = { outfit: this.item('outfit').id, hat: this.item('hat').id, armour: this.item('armour').id, look: this.item('look').id };
    const key = JSON.stringify(trying);
    if (key !== this.drawnAs) {
      this.hero?.destroy();
      makeHeroTextures(this, styleOf(trying), TRY_KEY);
      this.hero = this.add.sprite(0, 0, TRY_KEY, 'idle').setOrigin(0.5, 1).setDepth(5);
      this.drawnAs = key;
    }
    this.hero?.setPosition(sx(PANEL.x + PANEL.w / 2), sy(PANEL.y + PANEL.h - TILE)).setScale(z * 3);
    this.ground.forEach((g, c) => g.setPosition(sx(PANEL.x + c * TILE), sy(PANEL.y + PANEL.h - TILE)).setScale(z));

    // A dark wash so the words read, and the little stage the hero stands on.
    this.shade.clear();
    this.shade.fillStyle(0x0b1020, 0.74);
    this.shade.fillRect(0, 0, W, H);
    this.shade.fillStyle(0x6fa8dc, 0.9);
    this.shade.fillRect(sx(PANEL.x), sy(PANEL.y), PANEL.w * z, PANEL.h * z);
    this.shade.lineStyle(z, 0x0b1020, 1);
    this.shade.strokeRect(sx(PANEL.x) - z / 2, sy(PANEL.y) - z / 2, PANEL.w * z + z, PANEL.h * z + z);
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
      if (this.keys.take('up')) this.moveRow(-1);
      if (this.keys.take('down')) this.moveRow(1);
      if (this.keys.take('left')) this.change(-1);
      if (this.keys.take('right')) this.change(1);
      if (this.keys.take('confirm')) this.act();
      if (this.keys.take('pause') || this.keys.take('wardrobe')) this.leave();
    }
    this.keys.flush();

    if (this.messageLife > 0) {
      this.messageLife -= steps;
      if (this.messageLife <= 0) this.layout();
    }
    this.hero?.setFrame(RUN[Math.floor(this.frames / 7) % RUN.length]!);
    this.far.tilePositionX = this.frames * 0.05;
    this.near.tilePositionX = this.frames * 0.12;
  }
}
