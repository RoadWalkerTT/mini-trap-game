/**
 * Central 9-Game Registry for the Tabletop Party Toybox
 */

import { createMiniTrapController } from './mini-trap-game.js';
import { createJengaController } from './jenga.js';
import { createNoahsArkController } from './noahs-ark.js';
import { createAppleTreeController } from './apple-tree.js';
import { createRhinoHeroController } from './rhino-hero.js';
import { createPirateController } from './pirate-barrel.js';
import { createCrocDentistController } from './croc-dentist.js';
import { createSpillBeansController } from './spill-beans.js';
import { createIcecoolController } from './icecool-game.js';

export const GAME_FACTORIES = [
  createMiniTrapController,
  createJengaController,
  createNoahsArkController,
  createAppleTreeController,
  createRhinoHeroController,
  createPirateController,
  createCrocDentistController,
  createSpillBeansController,
  createIcecoolController,
];

export const GAME_CATEGORIES = [
  { id: 'all', label: '全部 9 款' },
  { id: 'balance', label: '1. 抽積木／物理平衡' },
  { id: 'trigger', label: '2. 輪流觸發機關' },
  { id: 'flick', label: '3. 企鵝主題／手指彈射' },
];
