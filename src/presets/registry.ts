import '../plugins/gameMechanics';
import type { BannerPack, ImageFitMode } from '../engine/types';

export interface PackSummary {
  id: string;
  title: string;
  shortTitle: string;
  gameShortName?: string;
  gameLabel: string;
  kind: BannerPack['kind'];
  themeColor: string;
  poolCount: number;
  defaultPoolId: string;
  releaseDate?: string;
  thumbUrl?: string;
  thumbFit?: ImageFitMode;
}

export const GAME_MANIFEST: PackSummary[] = [
  {
    id: 'game-arknights',
    title: '明日方舟 · 官方规则卡包',
    shortTitle: '明日方舟',
    gameShortName: '明日方舟',
    gameLabel: '明日方舟 · 当前寻访与庆典限定模板',
    kind: 'game',
    themeColor: '#67e3ad',
    poolCount: 5,
    defaultPoolId: 'ak-std-single',
    releaseDate: '2019-05-01',
    thumbUrl: 'https://web.hycdn.cn/arknights/game/assets/char/portrait/char_4212_nasti.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-genshin',
    title: '原神 · 官方规则卡包',
    shortTitle: '原神',
    gameShortName: '原神',
    gameLabel: '原神 · 官方公示与当前卡池',
    kind: 'game',
    themeColor: '#63d8ff',
    poolCount: 4,
    defaultPoolId: 'gs-char-1',
    releaseDate: '2020-09-28',
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/_pic_source_/eyYArnjrRwy7vgUy9DmH_YdO4lCoP0j.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-hsr',
    title: '崩坏：星穹铁道 · 官方规则卡包',
    shortTitle: '崩铁',
    gameShortName: '崩铁',
    gameLabel: '崩坏：星穹铁道 · 官方公示与当前跃迁',
    kind: 'game',
    themeColor: '#f6c453',
    poolCount: 8,
    defaultPoolId: 'hsr-char-1',
    releaseDate: '2023-04-26',
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/hkrpg/898b3495eff38a8a3725a413173aa637_1329813355573936667.png',
    thumbFit: 'cover-right',
  },
  {
    id: 'game-wuwa',
    title: '鸣潮 · 官方规则卡包',
    shortTitle: '鸣潮',
    gameShortName: '鸣潮',
    gameLabel: '鸣潮 · 4.0 当期与官方公示卡池',
    kind: 'game',
    themeColor: '#67e3ad',
    poolCount: 8,
    defaultPoolId: 'ww-char-anna',
    releaseDate: '2024-05-23',
    thumbUrl: 'https://prod-alicdn-community.kurobbs.com/forum/fa19c106897c4bf685ba85db340be39220261126.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-zzz',
    title: '绝区零 · 官方规则卡包',
    shortTitle: '绝区零',
    gameShortName: '绝区零',
    gameLabel: '绝区零 · 官方公示与当前调频',
    kind: 'game',
    themeColor: '#c4f178',
    poolCount: 6,
    defaultPoolId: 'zzz-char-1',
    releaseDate: '2024-07-04',
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/nap/590d4fd7be8999b19faa15c0d398c2ad_6188506687855431027.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-endfield',
    title: '明日方舟：终末地 · 正式服规则卡包',
    shortTitle: '终末地',
    gameShortName: '终末地',
    gameLabel: '明日方舟：终末地 · 正式服多池族体系',
    kind: 'game',
    themeColor: '#f2cc00',
    poolCount: 8,
    defaultPoolId: 'ef-reforge-luoxi-1',
    releaseDate: '2026-01-22',
    thumbUrl: 'https://assets.fz.wiki/ed558e5d74bb2b1d/b7beacdc461dfe56.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-nte',
    title: '异环 · 斯卡布罗集市卡包',
    shortTitle: '异环',
    gameShortName: '异环',
    gameLabel: '异环 · 斯卡布罗集市与弧盘研募',
    kind: 'game',
    themeColor: '#ff4d7d',
    poolCount: 5,
    defaultPoolId: 'nte-limited-nanally',
    releaseDate: '2026-04-29',
    thumbUrl: 'https://patchwiki.biligame.com/images/yh/c/c3/8oir3jfn584h0zh775iql0bohfc56tt.png',
    thumbFit: 'contain',
  },
  {
    id: 'game-silverpalace',
    title: '白银之城 · 公测破幕规则卡包',
    shortTitle: '白银之城',
    gameShortName: '白银之城',
    gameLabel: '白银之城 · 1.0 公测「破幕」体系',
    kind: 'game',
    themeColor: '#93c5fd',
    poolCount: 6,
    defaultPoolId: 'sp-limited-cinderella',
    releaseDate: '2026-12-14',
    thumbUrl: 'https://patchwiki.biligame.com/images/byzc/1/17/budicy81mwbiz3p8vospkvx17cl3sgs.png',
    thumbFit: 'cover-top',
  },
];

export const BUILTIN_MANIFEST: PackSummary[] = [...GAME_MANIFEST];
export const BUILTIN_IDS = new Set(BUILTIN_MANIFEST.map((m) => m.id));

export function summarizePack(pack: BannerPack): PackSummary {
  const def = pack.pools.find((p) => p.id === pack.defaultPoolId) || pack.pools[0];
  const thumbId = def?.featuredRules[0]?.upItemIds[0] || def?.itemIds[0];
  const thumb = pack.items.find((i) => i.id === thumbId);
  return {
    id: pack.id,
    title: pack.title,
    shortTitle: pack.shortTitle,
    gameShortName: pack.gameShortName,
    gameLabel: pack.gameLabel,
    kind: pack.kind,
    themeColor: pack.themeColor,
    poolCount: pack.pools.length,
    defaultPoolId: pack.defaultPoolId,
    thumbUrl: thumb?.imageUrl,
    thumbFit: thumb?.imageFit,
  };
}

const packCache = new Map<string, BannerPack>();

const loaders: Record<string, () => Promise<BannerPack>> = {
  'game-arknights': async () => (await import('./games/arknights.json')).default as unknown as BannerPack,
  'game-genshin': async () => (await import('./games/genshin.json')).default as unknown as BannerPack,
  'game-hsr': async () => (await import('./games/hsr.json')).default as unknown as BannerPack,
  'game-wuwa': async () => (await import('./games/wuwa.json')).default as unknown as BannerPack,
  'game-zzz': async () => (await import('./games/zzz.json')).default as unknown as BannerPack,
  'game-endfield': async () => (await import('./games/endfield.json')).default as unknown as BannerPack,
  'game-nte': async () => (await import('./games/nte.json')).default as unknown as BannerPack,
  'game-silverpalace': async () => (await import('./games/silverpalace.json')).default as unknown as BannerPack,
};

export async function loadPackById(id: string, customPacks: BannerPack[]): Promise<BannerPack> {
  const custom = customPacks.find((p) => p.id === id);
  if (custom) return custom;
  const cached = packCache.get(id);
  if (cached) return cached;
  const loader = loaders[id] || loaders['game-genshin'];
  const loaded = await loader();
  packCache.set(loaded.id, loaded);
  return loaded;
}
