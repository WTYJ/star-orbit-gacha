import type { BannerConfig, BannerPack, ItemDef } from '../engine/types';
import { item, starRewardRules, UPDATED_AT } from './shared';

const FIVE_NAMES = [
  '霜冕·昭宁',
  '赤潮·凛锋',
  '青梧·听澜',
  '星炬·维塔',
  '夜弦·弥娅',
  '云枢·鹤归',
  '琥珀·洛可',
  '远岫·苍术',
];
const FOUR_NAMES = [
  '砂糖橘·珂珂',
  '银盏·白露',
  '电弧·齐格',
  '折纸·千寻',
  '流萤·诺拉',
  '松风·砚青',
  '晚钟·米娅',
  '白昼·塔拉',
  '黑曜·砾',
  '海盐·苏打',
  '星港观测员·零',
];
const THREE_NAMES = ['短刃·微光', '重剑·晨铁', '长枪·雨幕', '弓·青羽', '法器·星尘', '机枪·脉冲', '环刃·回响', '手炮·余烬'];

const WEAPON_FIVE = [
  item('lab-w-1', '弦月·终焉之诗', 5, 'weapon', '武器', { accent: '#f5c451' }),
  item('lab-w-2', '断潮·星海之刃', 5, 'weapon', '武器', { accent: '#f5c451' }),
  ...Array.from({ length: 10 }, (_, i) =>
    item(`lab-w-off-${i + 1}`, `常驻武器·${['晨曦', '远风', '孤高', '霜叶', '雷鸣'][i % 5]}${i + 1}`, 5, 'weapon', '武器'),
  ),
];
const WEAPON_FOUR = [
  item('lab-fw-1', '纸伞·流光', 4, 'weapon', '武器'),
  item('lab-fw-2', '猎弓·飞萤', 4, 'weapon', '武器'),
  item('lab-fw-3', '法典·潮汐', 4, 'weapon', '武器'),
  ...Array.from({ length: 10 }, (_, i) =>
    item(`lab-fw-off-${i + 1}`, `四星武器·棱镜 ${i + 1}`, 4, 'weapon', '武器'),
  ),
];

const baseItems: ItemDef[] = [
  ...FIVE_NAMES.map((name, i) => item(`lab-c5-${i + 1}`, name, 5, 'character', '角色', { limited: i < 2 })),
  ...FOUR_NAMES.map((name, i) => item(`lab-c4-${i + 1}`, name, 4, 'character', '角色')),
  ...THREE_NAMES.map((name, i) => item(`lab-w3-${i + 1}`, name, 3, 'weapon', '武器')),
  ...WEAPON_FIVE,
  ...WEAPON_FOUR,
];

const commonNotes = [
  '本卡包所有角色、武器名称与世界观均为原创占位，不对应任何已上线游戏。',
  '软保底参数是可编辑的演示假设，不是官方公开参数；在「规则工作台」可直接修改或关闭。',
];

function rolePool(
  id: string,
  name: string,
  subtitle: string,
  accent: string,
  up5: string,
  up4: string[],
  secondUp5: string,
): BannerConfig {
  return {
    id,
    name,
    subtitle,
    tagline: '双池并行 · 共享抽数与大保底',
    poolCategory: 'limited',
    pullActionLabel: '观测',
    accent,
    rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
    carryGroup: 'lab-limited-role',
    itemIds: [
      up5,
      secondUp5,
      ...FIVE_NAMES.map((_, i) => `lab-c5-${i + 1}`).filter((x) => x !== up5 && x !== secondUp5),
      ...up4,
      ...FOUR_NAMES.map((_, i) => `lab-c4-${i + 1}`).filter((x) => !up4.includes(`lab-c4-${Number(x.split('-').pop())}`)),
      ...THREE_NAMES.map((_, i) => `lab-w3-${i + 1}`),
    ],
    baseRates: { '5': 0.006, '4': 0.051, '3': 0.943 },
    pityRules: [
      { rarity: 5, hardLimit: 90, softStartAt: 74, softStep: 0.06 },
      { rarity: 4, hardLimit: 10 },
    ],
    featuredRules: [
      { rarity: 5, upItemIds: [up5], chance: 0.5, guaranteeEnabled: true },
      { rarity: 4, upItemIds: up4, chance: 0.5, guaranteeEnabled: true },
    ],
    cost: { single: { ticket: 1 }, ten: { ticket: 10 } },
    rewardRules: starRewardRules(),
    notes: commonNotes,
  };
}

