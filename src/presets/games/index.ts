import '../../plugins/gameMechanics';
import type { BannerPack } from '../../engine/types';
import genshinData from './genshin.json';
import hsrData from './hsr.json';
import zzzData from './zzz.json';
import wuwaData from './wuwa.json';
import arknightsData from './arknights.json';
import endfieldData from './endfield.json';
import silverPalaceData from './silverpalace.json';
import nteData from './nte.json';

export const gamePacks: BannerPack[] = [
  arknightsData as unknown as BannerPack,
  genshinData as unknown as BannerPack,
  hsrData as unknown as BannerPack,
  wuwaData as unknown as BannerPack,
  zzzData as unknown as BannerPack,
  endfieldData as unknown as BannerPack,
  nteData as unknown as BannerPack,
  silverPalaceData as unknown as BannerPack,
];
