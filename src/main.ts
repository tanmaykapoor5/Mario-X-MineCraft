import * as Phaser from 'phaser';
import { HudScene } from './game/HudScene.ts';
import { PlayScene } from './game/PlayScene.ts';
import { GuideScene } from './game/GuideScene.ts';
import { WardrobeScene } from './game/WardrobeScene.ts';
import { TitleScene } from './game/TitleScene.ts';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#0b1020',
  pixelArt: true,
  roundPixels: false,
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: '100%',
    height: '100%',
  },
  fps: { smoothStep: false },
  banner: false,
  disableContextMenu: true,
  // The game makes its own sound with the Web Audio API.
  audio: { noAudio: true },
  scene: [TitleScene, GuideScene, WardrobeScene, PlayScene, HudScene],
});
