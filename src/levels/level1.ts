import { Tile } from '../sim/grid.ts';
import { LevelBuilder, type Level } from '../sim/level.ts';

/**
 * Level 1, "Greenway". The first seventy tiles are a guided tour, one idea
 * at a time, so that a new player meets everything inside about ninety
 * seconds: prize blocks and the seed that makes you big, the chaser and
 * the flame gun, mining, building a bridge, the better gun, the exploder,
 * the bolt and the archer, the flower, then a tube.
 * After that the level mixes them.
 *
 * The overworld is rows 0-17 with ground at row 15. The cave sits below it,
 * in rows 22-39. Rows 18-21 are left empty so pits are open underneath.
 */
export function buildLevel1(): Level {
  const W = 172;
  const H = 40;
  const G = 15; // top row of the overworld ground
  const b = new LevelBuilder(W, H);
  b.area('Greenway', 'sky', 0, 0, W, 18).area('Coin Hollow', 'cave', 0, 22, 64, 18);
  b.dayNight().time(300);
  // Every kind of weather passes over within the first two minutes.
  // Rain builds into a storm, the sky clears for a moment, then it snows.
  // Two minutes for the lot. (No fog: it was tried and did not look good.)
  b.weather(['clear', 10], ['rain', 22], ['storm', 22], ['clear', 8], ['snow', 44], ['clear', 14]);
  const land = (x0: number, x1: number): LevelBuilder => b.ground(x0, x1, G, 17);

  // --- 1. Start: coins, a prize block, and the seed that makes you big.
  land(0, 36);
  b.spawn(3, G);
  b.hint(0, 6, 'ARROWS: MOVE   SPACE: JUMP   SHIFT: RUN');
  b.hint(7, 13, 'BIG: SMASH BRICKS WITH YOUR HEAD');
  b.scenery('fence', 0, G, 2).scenery('bush', 5, G).scenery('flowers', 12, G);
  b.coins(6, G - 2, 2);
  b.rect(8, G - 3, 1, 1, Tile.BRICK).prize(9, G - 3, 'coin', 3).rect(10, G - 3, 1, 1, Tile.BRICK);
  b.prize(11, G - 3, 'grow', 1);

  // --- 2. The chaser, alone on open ground.
  // A low step keeps it from wandering up to a player who has not moved yet.
  b.rect(14, G - 1, 1, 1, Tile.BLOCK);
  b.enemy('chaser', 17, G);
  b.hint(14, 17, 'STOMP IT, OR PRESS F TO BURN IT');
  // A beetle shares the pen: its kicked shell will bowl the chaser over.
  b.enemy('beetle', 20, G, 1);
  b.hint(18, 23, 'STOMP THE BEETLE, THEN KICK ITS SHELL');
  b.coins(16, G - 3, 2);
  b.rect(21, G - 1, 2, 1, Tile.BLOCK);

  // --- 3. The soil gate: it must be mined through.
  b.checkpoint(24, G);
  b.hint(24, 26, 'HOLD E: MINE');
  b.rect(26, G - 1, 1, 1, Tile.SOIL); // a single block to try it on
  // Glinting ore: mine it for what is buried inside. This one holds a sword.
  b.bury('sword', 27, G - 1);
  b.hint(27, 30, 'GLINTING ORE HIDES A PRIZE. DIG IT');
  b.rect(29, G - 6, 2, 6, Tile.SOIL);
  b.rect(28, G - 8, 4, 2, Tile.BLOCK); // a roof so the gate cannot be jumped
  b.prize(33, G - 4, 'blocks', 8);
  b.scenery('torch', 32, G);

  // --- 4. The gap: too wide to jump, so build a bridge.
  b.hint(32, 46, 'DOWN + Q: BUILD A BRIDGE');
  b.rect(37, G, 1, 1, Tile.CRATE); // the start of a bridge, as a clue
  land(47, 95); // gap at 37-46
  b.coins(39, G - 2, 6);
  b.checkpoint(48, G);

  // --- 5. The better gun, then the exploder guarding a wall of soil.
  b.prize(51, G - 3, 'blaster', 1);
  b.enemy('exploder', 54, G);
  b.hint(48, 55, 'IT EXPLODES! RUN, OR BLOCK ITS VIEW');
  b.rect(55, G - 6, 4, 6, Tile.SOIL);
  b.coins(56, G - 2, 2).coins(56, G - 4, 2);
  b.rect(54, G - 8, 6, 2, Tile.BLOCK);
  b.pickup('life', 58, G - 6); // an extra life, hidden in the top corner of the soil
  b.hint(56, 61, 'C: CRAFT. POWDER + CRATE MAKES TNT');
  b.scenery('bush', 60, G);

  // --- 6. The bolt, then the archer on a ledge, with soil for cover.
  b.prize(62, G - 3, 'bolt', 1);
  b.rect(64, G - 1, 2, 1, Tile.SOIL);
  b.hint(62, 67, 'BLOCKS STOP ARROWS');
  b.rect(69, G - 3, 2, 3, Tile.BLOCK);
  b.enemy('archer', 69, G - 3);
  b.coins(66, G - 3, 2);
  b.prize(72, G - 3, 'flower', 1);

  // --- 7. Tubes. The second leads down to the coin cave.
  b.pipe('tube-a', 74, G, 2);
  b.coins(74, G - 4, 2);
  b.pipe('tube-down', 79, G, 3, 'down', 'cave-in');
  b.hint(77, 82, 'DOWN: ENTER THE TUBE');
  b.enemy('chaser', 84, G, 1);
  b.rect(87, G - 1, 2, 1, Tile.SPIKE);
  b.hint(85, 89, 'SPIKES HURT. JUMP OVER THEM');
  b.pipe('tube-back', 90, G, 2);
  b.scenery('flowers', 93, G);

  // --- 8. A moving platform over a pit.
  // The platform comes right up to the ledge, so it can be stepped onto.
  b.mover(96, G, 102, G, 3, 300);
  b.coins(99, G - 3, 3);
  land(108, W - 1); // pit at 96-107
  b.rect(96, 17, 12, 1, Tile.LAVA); // with lava at the bottom
  b.checkpoint(110, G);
  // More ore, with bombs in it, just before a hill of stone to try them on.
  b.bury('bombs', 111, G - 1);
  b.hint(109, 112, 'B: THROW A BOMB. IT BREAKS STONE');

  // --- 9. Everything together.
  b.prize(113, G - 3, 'flower', 1);
  b.enemy('chaser', 117, G);
  b.rect(120, G - 4, 6, 4, Tile.SOIL);
  b.rect(122, G - 2, 2, 2, Tile.STONE);
  b.rect(123, G - 4, 1, 1, Tile.TNT); // a charge left in the hill
  b.hint(113, 119, 'SHOOT TNT TO SET IT OFF');
  b.coins(121, G - 3).coins(124, G - 3).coins(120, G - 6, 6);
  b.enemy('exploder', 129, G);
  b.rect(131, G - 1, 1, 1, Tile.SOIL);
  b.rect(133, G - 5, 3, 1, Tile.PLATFORM);
  b.enemy('archer', 134, G - 5);
  b.coins(133, G - 6, 3);
  b.scenery('bush', 138, G).scenery('torch', 144, G);
  // The clever one guards the way to the flag.
  b.enemy('stalker', 141, G);
  b.hint(136, 144, 'A STALKER. IT DODGES. CATCH IT BUSY');

  // --- 10. The last climb and the flag.
  b.stairs(146, G - 1, 6, 1);
  b.rect(152, G - 6, 1, 6, Tile.BLOCK);
  b.coins(147, G - 4).coins(149, G - 6).coins(151, G - 8);
  b.flag(160, G, 9);
  b.scenery('bush', 162, G).scenery('fence', 168, G, 3); // the lodge stands at 164-166

  // --- The coin cave.
  const C_TOP = 22;
  const C_FLOOR = 37;
  b.ground(0, 63, C_TOP, C_TOP + 1); // ceiling
  b.ground(0, 63, C_FLOOR, H - 1); // floor
  b.ground(0, 1, C_TOP, H - 1).ground(62, 63, C_TOP, H - 1); // walls
  b.pipe('cave-in', 4, C_FLOOR, 2);
  b.coins(9, C_FLOOR - 2, 6);
  b.rect(17, C_FLOOR - 3, 6, 1, Tile.BRICK);
  b.coins(17, C_FLOOR - 4, 6);
  b.prize(20, C_FLOOR - 7, 'coin', 5);
  // A soil bank with coins buried in it.
  b.rect(27, C_FLOOR - 5, 9, 5, Tile.SOIL);
  b.coins(29, C_FLOOR - 4, 5).coins(29, C_FLOOR - 2, 5);
  b.rect(31, C_FLOOR - 3, 1, 1, Tile.STONE);
  b.enemy('chaser', 38, C_FLOOR);
  b.rect(40, C_FLOOR - 4, 4, 1, Tile.PLATFORM);
  b.coins(40, C_FLOOR - 5, 4);
  b.rect(46, C_FLOOR - 7, 4, 1, Tile.PLATFORM);
  b.coins(46, C_FLOOR - 8, 4);
  b.hint(48, 62, 'WALK INTO THE TUBE', 1);
  b.pipeSide('cave-exit', 54, C_FLOOR, 8, 'tube-back');
  b.rect(54, C_TOP + 2, 8, C_FLOOR - 2 - (C_TOP + 2), Tile.GROUND); // rock above the exit tube

  return b.build('Greenway');
}
