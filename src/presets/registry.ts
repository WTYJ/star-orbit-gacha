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
  thumbUrl?: string;
  thumbFit?: ImageFitMode;
}

export const GAME_MANIFEST: PackSummary[] = [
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
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/_pic_source_/eyYArnjrRwy7vgUy9DmH_YdO4lCoP0j.png',
    thumbFit: 'contain',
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
    thumbUrl: 'https://prod-alicdn-community.kurobbs.com/forum/fa19c106897c4bf685ba85db340be39220261126.png',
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
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/hkrpg/898b3495eff38a8a3725a413173aa637_1329813355573936667.png',
    thumbFit: 'cover-right',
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
    thumbUrl: 'https://operation-webstatic.mihoyo.com/gacha_info/nap/590d4fd7be8999b19faa15c0d398c2ad_6188506687855431027.png',
    thumbFit: 'contain',
  },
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
    thumbUrl: 'https://web.hycdn.cn/arknights/game/assets/char/portrait/char_4212_nasti.png',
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
    thumbUrl: 'https://assets.fz.wiki/ed558e5d74bb2b1d/b7beacdc461dfe56.png',
    thumbFit: 'contain',
  },
];

export const TEMPLATE_MANIFEST: PackSummary[] = [
  {
    id: 'lab-arcadia',
    title: '星港观测站 · 原创机制实验室',
    shortTitle: '星港实验室',
    gameLabel: '原创虚构 · 开箱即用',
    kind: 'original',
    themeColor: '#63d8ff',
    poolCount: 5,
    defaultPoolId: 'lab-up-frost',
  },
  {
    id: 'ref-mihoyo-character',
    title: '角色活动祈愿 / 角色跃迁机制参考',
    shortTitle: '米系角色池参考',
    gameLabel: '机制参考 · 捕获明光模板',
    kind: 'mechanism-reference',
    themeColor: '#6cdcff',
    poolCount: 2,
    defaultPoolId: 'ref-char-a',
  },
  {
    id: 'ref-mihoyo-weapon',
    title: '双 UP 武器定轨结构参考（神铸赋形）',
    shortTitle: '双 UP 定轨参考',
    gameLabel: '机制参考 · 武器定轨模板',
    kind: 'mechanism-reference',
    themeColor: '#f5c451',
    poolCount: 1,
    defaultPoolId: 'gw-pool',
  },
  {
    id: 'ref-signal-engine',
    title: '75% 单 UP 音擎 / 光锥结构参考',
    shortTitle: '75% 单 UP 参考',
    gameLabel: '机制参考 · S/A/B 标签示例',
    kind: 'mechanism-reference',
    themeColor: '#c4f178',
    poolCount: 2,
    defaultPoolId: 'zs-engine-a',
  },
  {
    id: 'ref-ak-limited',
    title: '阶梯软保底 · 权值 UP · 当期契约井参考',
    shortTitle: '阶梯软保底+井参考',
    gameLabel: '机制参考 · 明日方舟公开规则结构',
    kind: 'mechanism-reference',
    themeColor: '#ff9f68',
    poolCount: 2,
    defaultPoolId: 'ak-limited-now',
  },
  {
    id: 'ref-spark-200',
    title: '无硬保底 3% + 200 点当期井结构参考',
    shortTitle: '200 井日系参考',
    gameLabel: '井机制参考 · 蔚蓝档案结构',
    kind: 'mechanism-reference',
    themeColor: '#77d9ff',
    poolCount: 1,
    defaultPoolId: 'ba-pool',
  },
];

export const BUILTIN_MANIFEST: PackSummary[] = [...GAME_MANIFEST, ...TEMPLATE_MANIFEST];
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
  'game-genshin': async () => (await import('./games/genshin.json')).default as unknown as BannerPack,
  'game-wuwa': async () => (await import('./games/wuwa.json')).default as unknown as BannerPack,
  'game-hsr': async () => (await import('./games/hsr.json')).default as unknown as BannerPack,
  'game-zzz': async () => (await import('./games/zzz.json')).default as unknown as BannerPack,
  'game-arknights': async () => (await import('./games/arknights.json')).default as unknown as BannerPack,
  'game-endfield': async () => (await import('./games/endfield.json')).default as unknown as BannerPack,
  'lab-arcadia': async () => (await import('./lab')).labPack,
  'ref-mihoyo-character': async () => (await import('./references')).refMihoyoCharacterPack,
  'ref-mihoyo-weapon': async () => (await import('./references')).refMihoyoWeaponPack,
  'ref-signal-engine': async () => (await import('./references')).refSignalEnginePack,
  'ref-ak-limited': async () => (await import('./references')).refArknightsPack,
  'ref-spark-200': async () => (await import('./references')).refSpark200Pack,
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
