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

/** 正式游戏卡包放在最前，早期原创实验室与机制参考模板保留兼容。 */
export const builtinPacks: BannerPack[] = [
  ...gamePacks,
  labPack,
  ...referencePacks,
];

export const allBuiltinPacks: BannerPack[] = builtinPacks;

export function getBuiltinPack(id: string): BannerPack | undefined {
  return builtinPacks.find((pack) => pack.id === id);
}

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
