import { BOSS_HP, type EnemyKind } from '../sim/enemy.ts';
import type { PickupKind } from '../sim/level.ts';
import { AMMO_PER_PICKUP, BOMBS_PER_PICKUP, COINS_PER_LIFE, HEAT_MAX, SWORD_SWINGS, TREASURE_ALL_COINS, TREASURE_COINS } from '../sim/world.ts';

// The guide shown from the title screen: every mob, power-up and tool, what
// it does and how to deal with it. Words only: GuideScene draws the page and
// plays a small demo for each entry. No Phaser here, so tests can read it.

/** The kind of thing an entry is. For the mobs it also says what each one does, in a word. */
export type GuideGroup = 'ENEMY: CHASER' | 'ENEMY: EXPLODER' | 'ENEMY: ARCHER' | 'ENEMY: BEETLE' | 'ENEMY: HUNTER' | 'REWARD' | 'BOSS' | 'POWER-UP' | 'WEAPON' | 'DROP' | 'TOOL';

export type DemoId =
  | 'chaser'
  | 'exploder'
  | 'archer'
  | 'beetle'
  | 'stalker'
  | 'boss'
  | 'grow'
  | 'flower'
  | 'bolt'
  | 'flame'
  | 'inferno'
  | 'sword'
  | 'bombs'
  | 'life'
  | 'treasure'
  | 'powder'
  | 'arrows'
  | 'tools'
  | 'tnt';

export interface GuideEntry {
  /** Names the demo and the picture in the strip of icons. */
  id: DemoId;
  group: GuideGroup;
  name: string;
  /** What it is and how it behaves. */
  what: string;
  /** The same for a touch screen, where it would otherwise name a key. */
  whatTouch?: string;
  /** How to beat it, get it or use it. */
  tip: string;
  /** The same tip for a touch screen, where there are buttons instead of keys. */
  tipTouch?: string;
  /** The mob or pickup in the game rules that this entry explains. */
  mob?: EnemyKind;
  pickup?: PickupKind;
}

