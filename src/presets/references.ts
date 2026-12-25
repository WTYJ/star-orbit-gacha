import type { BannerConfig, BannerPack, FeaturedRule, ItemDef, PityRule } from '../engine/types';
import { item, UPDATED_AT } from './shared';

const CHAR_UP_A = ['ref-c5-up-a', 'ref-c5-std-1', 'ref-c5-std-2', 'ref-c5-std-3', 'ref-c5-std-4', 'ref-c5-std-5', 'ref-c5-std-6', 'ref-c5-std-7'];
const CHAR_UP_B = ['ref-c5-up-b', ...CHAR_UP_A.slice(1)];
const CHAR_4_UP_A = ['ref-c4-up-a1', 'ref-c4-up-a2', 'ref-c4-up-a3'];
const CHAR_4_UP_B = ['ref-c4-up-b1', 'ref-c4-up-b2', 'ref-c4-up-b3'];
const CHAR_4_POOL = [...new Set([...CHAR_4_UP_A, ...CHAR_4_UP_B, 'ref-c4-off-1', 'ref-c4-off-2', 'ref-c4-off-3', 'ref-c4-off-4', 'ref-c4-off-5'])];
const THREE_ITEMS = Array.from({ length: 14 }, (_, i) => `ref-c3-${i + 1}`);
/** 保留确定性 3 周期保护时，使非必得 5★ 综合 UP 条件率恰为 55% 的简化随机参数（马尔可夫链精确反解）。 */
export const CR_SIMPLIFIED_RANDOM_CHANCE = 0.04212200316174691;

const refCharItems: ItemDef[] = [
  item('ref-c5-up-a', '限定五星·霜冕（占位）', 5, 'character', '角色', { limited: true, accent: '#6cdcff' }),
  item('ref-c5-up-b', '限定五星·赤潮（占位）', 5, 'character', '角色', { limited: true, accent: '#ff9078' }),
  ...Array.from({ length: 7 }, (_, i) => item(`ref-c5-std-${i + 1}`, `常驻五星·星宿 ${i + 1}（占位）`, 5)),
  ...CHAR_4_UP_A.map((id, i) => item(id, `四星 UP·青羽 ${i + 1}（占位）`, 4)),
  ...CHAR_4_UP_B.map((id, i) => item(id, `四星 UP·绯叶 ${i + 1}（占位）`, 4)),
  ...Array.from({ length: 5 }, (_, i) => item(`ref-c4-off-${i + 1}`, `四星角色·常备 ${i + 1}（占位）`, 4)),
  ...THREE_ITEMS.map((id, i) => item(id, `三星兵器·铁辉 ${i + 1}（占位）`, 3, 'weapon', '武器')),
];

function charEventPool(
  id: string,
  name: string,
  accent: string,
  up5: string,
  up4: string[],
  pluginRandomChance: number,
): BannerConfig {
  return {
    id,
    name,
    subtitle: `本期 UP：${refCharItems.find((i) => i.id === up5)?.name}`,
    tagline: '同类型卡池共享抽数与 UP 保底',
    poolCategory: 'limited',
    pullActionLabel: '祈愿',
    accent,
    rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
    carryGroup: 'ref-char-event',
    itemIds: [...(up5 === 'ref-c5-up-a' ? CHAR_UP_A : CHAR_UP_B), ...CHAR_4_POOL, ...THREE_ITEMS],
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
    plugins: [
      {
        id: 'capturing-radiance',
        enabled: true,
        scope: 'carryGroup',
        options: { rarity: 5, consecutiveDelayedCycles: 3, randomChance: pluginRandomChance },
      },
    ],
    officialReferenceRates: {
      '5': { base: 0.006, consolidated: 0.016 },
      '4': { base: 0.051, consolidated: 0.13 },
    },
    notes: [
      '官方公示：5★ 基础 0.6%、含保底综合 1.6%、至多 90 抽；基础 50% UP，歪后下一次 5★ 必为 UP。',
      '官方公示：4★ 基础 5.1%、含保底综合 13.0%、至多 10 抽为 4★ 或以上，其中 4★ 物品 50% UP、歪后下一次 4★ 必为 UP。',
      '软保底 74 起每抽 +6% 是常见社区拟合假设，并非官方公开分段。',
      '「捕获明光」官方只补充披露了 0.018% 基础概率、55% 综合 UP 占比与“连续三次在第二次出 5★ 时才获得 UP，下次必触发”的确定性规则，未展开全部中间权重公式。单靠纯 50/50 加该确定性保护，非必得综合 UP 已达 53.333%；本预设用 randomChance≈0.042122 作简化拟合，使合并确定性保护后的非必得综合 UP 精确为 55%，可在规则工作台改为 0 或顶栏关闭随机拟合。',
    ],
  };
}

