import type { Cell, WorldInput } from '../sim/world.ts';
import { audio } from './audio.ts';

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
const UP = ['ArrowUp', 'KeyW'];
const DOWN = ['ArrowDown', 'KeyS'];
const JUMP = ['Space', 'KeyZ', 'KeyK'];
const RUN = ['ShiftLeft', 'ShiftRight', 'KeyX', 'KeyJ'];
const MINE = ['KeyE'];
const SLOT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
const PLACE = ['KeyQ', 'KeyV'];
const FIRE = ['KeyF', 'KeyL'];
const BOMB = ['KeyB'];

/** One-off presses, read with `take`. */
export type Press = 'retry' | 'debug' | 'help' | 'pause' | 'up' | 'down' | 'left' | 'right' | 'confirm' | 'mute' | 'any' | 'blur' | 'craft' | 'cycle' | 'guide' | 'wardrobe';

const PRESS_KEYS: Record<string, Press[]> = {
  KeyR: ['retry'],
  F3: ['debug'],
  Backquote: ['debug'],
  KeyH: ['help'],
  Escape: ['pause'],
  KeyP: ['pause'],
  KeyM: ['mute'],
  KeyC: ['craft'],
  KeyT: ['cycle'],
  KeyG: ['guide'],
  KeyO: ['wardrobe'],
  ArrowUp: ['up'],
  KeyW: ['up'],
  ArrowDown: ['down'],
  KeyS: ['down'],
  ArrowLeft: ['left'],
  KeyA: ['left'],
  ArrowRight: ['right'],
  KeyD: ['right'],
  Enter: ['confirm'],
  Space: ['confirm'],
};

const GAME_KEYS = new Set([...LEFT, ...RIGHT, ...UP, ...DOWN, ...JUMP, ...RUN, ...MINE, ...PLACE, ...FIRE, ...BOMB, ...SLOT_KEYS, ...Object.keys(PRESS_KEYS)]);

const STICK_DEADZONE = 0.35;
/** The mouse stops steering the build cursor this long after it last moved. */
const MOUSE_IDLE_MS = 4000;

/**
 * Merges keyboard, mouse, touch buttons and gamepad into one set of
 * actions. Button presses are latched on the event itself, so a tap shorter
 * than one frame still counts. Everything is released when the window
 * loses focus, so a key can never stay stuck down.
 */
export class InputReader {
  private readonly held = new Set<string>();
  private readonly presses = new Set<Press>();
  private jumpLatch = false;
  /** A hotbar slot chosen since the last step, passed to the game once. */
  pendingSelect: number | null = null;
  private padWas: boolean[] = [];
  private padStickY = 0;

  private mouseX = 0;
  private mouseY = 0;
  private mouseMovedAt = -Infinity;
  private mouseMine = false;
  private mousePlace = false;

  /** False while a menu is up: the mouse then does not mine or build. */
  gameplayPointer = true;

  /** Turns a position in the page into a tile; set by the scene. */
  toCell: ((clientX: number, clientY: number) => Cell | null) | null = null;