export const GUIDE: readonly GuideEntry[] = [
  {
    id: 'chaser',
    group: 'ENEMY: CHASER',
    name: 'ZOMBIE',
    mob: 'chaser',
    what: 'WANDERS UNTIL IT SEES YOU, THEN CHASES YOU. IT CLIMBS STEPS, JUMPS GAPS AND POUNDS THROUGH CRATES.',
    tip: 'BEAT IT: STOMP IT, OR HIT IT WITH TWO FLAME SHOTS. GET FAR ENOUGH AWAY AND IT LOSES YOU.',
  },
  {
    id: 'exploder',
    group: 'ENEMY: EXPLODER',
    name: 'KEG',
    mob: 'exploder',
    what: 'CREEPS UP ON YOU, THEN LIGHTS ITS FUSE AND EXPLODES, BLOWING A HOLE IN SOIL, STONE, BRICK AND CRATES.',
    tip: 'BEAT IT: BACK OFF, OR HIDE BEHIND A BLOCK, AND THE FUSE GOES OUT. A FLAME SHOT SETS IT OFF EARLY.',
  },
  {
    id: 'archer',
    group: 'ENEMY: ARCHER',
    name: 'SKELETON',
    mob: 'archer',
    what: 'KEEPS ITS DISTANCE AND SHOOTS ARROWS IN A HIGH ARC. WATCH FOR THE BOW BEING DRAWN. IT DROPS ARROWS.',
    tip: 'BEAT IT: BLOCKS STOP ARROWS, SO BUILD A WALL. STOMP IT, OR ONE FLAME SHOT.',
  },
  {
    id: 'beetle',
    group: 'ENEMY: BEETLE',
    name: 'SHELLBACK',
    mob: 'beetle',
    what: 'WALKS BACK AND FORTH UNDER A HARD SHELL. STOMP IT AND IT HIDES INSIDE.',
    tip: 'USE IT: TOUCH THE SHELL TO KICK IT. IT KNOCKS OVER EVERY MOB IN ITS WAY, THEN BOUNCES BACK AT YOU.',
  },
  {
    id: 'stalker',
    group: 'ENEMY: HUNTER',
    name: 'STALKER',
    mob: 'stalker',
    what: 'THE CLEVER ONE. IT KEEPS ITS DISTANCE, JUMPS YOUR SHOTS AND STEPS OUT FROM UNDER A STOMP.',
    tip: 'BEAT IT: IT LUNGES IF YOU TURN AWAY OR WAIT. HIT IT AS IT CROUCHES OR SAGS AFTER. A SWORD OR BOMB ENDS IT.',
  },
  {
    id: 'boss',
    group: 'BOSS',
    name: 'THE WARDEN',
    mob: 'boss',
    what: 'GUARDS THE KEEP IN LEVEL 3. THROWS BOMBS, SLAMS THE FLOOR TO SEND SHOCK WAVES, CHARGES, AND CALLS IN HELPERS.',
    tip: `BEAT IT: ${BOSS_HP} HITS. STOMP THE CRYSTAL ON ITS HEAD OR SHOOT IT. JUMP THE WAVES. A CHARGE INTO A WALL DAZES IT.`,
  },
  {
    id: 'grow',
    group: 'POWER-UP',
    name: 'SEED',
    pickup: 'grow',
    what: 'MAKES YOU BIG: NEARLY TWO TILES TALL, AND YOUR HEAD SMASHES BRICKS.',
    tip: 'THE NEXT HIT SHRINKS YOU INSTEAD OF COSTING A HEART.',
  },
  {
    id: 'flower',
    group: 'POWER-UP',
    name: 'FLOWER',
    pickup: 'flower',
    what: 'HEALS ONE HEART.',
    tip: 'AT FULL HEALTH IT GIVES ONE EXTRA GOLD HEART.',
  },
  {
    id: 'bolt',
    group: 'POWER-UP',
    name: 'BOLT',
    pickup: 'bolt',
    what: 'FOUR SECONDS UNSEEN: MOBS LOSE TRACK OF YOU, THEIR FUSES GO OUT, AND NOTHING THEY DO CAN HURT YOU.',
    tip: 'LAVA, PITS AND THE CLOCK STILL COUNT.',
  },
  {
    id: 'flame',
    group: 'WEAPON',
    name: 'FLAME GUN',
    what: `YOU ALWAYS CARRY IT. IT HOLDS ${HEAT_MAX} SHOTS AND REFILLS ONE EVERY SECOND OR SO.`,
    tip: 'FIRE WITH F. SHOTS STOP AT WALLS AND BLOCKS.',
    tipTouch: 'USE THE FIRE BUTTON. SHOTS STOP AT WALLS AND BLOCKS.',
  },
  {
    id: 'inferno',
    group: 'WEAPON',
    name: 'INFERNO GUN',
    pickup: 'blaster',
    what: `${AMMO_PER_PICKUP} SHOTS OF A BIGGER, FASTER FLAME THAT HITS TWICE AS HARD, THEN BURSTS AND SCORCHES ANYTHING CLOSE BY.`,
    tip: 'FIRE WITH F. IT IS USED BEFORE THE FLAME GUN WHILE IT HAS SHOTS.',
    tipTouch: 'USE THE FIRE BUTTON. IT IS USED BEFORE THE FLAME GUN WHILE IT HAS SHOTS.',
  },
  {
    id: 'sword',
    group: 'WEAPON',
    name: 'SWORD',
    pickup: 'sword',
    what: `DUG OUT OF GLINTING ORE. ${SWORD_SWINGS} SWINGS THAT CUT DOWN ANY COMMON MOB IN ONE, EVEN A KEG BEFORE IT BLOWS.`,
    tip: 'PRESS FIRE WHEN A MOB IS IN REACH TO SWING. OUT OF REACH, THE GUN FIRES AS USUAL.',
  },
  {
    id: 'bombs',
    group: 'WEAPON',
    name: 'BOMBS',
    pickup: 'bombs',
    what: `DUG OUT OF ORE, ${BOMBS_PER_PICKUP} AT A TIME. A THROWN BOMB BREAKS SOIL, STONE AND BRICK AND BEATS THE MOBS NEAR IT.`,
    tip: 'THROW WITH B. IT ARCS ABOUT SIX TILES. DO NOT THROW IT AT A WALL YOU ARE STANDING AGAINST.',
    tipTouch: 'USE THE BOMB BUTTON. IT ARCS ABOUT SIX TILES. DO NOT THROW IT AT A WALL YOU ARE STANDING AGAINST.',
  },
  {
    id: 'life',
    group: 'POWER-UP',
    name: 'EXTRA LIFE',
    pickup: 'life',
    what: 'ONE MORE LIFE. ONE IS HIDDEN IN EVERY LEVEL, SO DIG AND LOOK AROUND.',
    tip: `${COINS_PER_LIFE} COINS ALSO EARN A LIFE.`,
  },
  {
    id: 'treasure',
    group: 'REWARD',
    name: 'TREASURE',
    pickup: 'treasure',
    what: 'BURIED IN THE ROCK OF THE UNDERDEEP, BELOW LEVEL 2. THE COMPASS POINTS TO THE NEAREST AND SAYS HOW FAR.',
    tip: `EACH IS WORTH ${TREASURE_COINS} COINS, AND FINDING THEM ALL ${TREASURE_ALL_COINS} MORE. DIG WHERE IT SAYS DIG HERE.`,
  },
  {
    id: 'powder',
    group: 'DROP',
    name: 'POWDER',
    pickup: 'powder',
    what: 'LEFT BEHIND WHEN A KEG BLOWS UP.',
    tip: 'CRAFT WITH C: 1 POWDER + 1 CRATE MAKES TNT.',
    tipTouch: 'USE THE CRAFT BUTTON: 1 POWDER + 1 CRATE MAKES TNT.',
  },
  {
    id: 'arrows',
    group: 'DROP',
    name: 'ARROWS',
    pickup: 'arrows',
    what: 'DROPPED BY A SKELETON WHEN IT FALLS.',
    tip: 'CRAFT WITH C: 3 ARROWS MAKE 4 FIRE ARROWS, WHICH ARE SHOTS FOR THE INFERNO GUN.',
    tipTouch: 'USE THE CRAFT BUTTON: 3 ARROWS MAKE 4 FIRE ARROWS, WHICH ARE SHOTS FOR THE INFERNO GUN.',
  },
  {
    id: 'tools',
    group: 'TOOL',
    name: 'MINE AND BUILD',
    what: 'HOLD E TO DIG SOIL, BRICK, STONE AND CRATES. Q PUTS A BLOCK BACK DOWN. KEYS 1 TO 5 PICK THE BLOCK.',
    whatTouch: 'HOLD MINE TO DIG SOIL, BRICK, STONE AND CRATES. BUILD PUTS A BLOCK BACK DOWN. ITEM PICKS THE BLOCK.',
    tip: 'BRIDGE GAPS, WALL OFF MOBS AND DIG TO SECRETS.',
  },
  {
    id: 'tnt',
    group: 'TOOL',
    name: 'TNT',
    what: 'PLACED LIKE ANY BLOCK. IT DOES NOTHING UNTIL FIRE TOUCHES IT, THEN IT FLASHES AND BLOWS.',
    tip: 'A FLAME SHOT LIGHTS IT. IT TAKES 3 POINTS OFF THE BOSS. MINE IT IN TIME AND YOU GET IT BACK.',
  },
];

