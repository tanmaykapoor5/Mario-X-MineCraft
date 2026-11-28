// All sound is synthesised here with the Web Audio API: square, triangle and
// saw waves plus filtered noise, in the style of an 8-bit console. There are
// no audio files. The tunes are original and written out as note lists below.

export type SfxName =
  | 'jump'
  | 'land'
  | 'coin'
  | 'bump'
  | 'break'
  | 'place'
  | 'mine'
  | 'stomp'
  | 'hurt'
  | 'die'
  | 'explode'
  | 'fuse'
  | 'fizzle'
  | 'bow'
  | 'arrow'
  | 'thud'
  | 'shot'
  | 'zap'
  | 'item'
  | 'flower'
  | 'bolt'
  | 'blaster'
  | 'checkpoint'
  | 'tube'
  | 'flag'
  | 'life'
  | 'move'
  | 'select'
  | 'pause'
  | 'pound'
  | 'boss-warn'
  | 'boss-hit'
  | 'boss-stun'
  | 'boss-die'
  | 'gate'
  | 'clear'
  | 'gameover'
  | 'victory'
  | 'wear-off'
  | 'fire'
  | 'inferno'
  | 'grow'
  | 'shrink'
  | 'slam'
  | 'summon'
  | 'kick'
  | 'hurry'
  | 'craft'
  | 'night'
  | 'thunder'
  | 'slash'
  | 'throw'
  | 'unearth'
  | 'treasure'
  | 'warn'
  | 'whoosh';

export type SongName = 'greenway' | 'hollow' | 'ridge' | 'keep' | 'warden';

interface Song {
  bpm: number;
  lead: string;
  bass: string;
  /** One bar of drums, repeated: k kick, s snare, h hat, . rest. */
  drums: string;
  leadWave: OscillatorType;
  leadVol: number;
}

