import { Tile } from '../sim/grid.ts';
import { LevelBuilder, type Level } from '../sim/level.ts';

/**
 * Stage 1 test yard: one of everything the movement code has to get right.
 * Ground level is row 16 of an 18-row map.
 */
export function buildTestYard(): Level {
  const W = 190;
  const H = 18;
  const G = 16; // top row of the ground
  const b = new LevelBuilder(W, H);

  // 1. Flat run-up.
  b.ground(0, 27, G).spawn(3, G);
  // Steps up: 1, 2 and 3 tiles high.
  b.rect(12, G - 1, 2, 1, Tile.BLOCK);
  b.rect(16, G - 2, 2, 2, Tile.BLOCK);
  b.rect(20, G - 3, 2, 3, Tile.BLOCK);

  // 2. Gaps of 1, 2, 3 and 4 tiles.
  b.ground(29, 36, G); // after a 1-tile gap at 28
  b.ground(39, 46, G); // 2-tile gap
  b.ground(50, 57, G); // 3-tile gap
  b.ground(62, 80, G); // 4-tile gap

  // 3. Bricks to hit from below, 4 tiles above the ground.
  b.rect(65, G - 4, 5, 1, Tile.BRICK);
  b.rect(67, G - 8, 1, 1, Tile.BRICK);
  // A single floating block to test sliding around a corner.
  b.rect(74, G - 4, 1, 1, Tile.BLOCK);

  // 4. One-way platforms climbing up, then a high ledge.
  b.ground(81, 110, G);
  b.rect(84, G - 3, 4, 1, Tile.PLATFORM);
  b.rect(90, G - 6, 4, 1, Tile.PLATFORM);
  b.rect(96, G - 9, 4, 1, Tile.PLATFORM);
  b.rect(102, G - 9, 6, 1, Tile.BLOCK);

  // 5. A one-tile-high tunnel under a thick ceiling.
  b.ground(111, 135, G);
  b.rect(114, G - 5, 14, 4, Tile.BLOCK);

  // 6. Staircase up and down, with a pit between.
  b.stairs(131, G - 1, 5, 1);
  b.ground(140, 147, G);
  b.stairs(140, G - 1, 5, -1);

  // 7. Floating islands over a long pit, then the end wall.
  b.rect(150, G - 2, 3, 1, Tile.BLOCK);
  b.rect(156, G - 4, 3, 1, Tile.BLOCK);
  b.rect(162, G - 6, 3, 1, Tile.BLOCK);
  b.rect(168, G - 3, 4, 1, Tile.PLATFORM);
  b.ground(173, W - 1, G);
  b.rect(W - 4, G - 10, 2, 10, Tile.BLOCK);

  return b.build('Test Yard');
}