/** The most letters on a line of the guide at the narrowest screen the game supports. */
export const GUIDE_LINE_CHARS = 40;
/** How many lines each of the two paragraphs may take at that width. */
export const GUIDE_MAX_LINES = 3;
/** The same two limits when the words sit beside the demo, on a short wide screen. */
export const GUIDE_SIDE_CHARS = 34;
export const GUIDE_SIDE_LINES = 4;
/** Lines of body text the page can show: both paragraphs at their longest. */
export const GUIDE_BODY_LINES = GUIDE_SIDE_LINES * 2;

// ---- The page, in game pixels. Kept here, apart from the drawing, so a
// test can check that every entry fits every window.

/** The demo stage. */
export const GUIDE_STAGE_W = 176;
export const GUIDE_STAGE_H = 60;
export const GUIDE_HEADER_Y = 4;
export const GUIDE_STRIP_Y = 15;
export const GUIDE_STAGE_Y = 36;
/** One line of body text, and one letter with its gap. */
export const GUIDE_LINE_H = 10;
export const GUIDE_CHAR_W = 6;
/** Height of the name row: plain, and at double size. */
const NAME_H = 11;
const NAME_H_BIG = 20;
const MARGIN = 8;
/** Where the words start when they sit beside the stage. */
export const GUIDE_SIDE_TEXT_X = MARGIN + GUIDE_STAGE_W + 12;