export const SONGS: Record<SongName, Song> = {
  greenway: {
    bpm: 138,
    leadWave: 'square',
    leadVol: 0.5,
    lead: `E5 . G5 . C6 . G5 . E5 . G5 . A5 - G5 .
           F5 . A5 . C6 . A5 . G5 - - . E5 . D5 .
           E5 . G5 . C6 . E6 . D6 . C6 . A5 . G5 .
           A5 . G5 . E5 . D5 . C5 - - - . . G4 .
           C5 . E5 . G5 . E5 . C5 . E5 . F5 - E5 .
           D5 . F5 . A5 . F5 . D5 . F5 . G5 - - .
           E5 . G5 . C6 . G5 . A5 . C6 . D6 . E6 .
           D6 . B5 . G5 . B5 . C6 - - - . . . .`,
    bass: `C3 . . C3 G3 . C3 . C3 . . C3 G3 . C3 .
           F3 . . F3 C4 . F3 . G3 . . G3 D4 . G3 .
           C3 . . C3 G3 . C3 . A2 . . A2 E3 . A2 .
           F3 . . F3 G3 . G3 . C3 . . C3 G2 . G2 .
           C3 . . C3 G3 . C3 . C3 . . C3 G3 . C3 .
           D3 . . D3 A3 . D3 . G2 . . G2 D3 . G2 .
           C3 . . C3 G3 . C3 . A2 . . A2 E3 . A2 .
           G2 . . G2 D3 . G2 . C3 . . C3 . . . .`,
    drums: 'k.h.s.h.k.k.s.h.',
  },
  hollow: {
    bpm: 100,
    leadWave: 'triangle',
    leadVol: 0.8,
    lead: `A4 . . . E5 . . . D5 . C5 . B4 . . .
           C5 . . . A4 . . . . . E4 . A4 . . .
           A4 . . . E5 . . . F5 . E5 . D5 . . .
           E5 . D5 . C5 . B4 . A4 - - - . . . .`,
    bass: `A2 . . . . . A2 . E2 . . . . . E2 .
           F2 . . . . . F2 . E2 . . . . . E2 .
           A2 . . . . . A2 . E2 . . . . . E2 .
           D2 . . . . . D2 . E2 . . . E2 . E2 .`,
    drums: 'k.....h.s.....h.',
  },
  ridge: {
    bpm: 116,
    leadWave: 'square',
    leadVol: 0.42,
    lead: `D5 . F5 . A5 . F5 . D5 . F5 . A5 - G5 .
           C5 . E5 . G5 . E5 . C5 . E5 . G5 - F5 .
           A#4 . D5 . F5 . D5 . A#4 . D5 . F5 - E5 .
           A4 . C#5 . E5 . A5 . G5 . E5 . C#5 . A4 .`,
    bass: `D3 . . . A3 . . . D3 . . . A3 . . .
           C3 . . . G3 . . . C3 . . . G3 . . .
           A#2 . . . F3 . . . A#2 . . . F3 . . .
           A2 . . . E3 . . . A2 . . . E3 . A2 .`,
    drums: 'k...h...s...h.h.',
  },
  keep: {
    bpm: 108,
    leadWave: 'square',
    leadVol: 0.4,
    lead: `E4 . . G4 . . B4 . A4 . . G4 . . F#4 .
           E4 . . G4 . . B4 . C5 - B4 . A4 . . .
           E4 . . G4 . . B4 . D5 . . C5 . . B4 .
           A4 . G4 . F#4 . D#4 . E4 - - - . . . .`,
    bass: `E2 . . . E2 . . . E2 . . . E2 . . .
           E2 . . . E2 . . . C2 . . . C2 . . .
           E2 . . . E2 . . . G2 . . . G2 . . .
           B1 . . . B1 . . . E2 . . . E2 . B1 .`,
    drums: 'k.......s.....k.',
  },
  warden: {
    bpm: 168,
    leadWave: 'sawtooth',
    leadVol: 0.34,
    lead: `E5 E5 . E5 G5 . E5 . B5 . A5 . G5 . F#5 .
           E5 E5 . E5 G5 . A5 . B5 - - . D6 . B5 .
           C6 C6 . C6 B5 . A5 . G5 . A5 . B5 . G5 .
           F#5 . G5 . A5 . B5 . D#6 - - - B5 . D#5 .`,
    bass: `E2 . E2 . E2 . E2 . E2 . E2 . E2 . E2 .
           E2 . E2 . E2 . E2 . G2 . G2 . G2 . G2 .
           C2 . C2 . C2 . C2 . C2 . C2 . D2 . D2 .
           B1 . B1 . B1 . B1 . B1 . B1 . B1 . B1 .`,
    drums: 'k.hhs.h.k.khs.hh',
  },
};

