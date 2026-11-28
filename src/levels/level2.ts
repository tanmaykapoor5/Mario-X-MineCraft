import { Tile } from '../sim/grid.ts';
import { LevelBuilder, type Level } from '../sim/level.ts';

/**
 * Level 2, "Moonlit Ridge". The same tools as Level 1, now used under
 * pressure: cover from archers, an exploder that can open a stone gate,
 * a vault below, and a climb up two terraces.
 *
 * The overworld is rows 0-17 with ground at row 15; the vault is rows 22-39.
 *
 * A second tube on the ridge is a tunnel down to the Underdeep: a long,
 * hard expedition under the whole ridge, with treasure buried in the rock.
 * It is a detour, not a short cut: it comes back up beside where it went in.
 */
export function buildLevel2(): Level {
  const W = 200;
  const H = 40;
  const G = 15;
  const b = new LevelBuilder(W, H);
  // The Underdeep fills the rest of the lower rows, to the right of the vault.
  const X0 = 48;
  const DW = 152;
  const D_TOP = 22;
  const D_F = 37; // its floor
  const dx = (x: number): number => X0 + x;
  b.area('Moonlit Ridge', 'night', 0, 0, W, 18).area('Deep Vault', 'cave', 0, 22, 44, 18).area('The Underdeep', 'cave', X0, D_TOP, DW, 18);
  b.time(480); // long enough for the expedition as well as the ridge
  b.weather(['clear', 6], ['snow', 34], ['clear', 8], ['rain', 20], ['storm', 26], ['clear', 10], ['snow', 26]);
  const land = (x0: number, x1: number): LevelBuilder => b.ground(x0, x1, G, 17);

  // --- 1. A stone wall for cover, and an archer beyond it.
  land(0, 25);
  b.spawn(3, G);
  b.scenery('fence', 5, G, 3).scenery('bush', 9, G).scenery('torch', 12, G);
  b.coins(6, G - 2, 3);
  b.prize(7, G - 3, 'grow', 1);
  b.prize(10, G - 4, 'blocks', 6);
  b.rect(14, G - 3, 2, 3, Tile.STONE);
  b.hint(8, 16, 'THE WALL IS COVER. PICK YOUR MOMENT');
  b.rect(21, G - 2, 2, 2, Tile.BLOCK);
  b.enemy('archer', 21, G - 2);
  b.coins(18, G - 3, 2);

  // --- 2. A pit, then chasers on open ground.
  land(30, 60); // pit at 26-29
  b.rect(26, 17, 4, 1, Tile.LAVA);
  b.coins(26, G - 4, 4);
  b.scenery('bush', 31, G).scenery('flowers', 33, G, 2);
  b.rect(33, G - 3, 2, 1, Tile.BRICK).prize(35, G - 3, 'flower', 1).rect(36, G - 3, 2, 1, Tile.BRICK);
  b.enemy('chaser', 37, G).enemy('chaser', 41, G);
  b.coins(39, G - 2, 3);

  // --- 3. The stone gate. Mining it is slow; a blast is quick.
  b.checkpoint(44, G);
  b.enemy('exploder', 47, G, 1);
  b.hint(43, 50, 'A BLAST BREAKS STONE. LURE IT CLOSE');
  b.rect(50, G - 5, 2, 5, Tile.STONE);
  b.rect(49, G - 7, 4, 2, Tile.BLOCK);
  b.coins(54, G - 2, 3);
  b.enemy('beetle', 57, G);
  b.scenery('torch', 56, G);

  // --- 4. A wide pit: one platform, one island.
  b.mover(61, G, 66, G, 3, 300);
  b.rect(70, G, 3, 1, Tile.BLOCK);
  b.coins(63, G - 3, 2).coins(70, G - 2, 3);
  land(75, 141); // pit at 61-74
  b.checkpoint(77, G);

  // --- 5. Tubes. The second leads down to the vault.
  b.pipe('ridge-a', 80, G, 2);
  b.enemy('chaser', 83, G, 1);
  b.pipe('ridge-down', 86, G, 3, 'down', 'vault-in');
  b.hint(84, 89, 'DOWN: ENTER THE TUBE');
  b.rect(93, G - 1, 2, 1, Tile.SOIL);
  b.rect(96, G - 3, 3, 1, Tile.PLATFORM);
  b.rect(96, G - 6, 3, 1, Tile.PLATFORM);
  b.enemy('archer', 97, G - 6);
  b.coins(96, G - 4, 3);
  b.pipe('ridge-back', 104, G, 2);
  b.scenery('bush', 101, G);
  // The tunnel to the Underdeep, and the tube that brings you back up.
  b.pipe('deep-down', 108, G, 2, 'down', 'deep-in');
  b.hint(105, 111, 'TUNNEL TO THE UNDERDEEP. PRESS DOWN');
  b.pipe('deep-up', 112, G, 2);

  // --- 6. The climb: two terraces, each three tiles up.
  b.rect(114, G - 3, 12, 3, Tile.GROUND);
  b.rect(126, G - 6, 11, 6, Tile.GROUND);
  b.coins(110, G - 2, 2);
  b.enemy('chaser', 118, G - 3).enemy('exploder', 122, G - 3);
  b.rect(124, G - 4, 1, 1, Tile.SPIKE);
  b.prize(120, G - 6, 'bolt', 1);
  b.coins(128, G - 8, 3);
  b.enemy('archer', 133, G - 6);
  b.scenery('torch', 115, G - 3).scenery('torch', 127, G - 6);
  // (The Underdeep's own checkpoint is declared here because checkpoints only
  // advance in the order they are listed: it comes after the one at 77 and
  // before the one at 139, as it does on the way through.)
  b.checkpoint(dx(72), D_F);
  // Where the way out of the Underdeep surfaces, on the first terrace.
  b.checkpoint(116, G - 3);
  b.checkpoint(139, G);

  // --- 7. The last run: all three, then the flag.
  land(146, W - 1); // pit at 142-145
  b.coins(142, G - 4, 4);
  b.enemy('chaser', 151, G).enemy('chaser', 155, G).enemy('beetle', 148, G, 1);
  b.rect(158, G - 1, 1, 1, Tile.SOIL).rect(159, G - 2, 1, 2, Tile.SOIL);
  b.prize(153, G - 4, 'coin', 4);
  b.enemy('exploder', 163, G);
  b.rect(166, G - 4, 4, 1, Tile.BRICK);
  b.enemy('archer', 168, G - 4);
  b.coins(171, G - 2, 3);
  b.stairs(176, G - 1, 6, 1);
  b.rect(182, G - 6, 1, 6, Tile.BLOCK);
  b.flag(189, G, 9);
  b.scenery('bush', 191, G).scenery('fence', 197, G, 3); // the lodge stands at 193-195

  // --- The vault.
  const TOP = 22;
  const FLOOR = 37;
  b.ground(0, 43, TOP, TOP + 1).ground(0, 43, FLOOR, H - 1);
  b.ground(0, 1, TOP, H - 1).ground(42, 43, TOP, H - 1);
  b.pipe('vault-in', 4, FLOOR, 2);
  b.coins(8, FLOOR - 2, 5);
  b.rect(11, FLOOR - 3, 5, 1, Tile.BRICK);
  b.prize(13, FLOOR - 6, 'blaster', 1);
  b.coins(11, FLOOR - 4, 5);
  b.enemy('chaser', 20, FLOOR);
  b.rect(22, FLOOR - 4, 6, 4, Tile.SOIL);
  b.coins(23, FLOOR - 3, 4).coins(23, FLOOR - 1, 4);
  b.rect(24, FLOOR - 2, 2, 1, Tile.STONE);
  b.pickup('life', 27, FLOOR - 4); // hidden in the corner of the soil
  b.prize(30, FLOOR - 3, 'flower', 1);
  b.hint(30, 41, 'WALK INTO THE TUBE', 1);
  b.pipeSide('vault-exit', 35, FLOOR, 7, 'ridge-back');
  b.rect(35, TOP + 2, 7, FLOOR - 2 - (TOP + 2), Tile.GROUND);

  // --- The Underdeep. Columns below are counted from its left wall.
  b.ground(X0, X0 + DW - 1, D_TOP, D_TOP + 1); // roof
  b.ground(X0, X0 + 1, D_TOP, H - 1).ground(X0 + DW - 2, X0 + DW - 1, D_TOP, H - 1); // end walls
  const deep = (x0: number, x1: number): LevelBuilder => b.ground(dx(x0), dx(x1), D_F, H - 1);
  const U = 2; // its number among the areas, for tips

  // A. The way in, and ore with a sword in it.
  deep(2, 39);
  b.pipe('deep-in', dx(3), D_F, 2);
  b.hint(dx(2), dx(7), 'THE COMPASS POINTS TO BURIED TREASURE', U);
  b.scenery('torch', dx(6), D_F).scenery('torch', dx(13), D_F);
  b.bury('sword', dx(10), D_F - 1);
  b.hint(dx(8), dx(13), 'GLINTING ORE HIDES A PRIZE. DIG IT', U);

  // B. The first stalker, on open ground, and ore with bombs.
  b.coins(dx(16), D_F - 2, 4);
  b.enemy('stalker', dx(23), D_F);
  b.hint(dx(14), dx(26), 'A STALKER. IT DODGES. CATCH IT BUSY', U);
  b.bury('bombs', dx(29), D_F - 1);

  // C. A curtain of stone under steel. Treasure is buried in it, overhead.
  b.rect(dx(32), D_F - 6, 3, 6, Tile.STONE);
  b.rect(dx(32), D_TOP + 2, 3, D_F - 6 - (D_TOP + 2), Tile.BLOCK);
  b.bury('treasure', dx(33), D_F - 4, Tile.STONE);
  b.hint(dx(27), dx(34), 'B: THROW A BOMB. IT BREAKS STONE', U);
  b.scenery('torch', dx(37), D_F);

  // D. Lava: two pits to jump, then a lake with a ferry and an island.
  deep(43, 45); // pit at 40-42
  deep(49, 52); // pit at 46-48
  b.rect(dx(40), H - 1, 3, 1, Tile.LAVA).rect(dx(46), H - 1, 3, 1, Tile.LAVA).rect(dx(53), H - 1, 14, 1, Tile.LAVA);
  b.coins(dx(40), D_F - 3, 3).coins(dx(46), D_F - 3, 3);
  b.mover(dx(53), D_F, dx(58), D_F, 3, 300);
  b.rect(dx(62), D_F, 3, 1, Tile.BLOCK);
  b.bury('treasure', dx(63), D_F - 1, Tile.STONE); // the lone stone on the island
  deep(67, DW - 3); // the lake is 53-66
  // (No archer watches the lake: one arrow on that island means the lava.)
  b.rect(dx(69), D_F - 4, 3, 1, Tile.PLATFORM);
  b.coins(dx(69), D_F - 5, 3);

  // E. A gallery of spikes, with an exploder in it.
  b.scenery('torch', dx(74), D_F);
  b.rect(dx(77), D_F - 1, 1, 1, Tile.SPIKE).rect(dx(80), D_F - 1, 2, 1, Tile.SPIKE).rect(dx(85), D_F - 1, 1, 1, Tile.SPIKE);
  b.coins(dx(77), D_F - 4).coins(dx(80), D_F - 4, 2).coins(dx(85), D_F - 4);
  b.enemy('exploder', dx(83), D_F);

  // F. The dig: solid rock, with a soft seam along the floor to tunnel through.
  b.rect(dx(88), D_TOP + 2, 10, D_F - (D_TOP + 2), Tile.STONE);
  b.rect(dx(88), D_F - 2, 10, 2, Tile.SOIL);
  b.bury('flower', dx(90), D_F - 3);
  b.bury('treasure', dx(93), D_F - 4, Tile.STONE);
  b.bury('blaster', dx(95), D_F - 3);
  b.hint(dx(86), dx(97), 'DIG THROUGH. THE ROCK ABOVE HOLDS MORE', U);

  // G. The den: two stalkers and a zombie, and treasure up on a ledge.
  b.scenery('torch', dx(100), D_F).scenery('torch', dx(122), D_F);
  b.enemy('stalker', dx(105), D_F).enemy('chaser', dx(111), D_F).enemy('stalker', dx(118), D_F);
  b.rect(dx(110), D_F - 4, 5, 1, Tile.PLATFORM);
  b.bury('treasure', dx(112), D_F - 5, Tile.STONE);
  b.coins(dx(110), D_F - 6, 2).coins(dx(113), D_F - 6, 2);

  // H. The hoard, behind a stone door, and the way out.
  b.rect(dx(126), D_F - 5, 2, 5, Tile.STONE);
  b.rect(dx(126), D_TOP + 2, 2, D_F - 5 - (D_TOP + 2), Tile.BLOCK);
  b.pickup('treasure', dx(134), D_F - 1);
  b.coins(dx(129), D_F - 2, 4).coins(dx(136), D_F - 2, 4).coins(dx(129), D_F - 4, 11);
  b.scenery('torch', dx(131), D_F).scenery('torch', dx(138), D_F);
  b.hint(dx(128), dx(141), 'THE HOARD. WALK INTO THE TUBE TO LEAVE', U);
  b.pipeSide('deep-exit', dx(143), D_F, 7, 'deep-up');
  b.rect(dx(143), D_TOP + 2, 7, D_F - 2 - (D_TOP + 2), Tile.GROUND);

  return b.build('Moonlit Ridge');
}
