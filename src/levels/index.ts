import type { LevelFactory } from '../sim/level.ts';
import { buildLevel1 } from './level1.ts';
import { buildLevel2 } from './level2.ts';
import { buildLevel3 } from './level3.ts';
import { buildTestYard } from './testyard.ts';

/** The levels of the game, in order. */
export const LEVELS: LevelFactory[] = [buildLevel1, buildLevel2, buildLevel3];

/** Extra levels reachable only by name, for testing. */
export const EXTRA_LEVELS: Record<string, LevelFactory> = { test: buildTestYard };

/** The level names as shown on the title screen, in the same order. */
export const LEVEL_NAMES = ['GREENWAY', 'MOONLIT RIDGE', 'THE KEEP'] as const;