const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency of a note such as "C4" or "F#5". */
export function noteFrequency(name: string): number {
  const m = /^([A-G])(#?)(\d)$/.exec(name);
  if (!m) throw new Error(`Bad note "${name}"`);
  const midi = 12 * (Number(m[3]) + 1) + SEMITONES[m[1]!]! + (m[2] ? 1 : 0);
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface Step {
  freq: number;
  /** Length in steps. */
  length: number;
}

/** Turn a note list into one entry per step: a note start, or null. */
export function parseTrack(text: string): Array<Step | null> {
  const tokens = text.trim().split(/\s+/);
  const out: Array<Step | null> = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    if (t === '.' || t === '-') {
      out.push(null);
      continue;
    }
    let length = 1;
    while (tokens[i + length] === '-') length++;
    out.push({ freq: noteFrequency(t), length });
  }
  return out;
}

interface Settings {
  sfx: boolean;
  music: boolean;
}

const STORAGE_KEY = 'blockbound-settings';

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<Settings>;
      return { sfx: v.sfx !== false, music: v.music !== false };
    }
  } catch {
    // Storage can be blocked; the defaults are fine.
  }
  return { sfx: true, music: true };
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly settings: Settings = loadSettings();
  private readonly lastPlayed = new Map<SfxName, number>();

  private song: SongName | null = null;
  private tracks: { lead: Array<Step | null>; bass: Array<Step | null>; drums: string; def: Song } | null = null;
  private step = 0;
  private nextTime = 0;
  private ducked = false;
  /** The looping weather sound, made the first time it is needed. */
  private weather: { filter: BiquadFilterNode; gain: GainNode } | null = null;

  get sfxOn(): boolean {
    return this.settings.sfx;
  }

  get musicOn(): boolean {
    return this.settings.music;
  }

  private save(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // Ignore: the setting still applies for this visit.
    }
  }

  setSfx(on: boolean): void {
    this.settings.sfx = on;
    this.save();
  }

  setMusic(on: boolean): void {
    this.settings.music = on;
    this.save();
    this.applyMusicVolume();
    if (on && this.ctx) this.nextTime = this.ctx.currentTime + 0.05;
  }

  /**
   * Browsers only allow sound after a key press or click. Call this from
   * one; it is safe to call again.
   */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        const ctx = new Ctor();
        this.ctx = ctx;
        this.sfxBus = ctx.createGain();
        this.sfxBus.gain.value = 0.55;
        this.sfxBus.connect(ctx.destination);
        this.musicBus = ctx.createGain();
        this.musicBus.connect(ctx.destination);
        this.applyMusicVolume();
        const len = Math.floor(ctx.sampleRate * 0.6);
        this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        this.nextTime = ctx.currentTime + 0.05;
      }
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
    } catch {
      this.ctx = null; // no sound on this device; the game plays on in silence
    }
  }

  /** Silence everything while the page is hidden. */
  setHidden(hidden: boolean): void {
    if (!this.ctx) return;
    try {
      if (hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    } catch {
      // Nothing to do.
    }
  }

  private applyMusicVolume(): void {
    if (!this.musicBus || !this.ctx) return;
    const v = this.settings.music ? (this.ducked ? 0.07 : 0.2) : 0;
    this.musicBus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** Turn the music down, for the pause menu. */
  duck(on: boolean): void {
    if (this.ducked === on) return;
    this.ducked = on;
    this.applyMusicVolume();
  }

  // ------------------------------------------------------------ voices

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0, bus: GainNode | null = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus) return;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain).connect(bus);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  private noise(dur: number, vol: number, type: BiquadFilterType, f0: number, f1 = f0, delay = 0, bus: GainNode | null = this.sfxBus): void {
    const ctx = this.ctx;
    if (!ctx || !bus || !this.noiseBuffer) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(Math.max(30, f0), t);
    if (f1 !== f0) filter.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(gain).connect(bus);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.03);
  }

  /** A run of notes, for jingles. */
  private tune(notes: string, stepDur: number, vol: number, type: OscillatorType = 'square'): void {
    parseTrack(notes).forEach((s, i) => {
      if (s) this.tone(type, s.freq, s.freq, s.length * stepDur * 0.95, vol, i * stepDur);
    });
  }

  // ----------------------------------------------------------- effects

  sfx(name: SfxName): void {
    if (!this.ctx || !this.settings.sfx || this.ctx.state !== 'running') return;
    // The same sound twice in a few milliseconds only makes it louder.
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < 0.03) return;
    this.lastPlayed.set(name, now);

    switch (name) {
      case 'jump':
        this.tone('square', 330, 660, 0.13, 0.16);
        break;
      case 'land':
        this.noise(0.06, 0.12, 'lowpass', 500, 200);
        break;
      case 'coin':
        this.tone('square', 988, 988, 0.06, 0.14);
        this.tone('square', 1319, 1319, 0.2, 0.14, 0.06);
        break;
      case 'bump':
        this.tone('square', 170, 110, 0.09, 0.2);
        break;
      case 'mine':
        this.noise(0.04, 0.14, 'bandpass', 1400);
        this.tone('square', 220, 180, 0.03, 0.08);
        break;
      case 'break':
        this.noise(0.14, 0.3, 'bandpass', 1000, 300);
        this.tone('square', 220, 80, 0.1, 0.14);
        break;
      case 'place':
        this.tone('square', 260, 390, 0.06, 0.16);
        this.noise(0.03, 0.08, 'lowpass', 800);
        break;
      case 'stomp':
        this.tone('square', 520, 160, 0.11, 0.2);
        this.noise(0.05, 0.14, 'lowpass', 900);
        break;
      case 'hurt':
        this.tone('sawtooth', 320, 80, 0.26, 0.22);
        this.noise(0.1, 0.12, 'lowpass', 700);
        break;
      case 'die':
        this.tune('A4 F#4 D#4 C4 A3 - -', 0.1, 0.2);
        break;
      case 'thunder':
        // A crack, then a long roll that dies away.
        this.noise(0.35, 0.5, 'bandpass', 1400, 300);
        this.noise(1.9, 0.5, 'lowpass', 420, 45, 0.08);
        this.tone('sine', 72, 30, 1.5, 0.4, 0.08);
        this.noise(1.4, 0.22, 'lowpass', 180, 40, 0.7);
        break;
      case 'explode':
        this.noise(0.55, 0.6, 'lowpass', 900, 60);
        this.tone('sine', 110, 36, 0.45, 0.5);
        this.tone('square', 90, 40, 0.2, 0.2);
        break;
      case 'fuse':
        this.tone('square', 1500, 1700, 0.03, 0.09);
        break;
      case 'fizzle':
        this.tone('triangle', 520, 260, 0.14, 0.14);
        break;
      case 'bow':
        this.tone('triangle', 180, 260, 0.14, 0.12);
        break;
      case 'arrow':
        this.noise(0.1, 0.16, 'highpass', 2400, 900);
        break;
      case 'thud':
        this.tone('square', 140, 90, 0.05, 0.12);
        this.noise(0.03, 0.08, 'lowpass', 600);
        break;
      case 'shot':
        this.tone('square', 980, 300, 0.09, 0.15);
        break;
      case 'zap':
        this.noise(0.06, 0.14, 'highpass', 1800);
        this.tone('square', 600, 200, 0.05, 0.1);
        break;
      case 'item':
        this.tune('C5 E5 G5 C6', 0.055, 0.14);
        break;
      case 'flower':
        this.tune('E5 G5 C6 E6 G6 -', 0.06, 0.15);
        break;
      case 'bolt':
        this.tune('C5 G5 C6 G6 C7 - -', 0.05, 0.14, 'sawtooth');
        break;
      case 'blaster':
        this.tune('G4 C5 G5 C6 -', 0.06, 0.15);
        break;
      case 'checkpoint':
        this.tune('G5 B5 D6 G6 - -', 0.08, 0.14);
        break;
      case 'tube':
        this.tune('E4 C4 A3 E4 C4 A3', 0.07, 0.16);
        break;
      case 'flag':
        this.tune('C5 D5 E5 G5 C6 -', 0.07, 0.15);
        break;
      case 'life':
        this.tune('E6 G6 E7 C7 D7 G7 -', 0.07, 0.14);
        break;
      case 'move':
        this.tone('square', 660, 660, 0.04, 0.1);
        break;
      case 'select':
        this.tone('square', 660, 660, 0.05, 0.12);
        this.tone('square', 990, 990, 0.09, 0.12, 0.05);
        break;
      case 'pause':
        this.tune('E5 B4 E5 -', 0.06, 0.12);
        break;
      case 'pound':
        this.tone('square', 110, 70, 0.08, 0.2);
        this.noise(0.07, 0.18, 'lowpass', 500);
        break;
      case 'boss-warn':
        this.tone('sawtooth', 110, 220, 0.3, 0.18);
        break;
      case 'boss-hit':
        this.tone('sawtooth', 260, 90, 0.24, 0.26);
        this.noise(0.14, 0.24, 'bandpass', 900);
        break;
      case 'boss-stun':
        this.noise(0.3, 0.4, 'lowpass', 500, 90);
        this.tone('sine', 90, 45, 0.3, 0.4);
        break;
      case 'boss-die':
        for (let i = 0; i < 5; i++) {
          this.noise(0.35, 0.4, 'lowpass', 800, 80, i * 0.16);
          this.tone('sine', 120 - i * 12, 40, 0.3, 0.3, i * 0.16);
        }
        break;
      case 'gate':
        this.noise(0.5, 0.28, 'lowpass', 300, 120);
        this.tone('square', 70, 50, 0.5, 0.16);
        break;
      case 'clear':
        this.tune('C5 E5 G5 C6 . G5 C6 . E6 - - - G6 - - -', 0.085, 0.16);
        this.tune('C3 . . . G3 . . . C4 - - - C3 - - -', 0.085, 0.16, 'triangle');
        break;
      case 'gameover':
        this.tune('E5 - D5 - C5 - . . B4 - A4 - G#4 - A4 - - - - -', 0.11, 0.15);
        break;
      case 'victory':
        this.tune('G4 C5 E5 G5 - E5 G5 - C6 - - . G5 A5 B5 C6 - D6 - E6 - - - C6 - - - - - -', 0.09, 0.16);
        this.tune('C3 - - - G3 - - - C3 - - - E3 - - - G3 - - - A3 - B3 - C4 - - - - - -', 0.09, 0.18, 'triangle');
        break;
      case 'wear-off':
        this.tune('G6 E6 C6 G5', 0.05, 0.1);
        break;
      case 'fire':
        this.noise(0.14, 0.2, 'bandpass', 1400, 500);
        this.tone('sawtooth', 300, 140, 0.1, 0.1);
        break;
      case 'inferno':
        this.noise(0.24, 0.32, 'bandpass', 1100, 300);
        this.tone('sawtooth', 220, 70, 0.2, 0.2);
        this.tone('square', 660, 220, 0.08, 0.08);
        break;
      case 'grow':
        this.tune('C4 E4 G4 C5 E5 G5 C6 -', 0.05, 0.16);
        break;
      case 'shrink':
        this.tune('C6 G5 E5 C5 G4 E4 C4 -', 0.045, 0.16);
        break;
      case 'slam':
        this.noise(0.4, 0.5, 'lowpass', 400, 70);
        this.tone('sine', 80, 35, 0.4, 0.5);
        break;
      case 'slash':
        this.noise(0.09, 0.3, 'highpass', 2600, 5200);
        this.tone('triangle', 900, 300, 0.08, 0.12);
        break;
      case 'throw':
        this.tone('sine', 300, 520, 0.12, 0.12);
        break;
      case 'unearth':
        this.tone('triangle', 660, 990, 0.1, 0.14);
        this.tone('triangle', 990, 1320, 0.12, 0.12, 0.08);
        break;
      case 'treasure':
        this.tune('G5 C6 E6 G6 C7 -', 0.06, 0.15);
        break;
      case 'warn':
        this.tone('square', 420, 560, 0.16, 0.1);
        break;
      case 'whoosh':
        this.noise(0.18, 0.24, 'bandpass', 900, 2400);
        break;
      case 'kick':
        this.tone('square', 240, 520, 0.07, 0.2);
        this.noise(0.05, 0.14, 'highpass', 1500);
        break;
      case 'hurry':
        this.tune('E6 . E6 . E6 . . . E6 . E6 . E6 -', 0.07, 0.14);
        break;
      case 'craft':
        this.tune('G4 . C5 E5 G5 -', 0.06, 0.15);
        this.noise(0.05, 0.1, 'bandpass', 2000);
        break;
      case 'night':
        this.tune('E4 - B3 - E3 - - -', 0.1, 0.14, 'triangle');
        break;
      case 'summon':
        this.tune('E3 G3 A#3 E4 -', 0.07, 0.18, 'sawtooth');
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------- music

  /** Start a tune from the top, or pass null for silence. Asking for the tune already playing changes nothing. */
  /**
   * The sound of the weather: a steady hiss of rain, a heavier one for a
   * storm, a low wind for snow and fog. `level` is 0 to 1; pass null, or 0,
   * for silence. It can be called every frame: the sound glides to the new
   * setting.
   */
  ambience(kind: 'rain' | 'storm' | 'snow' | 'fog' | null, level = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return;
    // Sound off means off: the loop does not go through sfx(), so it checks for itself.
    const loud = kind && this.settings.sfx ? Math.max(0, Math.min(1, level)) : 0;
    if (!this.weather) {
      if (loud <= 0) return;
      // Its own, longer stretch of noise, so no pattern can be heard as it loops.
      const len = Math.floor(ctx.sampleRate * 3.7);
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.sfxBus);
      src.start();
      this.weather = { filter, gain };
    }
    const now = ctx.currentTime;
    const { filter, gain } = this.weather;
    const rainy = kind === 'rain' || kind === 'storm';
    if (kind) {
      filter.type = rainy ? 'bandpass' : 'lowpass';
      filter.Q.value = rainy ? 0.4 : 0.7;
      filter.frequency.setTargetAtTime(kind === 'rain' ? 2600 : kind === 'storm' ? 1900 : 340, now, 0.4);
    }
    const peak = kind === 'storm' ? 0.2 : kind === 'rain' ? 0.13 : 0.09;
    gain.gain.setTargetAtTime(loud * peak, now, 0.3);
  }

  music(name: SongName | null): void {
    if (name === this.song) return;
    this.song = name;
    this.step = 0;
    if (!name) {
      this.tracks = null;
      return;
    }
    const def = SONGS[name];
    this.tracks = { lead: parseTrack(def.lead), bass: parseTrack(def.bass), drums: def.drums, def };
    if (this.ctx) this.nextTime = this.ctx.currentTime + 0.08;
  }

  /** Call every frame: queues the notes that fall in the next fraction of a second. */
  update(): void {
    const ctx = this.ctx;
    const tr = this.tracks;
    if (!ctx || !tr || !this.musicBus || !this.settings.music || ctx.state !== 'running') return;
    const stepDur = 60 / tr.def.bpm / 4;
    // After a stall (a hidden tab, a long frame) carry on from now rather
    // than racing to catch up.
    if (this.nextTime < ctx.currentTime - 0.2) this.nextTime = ctx.currentTime + 0.05;
    let guard = 0;
    while (this.nextTime < ctx.currentTime + 0.14 && guard++ < 16) {
      const delay = Math.max(0, this.nextTime - ctx.currentTime);
      const lead = tr.lead[this.step % tr.lead.length];
      if (lead) this.tone(tr.def.leadWave, lead.freq, lead.freq, lead.length * stepDur * 0.9, tr.def.leadVol, delay, this.musicBus);
      const bass = tr.bass[this.step % tr.bass.length];
      if (bass) this.tone('triangle', bass.freq, bass.freq, bass.length * stepDur * 1.6, 0.9, delay, this.musicBus);
      const drum = tr.drums[this.step % tr.drums.length];
      if (drum === 'k') this.tone('sine', 150, 45, 0.12, 0.9, delay, this.musicBus);
      else if (drum === 's') this.noise(0.1, 0.5, 'bandpass', 1800, 1800, delay, this.musicBus);
      else if (drum === 'h') this.noise(0.03, 0.22, 'highpass', 6000, 6000, delay, this.musicBus);
      this.step++;
      this.nextTime += stepDur;
    }
  }
}

/** The one sound engine for the game. */
export const audio = new AudioEngine();