export const labPack: BannerPack = {
  id: 'lab-arcadia',
  title: '星港观测站 · 原创机制实验室',
  shortTitle: '星港实验室',
  gameLabel: '原创虚构 · 开箱即用',
  kind: 'original',
  description:
    '默认工作台：包含两个共享保底的限定角色池、双 UP 定轨武器池、独立常驻池与折扣新手池。先用原创示例把规则玩明白，再套入具体游戏。',
  assumptionNote: '全部卡池参数均可修改；软保底与副产物规则为演示用原创配置。',
  updatedAt: UPDATED_AT,
  themeColor: '#63d8ff',
  sources: [
    {
      title: '框架机制调研总览（本地文档 docs/RESEARCH.md）',
      url: 'https://ys.mihoyo.com/main/news/public',
      kind: 'note',
      note: '原创卡包不声称对应任何游戏的官方参数；机制分类参考各厂商官方公示，详见「调研与架构」页。',
    },
  ],
  currencies: [
    { id: 'crystal', name: '星晶', symbol: '◆', color: '#6ee7f9', description: '可按 160:1 兑换限定观测券或常驻观测券' },
    { id: 'ticket', name: '限定观测券', symbol: '✦', color: '#f6c86e' },
    { id: 'standardTicket', name: '常驻观测券', symbol: '✧', color: '#9cb4ff' },
    { id: 'stardust', name: '星尘', symbol: '✺', color: '#c4b5fd' },
  ],
  initialWallet: { crystal: 64000, ticket: 30, standardTicket: 80, stardust: 0 },
  exchangeRules: [
    { id: 'lab-crystal-ticket', from: 'crystal', to: 'ticket', fromAmount: 160, toAmount: 1, label: '160 星晶 → 1 限定观测券' },
    { id: 'lab-crystal-standard', from: 'crystal', to: 'standardTicket', fromAmount: 160, toAmount: 1, label: '160 星晶 → 1 常驻观测券' },
  ],
  pricing: { currencyId: 'crystal', perPull: 160 },
  items: baseItems,
  defaultPoolId: 'lab-up-frost',
  pools: [
    rolePool(
      'lab-up-frost',
      '霜星来信',
      '5★ UP：霜冕·昭宁（原创）',
      '#69dcff',
      'lab-c5-1',
      ['lab-c4-1', 'lab-c4-2', 'lab-c4-3'],
      'lab-c5-2',
    ),
    rolePool(
      'lab-up-ember',
      '赤潮回响',
      '5★ UP：赤潮·凛锋（原创）',
      '#ff8a76',
      'lab-c5-2',
      ['lab-c4-4', 'lab-c4-5', 'lab-c4-6'],
      'lab-c5-1',
    ),
    {
      id: 'lab-weapon',
      name: '双星铸礼',
      subtitle: '双 5★ UP · 神铸定轨 · 命定值上限 1',
      tagline: '定轨与命定值只绑定本武器池',
      poolCategory: 'weapon',
      pullActionLabel: '观测',
      accent: '#f5c451',
      rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
      carryGroup: 'lab-weapon-event',
      itemIds: [...WEAPON_FIVE.map((i) => i.id), ...WEAPON_FOUR.map((i) => i.id), ...baseItems.filter((i) => i.rarity === 3).map((i) => i.id)],
      baseRates: { '5': 0.007, '4': 0.06, '3': 0.933 },
      pityRules: [
        { rarity: 5, hardLimit: 80, softStartAt: 63, softStep: 0.07 },
        { rarity: 4, hardLimit: 10 },
      ],
      featuredRules: [
        { rarity: 5, upItemIds: ['lab-w-1', 'lab-w-2'], chance: 0.75, guaranteeEnabled: true },
        { rarity: 4, upItemIds: WEAPON_FOUR.slice(0, 3).map((i) => i.id), chance: 0.75, guaranteeEnabled: true },
      ],
      fate: { rarity: 5, maxPoints: 1 },
      cost: { single: { ticket: 1 }, ten: { ticket: 10 } },
      rewardRules: starRewardRules(),
      notes: [...commonNotes, '切换定轨目标会按示例规则把命定值清零。'],
    },
    {
      id: 'lab-standard',
      name: '群星常驻',
      subtitle: '独立常驻计数 · 无限定大保底',
      tagline: '常驻券专用',
      poolCategory: 'standard',
      pullActionLabel: '观测',
      accent: '#9aa8c7',
      rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
      carryGroup: 'lab-standard',
      itemIds: [
        ...FIVE_NAMES.slice(2).map((_, i) => `lab-c5-${i + 3}`),
        ...FOUR_NAMES.map((_, i) => `lab-c4-${i + 1}`),
        ...THREE_NAMES.map((_, i) => `lab-w3-${i + 1}`),
      ],
      baseRates: { '5': 0.006, '4': 0.051, '3': 0.943 },
      pityRules: [
        { rarity: 5, hardLimit: 90, softStartAt: 74, softStep: 0.06 },
        { rarity: 4, hardLimit: 10 },
      ],
      featuredRules: [],
      cost: { single: { standardTicket: 1 }, ten: { standardTicket: 10 } },
      rewardRules: starRewardRules(),
      notes: commonNotes,
    },
    {
      id: 'lab-newbie',
      name: '启明特惠',
      subtitle: '前 5 次十连 8 折 · 50 抽内出金 · 出金即关池',
      tagline: '仅限十连 · 折扣与新手关池演示',
      poolCategory: 'newbie',
      pullActionLabel: '观测',
      accent: '#8cf0b5',
      rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
      carryGroup: 'lab-newbie',
      itemIds: [
        ...FIVE_NAMES.slice(2).map((_, i) => `lab-c5-${i + 3}`),
        ...FOUR_NAMES.map((_, i) => `lab-c4-${i + 1}`),
        ...THREE_NAMES.map((_, i) => `lab-w3-${i + 1}`),
      ],
      baseRates: { '5': 0.006, '4': 0.051, '3': 0.943 },
      pityRules: [{ rarity: 5, hardLimit: 50 }, { rarity: 4, hardLimit: 10 }],
      featuredRules: [],
      cost: { single: { standardTicket: 1 }, ten: { standardTicket: 10 } },
      tenPullDiscount: { currencyId: 'standardTicket', count: 5, costPerTen: 8, scope: 'banner' },
      lifecycle: { maxPulls: 50, closeOnRarity: 5, allowedBatchSizes: [10], finishCurrentBatchOnClose: true },
      rewardRules: starRewardRules(),
      notes: [
        '本池把多种新手常见机制组合在一起用于压测框架，不对应某一款游戏的精确新手池。',
        '模拟器默认完成当前已支付的一组十连；下一次操作前若已出 5★ 则关闭卡池。',
      ],
    },
  ],
};
