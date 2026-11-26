import * as Phaser from 'phaser';

// A 5 x 7 pixel font drawn in code. Lower-case input is shown as capitals,
// except 'x', which is a small multiplication sign for counters like "x3".

const GLYPH_W = 5;
const GLYPH_H = 7;
const ADVANCE = 6;

const GLYPHS: Record<string, string> = {
  A: '.###.|#...#|#...#|#####|#...#|#...#|#...#',
  B: '####.|#...#|#...#|####.|#...#|#...#|####.',
  C: '.###.|#...#|#....|#....|#....|#...#|.###.',
  D: '####.|#...#|#...#|#...#|#...#|#...#|####.',
  E: '#####|#....|#....|####.|#....|#....|#####',
  F: '#####|#....|#....|####.|#....|#....|#....',
  G: '.###.|#...#|#....|#.###|#...#|#...#|.###.',
  H: '#...#|#...#|#...#|#####|#...#|#...#|#...#',
  I: '.###.|..#..|..#..|..#..|..#..|..#..|.###.',
  J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..',
  K: '#...#|#..#.|#.#..|##...|#.#..|#..#.|#...#',
  L: '#....|#....|#....|#....|#....|#....|#####',
  M: '#...#|##.##|#.#.#|#.#.#|#...#|#...#|#...#',
  N: '#...#|##..#|#.#.#|#..##|#...#|#...#|#...#',
  O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.',
  P: '####.|#...#|#...#|####.|#....|#....|#....',
  Q: '.###.|#...#|#...#|#...#|#.#.#|#..#.|.##.#',
  R: '####.|#...#|#...#|####.|#.#..|#..#.|#...#',
  S: '.####|#....|#....|.###.|....#|....#|####.',
  T: '#####|..#..|..#..|..#..|..#..|..#..|..#..',
  U: '#...#|#...#|#...#|#...#|#...#|#...#|.###.',
  V: '#...#|#...#|#...#|#...#|#...#|.#.#.|..#..',
  W: '#...#|#...#|#...#|#.#.#|#.#.#|##.##|#...#',
  X: '#...#|#...#|.#.#.|..#..|.#.#.|#...#|#...#',
  Y: '#...#|#...#|.#.#.|..#..|..#..|..#..|..#..',
  Z: '#####|....#|...#.|..#..|.#...|#....|#####',
  '0': '.###.|#...#|#..##|#.#.#|##..#|#...#|.###.',
  '1': '..#..|.##..|..#..|..#..|..#..|..#..|.###.',
  '2': '.###.|#...#|....#|...#.|..#..|.#...|#####',
  '3': '####.|....#|....#|.###.|....#|....#|####.',
  '4': '...#.|..##.|.#.#.|#..#.|#####|...#.|...#.',
  '5': '#####|#....|####.|....#|....#|#...#|.###.',
  '6': '.###.|#....|#....|####.|#...#|#...#|.###.',
  '7': '#####|....#|...#.|..#..|..#..|..#..|..#..',
  '8': '.###.|#...#|#...#|.###.|#...#|#...#|.###.',
  '9': '.###.|#...#|#...#|.####|....#|....#|.###.',
  ' ': '.....|.....|.....|.....|.....|.....|.....',
  x: '.....|.....|#...#|.#.#.|..#..|.#.#.|#...#',
  '.': '.....|.....|.....|.....|.....|.##..|.##..',
  ',': '.....|.....|.....|.....|.##..|..#..|.#...',
  '!': '..#..|..#..|..#..|..#..|..#..|.....|..#..',
  '?': '.###.|#...#|....#|...#.|..#..|.....|..#..',
  ':': '.....|.##..|.##..|.....|.##..|.##..|.....',
  '-': '.....|.....|.....|.###.|.....|.....|.....',
  '+': '.....|..#..|..#..|#####|..#..|..#..|.....',
  '/': '....#|....#|...#.|..#..|.#...|#....|#....',
  "'": '..#..|..#..|.....|.....|.....|.....|.....',
  '>': '#....|.#...|..#..|...#.|..#..|.#...|#....',
  '<': '....#|...#.|..#..|.#...|..#..|...#.|....#',
  '(': '...#.|..#..|.#...|.#...|.#...|..#..|...#.',
  ')': '.#...|..#..|...#.|...#.|...#.|..#..|.#...',
};

/** True if the font can draw every character of `text`. */
export function canDraw(text: string): boolean {
  for (const ch of text) {
    if (ch !== 'x' && GLYPHS[ch.toUpperCase()] === undefined) return false;
  }
  return true;
}

function glyphFor(ch: string): string {
  if (ch === 'x') return GLYPHS.x!;
  return GLYPHS[ch.toUpperCase()] ?? GLYPHS['?']!;
}

export function textWidth(text: string): number {
  return text.length === 0 ? 1 : text.length * ADVANCE - 1 + 2;
}

export const TEXT_HEIGHT = GLYPH_H + 2;

let nextId = 0;

/**
 * A line of pixel text shown as an image. The picture is redrawn only when
 * the text or colour changes.
 */
export class PixelText {
  readonly image: Phaser.GameObjects.Image;
  private readonly scene: Phaser.Scene;
  private readonly key: string;
  private text = '';
  private colour = '';

  constructor(scene: Phaser.Scene, text = '', colour = '#f4f7ff') {
    this.scene = scene;
    this.key = `pixeltext-${nextId++}`;
    scene.textures.createCanvas(this.key, 1, TEXT_HEIGHT);
    this.image = scene.add.image(0, 0, this.key).setOrigin(0, 0);
    this.set(text, colour);
  }

  get width(): number {
    return textWidth(this.text);
  }

  set(text: string, colour = this.colour): this {
    if (text === this.text && colour === this.colour) return this;
    this.text = text;
    this.colour = colour;
    const w = textWidth(text);
    // A canvas texture cannot change size, so it is replaced.
    this.scene.textures.remove(this.key);
    const tex = this.scene.textures.createCanvas(this.key, w, TEXT_HEIGHT);
    if (!tex) return this;
    const ctx = tex.getContext();
    const draw = (ox: number, oy: number, c: string): void => {
      ctx.fillStyle = c;
      for (let i = 0; i < text.length; i++) {
        const rows = glyphFor(text[i]!).split('|');
        for (let y = 0; y < GLYPH_H; y++) {
          const row = rows[y]!;
          for (let x = 0; x < GLYPH_W; x++) {
            if (row[x] === '#') ctx.fillRect(ox + i * ADVANCE + x, oy + y, 1, 1);
          }
        }
      }
    };
    draw(2, 2, '#10142a'); // drop shadow
    draw(1, 1, colour);
    tex.refresh();
    this.image.setTexture(this.key);
    return this;
  }

  destroy(): void {
    this.image.destroy();
    if (this.scene.textures.exists(this.key)) this.scene.textures.remove(this.key);
  }
}
