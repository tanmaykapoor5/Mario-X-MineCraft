import type { InputReader } from './input.ts';

// On-screen buttons for phones and tablets. They are plain page elements
// laid over the game, and press the same key codes as a keyboard would.

interface ButtonDef {
  label: string;
  code: string;
  /** CSS position within its pad. */
  style: string;
  big?: boolean;
}

const LEFT_PAD: ButtonDef[] = [
  { label: '◀', code: 'ArrowLeft', style: 'left:0;bottom:44px' },
  { label: '▶', code: 'ArrowRight', style: 'left:116px;bottom:44px' },
  { label: '▲', code: 'ArrowUp', style: 'left:58px;bottom:98px' },
  { label: '▼', code: 'ArrowDown', style: 'left:58px;bottom:0' },
];

const RIGHT_PAD: ButtonDef[] = [
  { label: 'JUMP', code: 'Space', style: 'right:0;bottom:20px', big: true },
  { label: 'RUN', code: 'ShiftLeft', style: 'right:86px;bottom:0' },
  { label: 'MINE', code: 'KeyE', style: 'right:86px;bottom:62px' },
  { label: 'BUILD', code: 'KeyQ', style: 'right:10px;bottom:106px' },
  { label: 'FIRE', code: 'KeyF', style: 'right:148px;bottom:30px' },
  { label: 'ITEM', code: 'KeyT', style: 'right:72px;bottom:124px' },
  { label: 'CRAFT', code: 'KeyC', style: 'right:134px;bottom:92px' },
  { label: 'BOMB', code: 'KeyB', style: 'right:194px;bottom:92px' },
];

const CSS = `
#touch { position: fixed; inset: 0; pointer-events: none; z-index: 5; touch-action: none; user-select: none; -webkit-user-select: none; }
#touch .pad { position: absolute; bottom: max(14px, env(safe-area-inset-bottom)); width: 220px; height: 190px; }
#touch .pad.l { left: max(14px, env(safe-area-inset-left)); }
#touch .pad.r { right: max(14px, env(safe-area-inset-right)); }
#touch button {
  position: absolute; width: 54px; height: 54px; border-radius: 14px; pointer-events: auto; touch-action: none;
  border: 2px solid rgba(244, 247, 255, 0.55); background: rgba(11, 16, 32, 0.42); color: #f4f7ff;
  font: 700 11px/1 ui-monospace, Menlo, monospace; letter-spacing: 0.5px; padding: 0; -webkit-tap-highlight-color: transparent;
}
#touch button.big { width: 76px; height: 76px; border-radius: 38px; font-size: 13px; }
#touch button.on { background: rgba(141, 245, 181, 0.5); border-color: #8df5b5; }
#touch .menu { position: absolute; top: max(10px, env(safe-area-inset-top)); right: 50%; transform: translateX(50%); width: 44px; height: 30px; font-size: 14px; }
`;

/** True on devices whose main pointer is a finger. */
export function isTouchDevice(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}

/** Add the buttons to the page. Returns a function that removes them. */
export function mountTouchControls(reader: InputReader): () => void {
  document.getElementById('touch')?.remove();
  const root = document.createElement('div');
  root.id = 'touch';
  const style = document.createElement('style');
  style.textContent = CSS;
  root.appendChild(style);

  const make = (def: ButtonDef, parent: HTMLElement, extraClass = ''): void => {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = def.label;
    el.className = `${def.big ? 'big' : ''} ${extraClass}`.trim();
    if (def.style) el.setAttribute('style', def.style);
    el.setAttribute('aria-label', def.code);
    const set = (down: boolean) => (e: Event) => {
      e.preventDefault();
      reader.press(def.code, down);
      el.classList.toggle('on', down);
    };
    el.addEventListener('pointerdown', set(true));
    el.addEventListener('pointerup', set(false));
    el.addEventListener('pointercancel', set(false));
    el.addEventListener('pointerleave', set(false));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    parent.appendChild(el);
  };

  const left = document.createElement('div');
  left.className = 'pad l';
  for (const d of LEFT_PAD) make(d, left);
  const right = document.createElement('div');
  right.className = 'pad r';
  for (const d of RIGHT_PAD) make(d, right);
  root.append(left, right);
  make({ label: 'II', code: 'Escape', style: '' }, root, 'menu');

  document.body.appendChild(root);
  return () => root.remove();
}