export const refMihoyoCharacterPack: BannerPack = {
  id: 'ref-mihoyo-character',
  title: '角色活动祈愿 / 角色跃迁机制参考',
  shortTitle: '米系角色池参考',
  gameLabel: '机制参考 · 非官方逐字模板',
  kind: 'mechanism-reference',
  supportsRadianceFitToggle: true,
  description: '90 硬保底、10 抽次高档保底、50/50 与歪后必中、同类型双池共享计数；附「捕获明光」插件与可切换的简化概率拟合。',
  assumptionNote: '软保底分段为社区常用假设；捕获明光随机部分采用显式简化拟合，非官方完整公式。',
  updatedAt: UPDATED_AT,
  themeColor: '#6cdcff',
  sources: [
    { title: '《原神》祈愿概率公示入口', url: 'https://ys.mihoyo.com/main/news/public', kind: 'official', note: '角色活动祈愿规则以游戏内与当期公示为准' },
    { title: '抓取时角色活动祈愿官方公示 JSON 快照', url: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/cn_gf01/177c7767baf54237b6d6ccb11866b39abbda8ca0/zh-cn.json', kind: 'official', note: '2026-12-24 抓取；list.json 会随版本更新指向新池' },
    { title: '「捕获明光」机制 有问有答！', url: 'https://ys.mihoyo.com/main/news/detail/125326', kind: 'official', note: '官方补充 0.018% 基础概率、55% 综合 UP 占比及连续延迟获取保护规则' },
    { title: '《崩坏：星穹铁道》跃迁概率公示列表', url: 'https://sr.mihoyo.com/news?type=notice', kind: 'official', note: '角色活动跃迁同为 90 硬保底、50% UP、50% 歪后必中结构' },
  ],
  currencies: [
    { id: 'gem', name: '晶石（占位）', symbol: '◆', color: '#6ee7f9' },
    { id: 'ticket', name: '限定票券（占位）', symbol: '✦', color: '#f6c86e' },
    { id: 'starlight', name: '余辉副产物（占位）', symbol: '✧', color: '#d8b4fe' },
  ],
  initialWallet: { gem: 48000, ticket: 20, starlight: 0 },
  exchangeRules: [{ id: 'ref-char-ex', from: 'gem', to: 'ticket', fromAmount: 160, toAmount: 1, label: '160 晶石 → 1 限定票券' }],
  pricing: { currencyId: 'gem', perPull: 160 },
  items: refCharItems,
  defaultPoolId: 'ref-char-a',
  pools: [
    charEventPool('ref-char-a', '极夜初晓 · 机制占位 A', '#69dcff', 'ref-c5-up-a', CHAR_4_UP_A, CR_SIMPLIFIED_RANDOM_CHANCE),
    charEventPool('ref-char-b', '炽潮回响 · 机制占位 B', '#ff9078', 'ref-c5-up-b', CHAR_4_UP_B, CR_SIMPLIFIED_RANDOM_CHANCE),
  ],
};

const G_WEAPONS = [
  item('gw-up-1', '限定武器·银昼（占位）', 5, 'weapon', '武器', { limited: true, accent: '#ffd166' }),
  item('gw-up-2', '限定武器·春潮（占位）', 5, 'weapon', '武器', { limited: true, accent: '#ffd166' }),
  ...Array.from({ length: 9 }, (_, i) => item(`gw-std-${i + 1}`, `常驻五星武器 ${i + 1}（占位）`, 5, 'weapon', '武器')),
  ...Array.from({ length: 8 }, (_, i) => item(`gw-4-${i + 1}`, `四星 UP 武器 ${i + 1}（占位）`, 4, 'weapon', '武器')),
  ...Array.from({ length: 14 }, (_, i) => item(`gw-3-${i + 1}`, `三星武器 ${i + 1}（占位）`, 3, 'weapon', '武器')),
];

export const refMihoyoWeaponPack: BannerPack = {
  id: 'ref-mihoyo-weapon',
  title: '双 UP 武器定轨结构参考（神铸赋形）',
  shortTitle: '双 UP 定轨参考',
  gameLabel: '机制参考 · 原神武器池公开结构',
  kind: 'mechanism-reference',
  description: '5★ 0.7% / 80 硬保底 / 75% UP 组，两个 UP 平分；定轨命定值上限 1，非定轨 5★ 累计 1 点，满值下一把必为定轨。',
  assumptionNote: '命定值与公开基础/综合概率取自官方；软保底起始位置为假设。',
  updatedAt: UPDATED_AT,
  themeColor: '#f5c451',
  sources: [
    { title: '抓取时武器活动祈愿官方公示 JSON', url: 'https://operation-webstatic.mihoyo.com/gacha_info/hk4e/cn_gf01/c441a2e7a02ae210915c3b140c3b9054b9d14f31/zh-cn.json', kind: 'official', note: '0.7% / 80 / 75% / 4★ 6.0% / 10 / 命定值满值 1（2026-12-24 抓取）' },
    { title: '「捕获明光」机制问答（含命定值上限由 2 降至 1 说明）', url: 'https://ys.mihoyo.com/main/news/detail/125326', kind: 'official' },
  ],
  currencies: [
    { id: 'gem', name: '晶石（占位）', symbol: '◆', color: '#6ee7f9' },
    { id: 'ticket', name: '限定票券（占位）', symbol: '✦', color: '#f6c86e' },
  ],
  initialWallet: { gem: 48000, ticket: 20 },
  exchangeRules: [{ id: 'gw-ex', from: 'gem', to: 'ticket', fromAmount: 160, toAmount: 1, label: '160 晶石 → 1 票券' }],
  pricing: { currencyId: 'gem', perPull: 160 },
  items: G_WEAPONS,
  defaultPoolId: 'gw-pool',
  pools: [
    {
      id: 'gw-pool',
      name: '神铸赋形 · 双 UP 定轨占位',
      subtitle: '定轨一把 5★ UP 武器，命定值满 1 后必得',
      tagline: '更换定轨会清空当前命定值',
      poolCategory: 'weapon',
      pullActionLabel: '祈愿',
      accent: '#f5c451',
      rarityLabels: { '5': '5★', '4': '4★', '3': '3★' },
      carryGroup: 'gw-event',
      itemIds: G_WEAPONS.map((i) => i.id),
      baseRates: { '5': 0.007, '4': 0.06, '3': 0.933 },
      pityRules: [
        { rarity: 5, hardLimit: 80, softStartAt: 63, softStep: 0.07 },
        { rarity: 4, hardLimit: 10 },
      ],
      featuredRules: [
        { rarity: 5, upItemIds: ['gw-up-1', 'gw-up-2'], chance: 0.75, guaranteeEnabled: true },
        { rarity: 4, upItemIds: G_WEAPONS.filter((i) => i.rarity === 4).slice(0, 6).map((i) => i.id), chance: 0.75, guaranteeEnabled: true },
      ],
      fate: { rarity: 5, maxPoints: 1 },
      cost: { single: { ticket: 1 }, ten: { ticket: 10 } },
      officialReferenceRates: {
        '5': { base: 0.007, consolidated: 0.0185 },
        '4': { base: 0.06, consolidated: 0.145 },
      },
      notes: [
        '官方公示：5★ 基础 0.7%、综合 1.85%、至多 80 抽；75% 为本期两把 UP 之一（均分），25% 歪后下次 5★ 必为 UP 组。',
        '官方公示：定轨后非当前定轨武器获得 1 点命定值，满值（当前上限 1）后下一把 5★ 必为定轨武器；抽到定轨武器或更换/取消定轨都会清零，命定值不跨期保留。',
        '官方公示当期定轨单目标综合概率为 1.480%。',
      ],
    },
  ],
};

function buildSignalItems(): ItemDef[] {
  const list: ItemDef[] = [
    item('zs-s-1', '限定 S 音擎·蜃炎（占位）', 5, 'weapon', '音擎', { limited: true, accent: '#ffd166' }),
    item('zs-s-2', '限定 S 音擎·潮汐（占位）', 5, 'weapon', '音擎', { limited: true, accent: '#ffd166' }),
  ];
  for (let i = 1; i <= 8; i += 1) list.push(item(`zs-s-off-${i}`, `常备 S 音擎 ${i}（占位）`, 5, 'weapon', '音擎'));
  for (let i = 1; i <= 6; i += 1) list.push(item(`zs-a-up-${i}`, `A 级 UP 音擎 ${i}（占位）`, 4, 'weapon', '音擎'));
  for (let i = 1; i <= 8; i += 1) list.push(item(`zs-a-off-${i}`, `A 级音擎 ${i}（占位）`, 4, 'weapon', '音擎'));
  for (let i = 1; i <= 4; i += 1) list.push(item(`zs-a-agent-${i}`, `A 级代理人 ${i}（占位）`, 4, 'character', '代理人'));
  for (let i = 1; i <= 12; i += 1) list.push(item(`zs-b-${i}`, `B 级音擎 ${i}（占位）`, 3, 'weapon', '音擎'));
  return list;
}

function signalPool(id: string, name: string, accent: string, upId: string): BannerConfig {
  const items = buildSignalItems();
  return {
    id,
    name,
    subtitle: `S UP：${items.find((i) => i.id === upId)?.name}`,
    tagline: 'S / A / B 三档标签 · 75% 单目标 UP',
    poolCategory: 'weapon',
    pullActionLabel: '调频',
    accent,
    rarityLabels: { '5': 'S级', '4': 'A级', '3': 'B级' },
    carryGroup: 'ref-signal-engine',
    itemIds: [
      ...items.filter((i) => i.rarity === 5).map((i) => i.id),
      ...items.filter((i) => i.rarity === 4).map((i) => i.id),
      ...items.filter((i) => i.rarity === 3).map((i) => i.id),
    ],
    baseRates: { '5': 0.01, '4': 0.15, '3': 0.84 },
    pityRules: [{ rarity: 5, hardLimit: 80 }, { rarity: 4, hardLimit: 10 }],
    featuredRules: [
      { rarity: 5, upItemIds: [upId], chance: 0.75, guaranteeEnabled: true },
      { rarity: 4, upItemIds: ['zs-a-up-1', 'zs-a-up-2'], chance: 0.75, guaranteeEnabled: true },
    ],
    cost: { single: { tape: 1 }, ten: { tape: 10 } },
    officialReferenceRates: {
      '5': { base: 0.01, consolidated: 0.02 },
      '4': { base: 0.15, consolidated: 0.18 },
    },
    notes: [
      '参考绝区零音擎频段官方公示：S 基础 1.0%、综合 2.0%、至多 80 抽；S 为单 UP 75%，歪后下次 S 必为 UP；本期 UP 综合概率 1.6%。',
      'A 级信号基础 15.0%、综合 18.0%、至多 10 抽 A 或 S；A 级物品 75% 为 UP 组，非 UP 后下一次 A 级必为 UP。',
      '框架内部用数字 5/4/3 排序与比较，用 rarityLabels 把显示名称映射为 S/A/B。',
      '官方公示未给出软保底线性分段，因此本模板不配置软保底（若民间软保底存在，可自填测试）。',
    ],
  };
}

export const refSignalEnginePack: BannerPack = {
  id: 'ref-signal-engine',
  title: '75% 单 UP 音擎 / 光锥结构参考',
  shortTitle: '75% 单 UP 参考',
  gameLabel: '机制参考 · S/A/B 标签示例',
  kind: 'mechanism-reference',
  description: '1% S 基础概率、80 硬保底、75% 单目标 UP 与歪后必中；演示自定义档位名称、无软保底配置与多个同期池共享计数。',
  assumptionNote: '基础概率、硬保底和 UP 比例参考官方音擎频段公示；未假设未公开的软保底曲线。',
  updatedAt: UPDATED_AT,
  themeColor: '#c4f178',
  sources: [
    { title: '《绝区零》官方调频概率公示入口', url: 'https://webstatic.mihoyo.com/static/mihoyo-nap-official-gacha-probability-fe/index.html?lang=zh-cn', kind: 'official' },
    { title: '抓取时音擎频段官方公示 JSON', url: 'https://operation-webstatic.mihoyo.com/gacha_info/nap/prod_gf_cn/7791108cc914c731f514e3474a04a279e2d1c148/zh-cn.json', kind: 'official', note: '2026-12-24 抓取；不同版本池子 ID 由 list.json 动态给出' },
  ],
  currencies: [
    { id: 'poly', name: '菲林（占位）', symbol: '◆', color: '#6ee7f9' },
    { id: 'tape', name: '加密母带（占位）', symbol: '▰', color: '#f6c86e' },
  ],
  initialWallet: { poly: 48000, tape: 20 },
  exchangeRules: [{ id: 'zs-ex', from: 'poly', to: 'tape', fromAmount: 160, toAmount: 1, label: '160 菲林 → 1 母带' }],
  pricing: { currencyId: 'poly', perPull: 160 },
  items: buildSignalItems(),
  defaultPoolId: 'zs-engine-a',
  pools: [
    signalPool('zs-engine-a', '蜃炎梦火 · 音擎占位 A', '#c4f178', 'zs-s-1'),
    signalPool('zs-engine-b', '潮声回响 · 音擎占位 B', '#63d8ff', 'zs-s-2'),
  ],
};

function akPity(carryGroup?: string): PityRule {
  return { rarity: 6, hardLimit: 100, softStartAt: 51, softStep: 0.02, carryGroup };
}

function akFeatured(up6: string[], chance6: number, up5: string[], chance5: number): FeaturedRule[] {
  return [
    { rarity: 6, upItemIds: up6, chance: chance6, guaranteeEnabled: false },
    { rarity: 5, upItemIds: up5, chance: chance5, guaranteeEnabled: false },
  ];
}

const AK_UP = 'ak-up-new-limited';
const AK_FIVE_UP = 'ak-up-five';
const AK_PAST = 'ak-past-limited-a';
const akItems: ItemDef[] = [
  item(AK_UP, '当期限定六星·星槎（占位）', 6, 'character', '干员', { limited: true, accent: '#ff9f68' }),
  item('ak-up-new-std', '同期新六星·远岚（占位）', 6, 'character', '干员', { accent: '#ffcf70' }),
  item(AK_PAST, '往期限定·旧约 A（占位，5倍权值）', 6, 'character', '干员', { limited: true, weight: 5 }),
  item('ak-past-limited-b', '往期限定·旧约 B（占位，5倍权值）', 6, 'character', '干员', { limited: true, weight: 5 }),
  item('ak-past-limited-c', '往期限定·旧约 C（占位，5倍权值）', 6, 'character', '干员', { limited: true, weight: 5 }),
  ...Array.from({ length: 30 }, (_, i) => item(`ak-6-std-${i + 1}`, `常驻六星 ${i + 1}（占位）`, 6)),
  item(AK_FIVE_UP, '本期五星 UP·裁光（占位）', 5, 'character', '干员', { accent: '#d6b4fc' }),
  ...Array.from({ length: 45 }, (_, i) => item(`ak-5-std-${i + 1}`, `五星常驻 ${i + 1}（占位）`, 5)),
  ...Array.from({ length: 35 }, (_, i) => item(`ak-4-std-${i + 1}`, `四星干员 ${i + 1}（占位）`, 4)),
  ...Array.from({ length: 25 }, (_, i) => item(`ak-3-std-${i + 1}`, `三星干员 ${i + 1}（占位）`, 3)),
];

const akAllIds = akItems.map((i) => i.id);

export const refArknightsPack: BannerPack = {
  id: 'ref-ak-limited',
  title: '阶梯软保底 · 权值 UP · 当期契约井参考',
  shortTitle: '阶梯软保底+井参考',
  gameLabel: '机制参考 · 明日方舟公开规则结构',
  kind: 'mechanism-reference',
  description: '6★ 2% 起、连续 50 次未出后每抽 +2%；限定池 6★ UP 组 70% 但无“歪后必中”；含往期限定 5 倍权值、300 额外赠送、分档契约价格与过期 1:6 转化。',
  assumptionNote: '参考公开规则结构，具体权值名单、300/200/75 兑换对象与活动周期必须以当期公告为准。',
  updatedAt: UPDATED_AT,
  themeColor: '#ff9f68',
  sources: [
    { title: '[明日方舟]手游随机抽取类玩法概率公示（2019 标准寻访）', url: 'https://ak.hypergryph.com/news/201904370.html', kind: 'official', note: '2% 基础、连续 50 次未出后下一抽 4%，每次再 +2%；标准寻访之间继承' },
    { title: '[限定寻访·庆典]【恶人寥寥】限时寻访即将开启', url: 'https://ak.hypergryph.com/news/1495.html', kind: 'official', note: '70% UP 组、无歪后必中、往期限定 5 倍权值、限定池不跨期继承、契约 1:6 转化、300 额外赠送及交换所分档价格' },
  ],
  currencies: [
    { id: 'orundum', name: '合成玉（占位）', symbol: '◆', color: '#f6c86e' },
    { id: 'permit', name: '寻访凭证（占位）', symbol: '▣', color: '#d6e2ff' },
    { id: 'contract', name: '寻访数据契约（占位）', symbol: '▤', color: '#ffb86b' },
    { id: 'model', name: '寻访参数模型（占位）', symbol: '⬡', color: '#b8c7ff' },
  ],
  initialWallet: { orundum: 108000, permit: 20, contract: 0, model: 0 },
  exchangeRules: [{ id: 'ak-ex', from: 'orundum', to: 'permit', fromAmount: 600, toAmount: 1, label: '600 合成玉 → 1 寻访凭证' }],
  pricing: { currencyId: 'orundum', perPull: 600 },
  items: akItems,
  defaultPoolId: 'ak-limited-now',
  pools: [
    {
      id: 'ak-limited-now',
      name: '恶人寥寥 · 限定结构占位',
      subtitle: '限定六星占 6★ 出率 70% 组内均分 · 无大小保底',
      tagline: '契约仅限当期 · 抽数不跨限定池继承',
      poolCategory: 'special',
      pullActionLabel: '寻访',
      accent: '#ff9f68',
      rarityLabels: { '6': '6★', '5': '5★', '4': '4★', '3': '3★' },
      // 不设 carryGroup，pity 默认绑定 pool.id，因此不同限定池不共享计数。
      itemIds: akAllIds,
      baseRates: { '6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4 },
      pityRules: [akPity()],
      featuredRules: akFeatured([AK_UP, 'ak-up-new-std'], 0.7, [AK_FIVE_UP], 0.5),
      cost: { single: { permit: 1 }, ten: { permit: 10 } },
      spark: {
        cost: 300,
        pointsPerPull: 1,
        currencyId: 'contract',
        targetItemIds: [AK_UP, AK_PAST, AK_FIVE_UP],
        targetCosts: { [AK_UP]: 300, [AK_PAST]: 200, [AK_FIVE_UP]: 75 },
        scope: 'banner',
        expiryConversion: { currencyId: 'model', ratio: 6 },
      },
      milestones: [
        { id: 'ak-300-extra', at: 300, scope: 'banner', label: '累计 300 次额外赠送当期限定（仅限一次，不额外产契约）', rewardItemId: AK_UP },
      ],
      rewardRules: [],
      officialReferenceRates: { '6': { base: 0.02 }, '5': { base: 0.08 } },
      notes: [
        '官方：连续 50 次未获得 6★，第 51 抽概率从 2% 升至 4%，此后每抽再 +2%（第 99 抽自然达到 100%）。',
        '与米系“歪后必中”不同，本参考池 6★ 没有大保底：70% UP 组内两个角色均分（各 35%），剩余 30% 中往期限定示例物品权重为普通常驻的 5 倍。',
        '官方限定寻访说明：不同限定寻访之间未出 6★ 次数不继承；本包第二池为标准寻访组，规则独立。',
        '每寻访 1 次得 1 契约；300 抽额外赠送不产契约、不影响 6★ 概率，且计数仅与该限定寻访绑定（模拟器需手动点领取）。',
        '交换所示例价格：当期 300、往期限定 200、指定 5★ 75；实际名单与降井安排以当期公告为准。点击「结算当期井票」模拟过期后 1 张契约转为 6 个参数模型。',
      ],
    },
    {
      id: 'ak-standard-shared',
      name: '标准寻访组 · 共享计数占位',
      subtitle: '演示 carryGroup = ak-standard-shared 可跨期继承',
      tagline: '与上方限定池保底完全独立',
      poolCategory: 'standard',
      pullActionLabel: '寻访',
      accent: '#9eb6ff',
      rarityLabels: { '6': '6★', '5': '5★', '4': '4★', '3': '3★' },
      carryGroup: 'ak-standard-shared',
      itemIds: akAllIds.filter((id) => id !== AK_UP && id !== AK_PAST),
      baseRates: { '6': 0.02, '5': 0.08, '4': 0.5, '3': 0.4 },
      pityRules: [akPity()],
      featuredRules: akFeatured(['ak-up-new-std', 'ak-6-std-1'], 0.5, ['ak-5-std-1'], 0.5),
      cost: { single: { permit: 1 }, ten: { permit: 10 } },
      rewardRules: [],
      notes: [
        '标准寻访官方公示基础出率为 6★ 2%、5★ 8%、4★ 50%、3★ 40%（见官方概率公示图）。',
        'pityRules 的 rarity 6 与 pool.carryGroup 都指向 ak-standard-shared，未来新增标准池只要把 carryGroup 设为同名即可继承 6★ 计数。',
        '标准寻访池不产限定寻访契约，因此钱包中的契约只由上方限定池的 spark 规则发放。',
      ],
    },
  ],
};

const baItems: ItemDef[] = [
  item('ba-up-3', '3★ UP 学生·虚拟歌姬（占位）', 3, 'student', '学生', { limited: true, accent: '#77d9ff' }),
  ...Array.from({ length: 20 }, (_, i) => item(`ba-3-off-${i + 1}`, `3★ 常驻学生 ${i + 1}（占位）`, 3, 'student', '学生')),
  ...Array.from({ length: 25 }, (_, i) => item(`ba-2-${i + 1}`, `2★ 学生 ${i + 1}（占位）`, 2, 'student', '学生')),
  ...Array.from({ length: 30 }, (_, i) => item(`ba-1-${i + 1}`, `1★ 学生 ${i + 1}（占位）`, 1, 'student', '学生')),
];

export const refSpark200Pack: BannerPack = {
  id: 'ref-spark-200',
  title: '无硬保底 3% + 200 点当期井结构参考',
  shortTitle: '200 井日系参考',
  gameLabel: '井机制参考 · 蔚蓝档案结构',
  kind: 'mechanism-reference',
  description: '演示不设角色硬保底、每抽 1 井点、200 点直接兑换、重复角色按是否 UP 与稀有度给不同副产物，以及活动结束后井点 1:1 转化清零。',
  assumptionNote: '200 点兑换、过期 1:1 转化与重复奖励档位来自官方公告；3% / UP 0.7% 概率为教学占位，公告要求以游戏内概率页为准。',
  updatedAt: UPDATED_AT,
  themeColor: '#77d9ff',
  sources: [
    { title: '《蔚蓝档案》官方招募公告（招募点数与重复转化说明）', url: 'https://www.bluearchive-cn.com/news/721', kind: 'official', note: '每 1 次招募得 1 招募点数、200 点引进指定成员；结束后剩余点数按 1:1 转为拱心石碎片并清零；不同成员重复招募给不同数量神名文字/精髓' },
  ],
  currencies: [
    { id: 'gem', name: '青辉石（占位）', symbol: '◆', color: '#77d9ff' },
    { id: 'recruitPoint', name: '招募点数（占位）', symbol: '●', color: '#77d9ff' },
    { id: 'shard', name: '神名文字（占位）', symbol: '❖', color: '#f6c86e' },
    { id: 'essence', name: '神名精髓（占位）', symbol: '✦', color: '#d6b4fc' },
    { id: 'fragment', name: '拱心石碎片（占位）', symbol: '◇', color: '#9fb3c8' },
  ],
  initialWallet: { gem: 48000, recruitPoint: 0, shard: 0, essence: 0, fragment: 0 },
  exchangeRules: [],
  pricing: { currencyId: 'gem', perPull: 120 },
  items: baItems,
  defaultPoolId: 'ba-pool',
  pools: [
    {
      id: 'ba-pool',
      name: '翩然而临的虚拟歌手 · 井机制占位',
      subtitle: '200 井点直接兑换 · 活动结束后井点清零转化',
      tagline: '不使用抽数硬保底',
      poolCategory: 'limited',
      pullActionLabel: '招募',
      accent: '#77d9ff',
      rarityLabels: { '3': '3★', '2': '2★', '1': '1★' },
      carryGroup: 'ba-limited-banner-1',
      itemIds: baItems.map((i) => i.id),
      baseRates: { '3': 0.03, '2': 0.18, '1': 0.79 },
      pityRules: [],
      featuredRules: [{ rarity: 3, upItemIds: ['ba-up-3'], chance: 0.7 / 3, guaranteeEnabled: false }],
      cost: { single: { gem: 120 }, ten: { gem: 1200 } },
      spark: {
        cost: 200,
        pointsPerPull: 1,
        currencyId: 'recruitPoint',
        targetItemIds: ['ba-up-3'],
        scope: 'banner',
        expiryConversion: { currencyId: 'fragment', ratio: 1 },
      },
      rewardRules: [
        { id: 'ba-dup1', label: '重复 1★', rarity: 1, ownedBeforeMin: 1, give: { shard: 1, essence: 1 } },
        { id: 'ba-dup2', label: '重复 2★', rarity: 2, ownedBeforeMin: 1, give: { shard: 5, essence: 10 } },
        { id: 'ba-dup3-off', label: '重复非 UP 3★', rarity: 3, isUp: false, ownedBeforeMin: 1, give: { shard: 30, essence: 50 } },
        { id: 'ba-dup3-up', label: '重复 UP 3★', rarity: 3, isUp: true, ownedBeforeMin: 1, give: { shard: 100, essence: 50 } },
      ],
      notes: [
        '官方公告确认：每次限时/长期招募得 1 招募点数，200 点可直接引进指定成员；招募结束后剩余点数按 1:1 转为拱心石碎片并清零。模拟器中的「结算当期井票」按钮模拟这一步。',
        '官方公告的重复转化：重复 1★ 得 1 文字+1 精髓；2★ 得 5+10；非 UP 3★ 得 30+50；UP 3★ 得 100+50。规则引擎按抽前持有数判断是否为重复，通过、井兑换与赠送分开结算。',
        '3% 总出率与 0.7% UP 出率在此处作为常见日系教学占位（非该历史公告正文直接给出的数值）；由于 UP 规则是在“抽中 3★”后做条件分配，chance 写成 0.7/3 恰好让无条件 UP 率为 0.7%。',
      ],
    },
  ],
};

export const referencePacks: BannerPack[] = [
  refMihoyoCharacterPack,
  refMihoyoWeaponPack,
  refSignalEnginePack,
  refArknightsPack,
  refSpark200Pack,
];
