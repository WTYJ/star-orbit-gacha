import type { BannerPack } from '../engine/types';
import { deepClone } from './shared';
import { labPack } from './lab';
import {
  refArknightsPack,
  refMihoyoCharacterPack,
  refMihoyoWeaponPack,
  refSignalEnginePack,
  refSpark200Pack,
  referencePacks,
} from './references';
import { gamePacks } from './games';

export { gamePacks } from './games';

/** 单测夹具集合：8 款正式游戏卡包 + 原创实验室与机制参考模板（不进入生产包）。 */
export const allBuiltinPacks: BannerPack[] = [
  ...gamePacks,
  labPack,
  ...referencePacks,
];

export {
  referencePacks,
  labPack,
  deepClone,
  refMihoyoCharacterPack,
  refMihoyoWeaponPack,
  refSignalEnginePack,
  refArknightsPack,
  refSpark200Pack,
};