/** The tallest the stacked page gets: stage, name, six lines and the gap between paragraphs. */
const STACKED_H = GUIDE_STAGE_Y + GUIDE_STAGE_H + 5 + NAME_H + 3 + GUIDE_MAX_LINES * 2 * GUIDE_LINE_H + 3;
const SIDE_H = GUIDE_STAGE_Y + NAME_H + 3 + GUIDE_SIDE_LINES * 2 * GUIDE_LINE_H + 3;
const SIDE_W = GUIDE_SIDE_TEXT_X + GUIDE_SIDE_CHARS * GUIDE_CHAR_W + MARGIN;

export interface GuidePlan {
  /** Screen pixels for each game pixel. */
  zoom: number;
  viewW: number;
  viewH: number;
  /** True when the words sit to the right of the stage instead of under it. */
  side: boolean;
  /** Letters on a line, and lines allowed for each paragraph. */
  chars: number;
  lines: number;
  /** The name is drawn at double size when there is room. */
  bigName: boolean;
  stageX: number;
  textX: number;
  /** Top of the name row. */
  nameY: number;
  /** Top of the first line of body text. */
  bodyY: number;
}

/**
 * Chooses how to lay the page out in a window `W` by `H` screen pixels. The
 * game's usual zoom is tried first; on a short window the words move beside
 * the stage, and failing that the zoom drops until everything fits.
 */
export function planGuide(W: number, H: number): GuidePlan {
  let zoom = Math.max(1, Math.min(Math.ceil(Math.max(W / 480, H / 270)), Math.floor(W / 256)));
  for (;;) {
    const viewW = W / zoom;
    const viewH = H / zoom;
    if (viewH >= STACKED_H || zoom === 1) {
      const chars = Math.max(GUIDE_LINE_CHARS, Math.min(52, Math.floor((viewW - MARGIN * 2) / GUIDE_CHAR_W)));
      const bigName = viewH >= STACKED_H + (NAME_H_BIG - NAME_H) + 24;
      const nameY = GUIDE_STAGE_Y + GUIDE_STAGE_H + 5;
      return {
        zoom,
        viewW,
        viewH,
        side: false,
        chars,
        lines: GUIDE_MAX_LINES,
        bigName,
        stageX: Math.round((viewW - GUIDE_STAGE_W) / 2),
        textX: Math.round((viewW - chars * GUIDE_CHAR_W) / 2),
        nameY,
        bodyY: nameY + (bigName ? NAME_H_BIG : NAME_H) + 3,
      };
    }
    if (viewH >= SIDE_H && viewW >= SIDE_W) {
      const chars = Math.min(52, Math.floor((viewW - GUIDE_SIDE_TEXT_X - MARGIN) / GUIDE_CHAR_W));
      return {
        zoom,
        viewW,
        viewH,
        side: true,
        chars,
        lines: GUIDE_SIDE_LINES,
        bigName: false,
        stageX: MARGIN,
        textX: GUIDE_SIDE_TEXT_X,
        nameY: GUIDE_STAGE_Y,
        bodyY: GUIDE_STAGE_Y + NAME_H + 3,
      };
    }
    zoom--;
  }
}

/** The two paragraphs of an entry, wrapped for a plan. */
export function guideLines(entry: GuideEntry, plan: GuidePlan, touch: boolean): { what: string[]; tip: string[] } {
  return {
    what: wrapText((touch ? entry.whatTouch : undefined) ?? entry.what, plan.chars).slice(0, plan.lines),
    tip: wrapText((touch ? entry.tipTouch : undefined) ?? entry.tip, plan.chars).slice(0, plan.lines),
  };
}

/** The bottom edge of an entry's words, in game pixels from the top of the page. */
export function guideBottom(plan: GuidePlan, whatLines: number, tipLines: number): number {
  return plan.bodyY + (whatLines + tipLines) * GUIDE_LINE_H + 3;
}

/** Breaks text into lines of at most `chars` letters, at spaces. */
export function wrapText(text: string, chars: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line.length > 0 && line.length + 1 + word.length > chars) {
      lines.push(line);
      line = word;
    } else {
      line = line.length > 0 ? `${line} ${word}` : word;
    }
  }
  if (line.length > 0) lines.push(line);
  return lines;
}
