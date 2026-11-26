import { Tile } from '../sim/grid.ts';
import { LevelBuilder, type Level } from '../sim/level.ts';

/**
 * Level 3, "The Keep". A short approach that asks for everything learned so
 * far, then the Warden's hall. The hall floor is two tiles below the
 * approach, so the Warden cannot follow the player back out.
 */
export function buildLevel3(): Level {
  const W = 104;
  const H = 18;
  const UP = 13; // ground of the approach
  const G = 15; // floor of the hall and beyond
  const b = new LevelBuilder(W, H);
  b.area('The Keep', 'keep', 0, 0, W, H);
  b.time(300);

  // --- The approach.
  b.ground(0, 46, UP, H - 1);
  b.spawn(3, UP);
  b.scenery('torch', 6, UP).scenery('banner', 9, UP - 5).scenery('torch', 12, UP);
  b.coins(7, UP - 3, 3);
  // A lava pit to jump, and a beetle beyond it.
  b.rect(8, UP, 3, 1, Tile.EMPTY).rect(8, UP + 1, 3, 1, Tile.LAVA);
  b.enemy('beetle', 13, UP);
  // The first mob stands far enough off that it only wakes once the player moves.
  b.rect(15, UP - 2, 2, 2, Tile.SOIL);
  b.enemy('chaser', 19, UP);
  b.rect(23, UP - 2, 2, 2, Tile.BLOCK);
  b.enemy('archer', 23, UP - 2);
  b.coins(20, UP - 4, 2);
  // A brick wall under a steel roof: mine it, or let the exploder do it.
  b.enemy('exploder', 27, UP, 1);
  b.rect(30, UP - 4, 2, 4, Tile.BRICK);
  b.rect(29, UP - 6, 4, 2, Tile.BLOCK);
  b.pickup('life', 31, UP - 4); // hidden in the brick wall
  b.scenery('torch', 34, UP).scenery('banner', 36, UP - 5);
  b.prize(33, UP - 3, 'grow', 1);
  b.prize(35, UP - 3, 'flower', 1);
  b.checkpoint(38, UP);
  b.prize(41, UP - 3, 'blaster', 1).prize(43, UP - 4, 'blocks', 6);
  b.rect(44, UP - 1, 1, 1, Tile.SPIKE);
  b.hint(39, 46, 'TAKE THE INFERNO GUN. AIM FOR ITS HEAD');

  // --- The hall.
  b.ground(47, W - 1, G, H - 1);
  b.rect(46, 0, 1, UP - 3, Tile.BLOCK); // wall above the way in
  b.rect(52, G - 3, 3, 1, Tile.PLATFORM);
  b.rect(60, G - 4, 3, 1, Tile.PLATFORM);
  b.rect(68, G - 3, 3, 1, Tile.PLATFORM);
  b.prize(57, G - 3, 'flower', 1);
  b.scenery('torch', 50, G).scenery('torch', 58, G).scenery('torch', 66, G).scenery('torch', 73, G);
  b.scenery('banner', 55, G - 8).scenery('banner', 64, G - 8).scenery('banner', 71, G - 8);
  b.enemy('boss', 65, G);
  b.rect(76, 0, 1, G - 9, Tile.BLOCK); // wall above the gate
  b.gate(76, G - 9, 1, 9);

  // --- Beyond the gate.
  b.coins(79, G - 2, 5);
  b.scenery('torch', 80, G).scenery('banner', 84, G - 6).scenery('torch', 98, G); // the lodge stands at 94-96
  b.flag(90, G, 9);

  return b.build('The Keep');
}