  private readonly target: HTMLElement;

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    audio.unlock();
    if (e.metaKey || e.ctrlKey || e.altKey) {
      // Leave browser shortcuts alone. macOS swallows key-up events while
      // Command is held, so let go of everything to avoid a stuck key.
      this.releaseAll();
      return;
    }
    if (!e.repeat) this.presses.add('any');
    if (!GAME_KEYS.has(e.code)) return;
    e.preventDefault();
    if (e.repeat) {
      // A key still held from the last screen: it counts as held here too,
      // but not as a fresh press.
      this.held.add(e.code);
      return;
    }
    this.press(e.code, true);
    // Using the build keys hands aiming back to the keyboard.
    if (MINE.includes(e.code) || PLACE.includes(e.code)) this.mouseMovedAt = -Infinity;
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    this.press(e.code, false);
  };

  private readonly releaseAll = (): void => {
    this.held.clear();
    this.jumpLatch = false;
    this.mouseMine = false;
    this.mousePlace = false;
  };

  private readonly onBlur = (): void => {
    this.releaseAll();
    this.presses.add('blur');
  };

  private readonly onVisibility = (): void => {
    if (document.hidden) this.onBlur();
    audio.setHidden(document.hidden);
  };

  // A finger on the screen is not a mouse: touch plays through the
  // on-screen buttons, so only real pointers aim, mine and build.
  private readonly onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') return;
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    this.mouseMovedAt = performance.now();
  };

  private readonly onPointerDown = (e: PointerEvent): void => {
    audio.unlock();
    this.presses.add('any');
    if (e.pointerType === 'touch') return;
    this.onPointerMove(e);
    // A click on a menu is for the menu. The button is ignored until released.
    if (!this.gameplayPointer) return;
    if (e.button === 0) this.mouseMine = true;
    if (e.button === 2) this.mousePlace = true;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    if (e.button === 0) this.mouseMine = false;
    if (e.button === 2) this.mousePlace = false;
  };

  private readonly onContextMenu = (e: Event): void => e.preventDefault();

  constructor(target: HTMLElement) {
    this.target = target;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibility);
    target.addEventListener('pointermove', this.onPointerMove);
    target.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    target.addEventListener('contextmenu', this.onContextMenu);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.target.removeEventListener('pointermove', this.onPointerMove);
    this.target.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.target.removeEventListener('contextmenu', this.onContextMenu);
    this.held.clear();
    this.presses.clear();
  }

  /** Press or release a key by its code. The touch buttons call this too. */
  press(code: string, down: boolean): void {
    if (!down) {
      this.held.delete(code);
      return;
    }
    if (this.held.has(code)) return;
    this.held.add(code);
    if (JUMP.includes(code)) this.jumpLatch = true;
    const slot = SLOT_KEYS.indexOf(code);
    if (slot >= 0) this.pendingSelect = slot;
    for (const p of PRESS_KEYS[code] ?? []) this.presses.add(p);
  }

  /** True once for each press of the given kind. */
  take(press: Press): boolean {
    return this.presses.delete(press);
  }

  /** Forget presses made so far, so a held key from the last screen does nothing here. */
  flush(): void {
    this.presses.clear();
    this.jumpLatch = false;
    this.pendingSelect = null;
  }

  private any(codes: string[]): boolean {
    for (const c of codes) if (this.held.has(c)) return true;
    return false;
  }

  private pad(): Gamepad | null {
    if (typeof navigator.getGamepads !== 'function') return null;
    for (const p of navigator.getGamepads()) {
      if (p && p.connected && p.mapping === 'standard') return p;
    }
    return null;
  }

  /**
   * Turn gamepad buttons into one-off presses. Call once a frame, whether or
   * not the game is stepping, so menus work on a pad.
   */
  pollPad(): void {
    const pad = this.pad();
    if (!pad) {
      this.padWas = [];
      return;
    }
    const edge = (i: number): boolean => {
      const now = pad.buttons[i]?.pressed ?? false;
      const was = this.padWas[i] ?? false;
      this.padWas[i] = now;
      return now && !was;
    };
    if (edge(0)) {
      this.jumpLatch = true;
      this.presses.add('confirm');
      this.presses.add('any');
      audio.unlock();
    }
    if (edge(9)) this.presses.add('pause');
    if (edge(8)) this.presses.add('retry');
    if (edge(3)) this.presses.add('guide'); // top face button: the guide, on the title screen
    if (edge(2)) this.presses.add('wardrobe'); // left face button: the wardrobe, on the title screen
    if (edge(12)) this.presses.add('up');
    if (edge(13)) this.presses.add('down');
    if (edge(14)) this.presses.add('left');
    if (edge(15)) this.presses.add('right');
    if (edge(10)) this.presses.add('cycle'); // left stick click
    if (edge(11)) this.presses.add('craft'); // right stick click
    const y = pad.axes[1] ?? 0;
    const stick = y < -0.6 ? -1 : y > 0.6 ? 1 : 0;
    if (stick !== this.padStickY) {
      if (stick === -1) this.presses.add('up');
      if (stick === 1) this.presses.add('down');
      this.padStickY = stick;
    }
  }

  /** Read the actions for one simulation step. Consumes the jump press. */
  sample(): WorldInput {
    const pad = this.pad();
    const b = (i: number): boolean => pad?.buttons[i]?.pressed ?? false;
    const ax = pad?.axes[0] ?? 0;
    const ay = pad?.axes[1] ?? 0;

    const mouseActive = this.mouseMine || this.mousePlace || performance.now() - this.mouseMovedAt < MOUSE_IDLE_MS;
    const aim = mouseActive && this.toCell ? this.toCell(this.mouseX, this.mouseY) : null;

    const input: WorldInput = {
      left: this.any(LEFT) || b(14) || ax < -STICK_DEADZONE,
      right: this.any(RIGHT) || b(15) || ax > STICK_DEADZONE,
      up: this.any(UP) || b(12) || ay < -STICK_DEADZONE,
      down: this.any(DOWN) || b(13) || ay > STICK_DEADZONE,
      run: this.any(RUN) || b(2),
      jump: this.any(JUMP) || b(0),
      jumpPressed: this.jumpLatch,
      mine: this.any(MINE) || this.mouseMine || b(5) || b(7),
      place: this.any(PLACE) || this.mousePlace || b(4) || b(1),
      aim,
      fire: this.any(FIRE) || b(3),
      select: this.pendingSelect,
      // The left trigger throws a bomb.
      bomb: this.any(BOMB) || b(6),
    };
    this.jumpLatch = false;
    this.pendingSelect = null;
    return input;
  }
}
