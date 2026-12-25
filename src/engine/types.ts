export type CurrencyMap = Record<string, number>;
export type ScopeMode = 'banner' | 'carryGroup';
export type ImageFitMode = 'contain' | 'cover-right' | 'cover-center' | 'cover-top';
export type PoolCategory = 'limited' | 'weapon' | 'collab' | 'standard' | 'newbie' | 'special';

export interface CurrencyDef {
  id: string;
  name: string;
  symbol: string;
  color: string;
  description?: string;
}

export interface ItemDef {
  id: string;
  name: string;
  rarity: number;
  category: string;
  categoryLabel?: string;
  subtitle?: string;
  accent?: string;
  /** 物品官方/图鉴图标 URL（可选，缺省时展示 SVG 字母徽章）。 */
  imageUrl?: string;
  /** 头像裁剪方式（例如横向条幅图使用 cover-right 聚焦右侧人物）。 */
  imageFit?: ImageFitMode;
  /** 在所属候选组内的相对权重，默认 1。可用于“5 倍权值”或分类概率均分。 */
  weight?: number;
  limited?: boolean;
}

export interface SourceRef {
  title: string;
  url: string;
  kind: 'official' | 'reference' | 'assumption' | 'note';
  note?: string;
}

export interface PityRule {
  rarity: number;
  /** 从第几抽开始必定获得该档或以上（按连续未出计数 + 1 计算）。 */
  hardLimit?: number;
  /** 从第几抽开始进入软保底（例如 74 表示第 74 抽开始加概率）。 */
  softStartAt?: number;
  /** 软保底每多一抽增加的绝对概率，0.06 表示 +6 个百分点。 */
  softStep?: number;
  /** 同值且同 rarity 的池共享该档计数；缺省使用 pool.carryGroup ?? pool.id。 */
  carryGroup?: string;
}

export interface FeaturedRule {
  rarity: number;
  upItemIds: string[];
  /** 非必得状态下，抽中该档后属于 UP 分支的概率。 */
  chance: number;
  guaranteeEnabled: boolean;
  guaranteeScope?: ScopeMode;
  /** 玩家自选 UP（如新手自选池）：命中该档时必为所选物品。 */
  selectable?: boolean;
  /**
   * 非必得（未命中 UP 分支）时，候选池是否包含 UP 物品本身（默认 false，即完全排除 UP）。
   * 例如星铁 2026 卡池“另有 25% 概率为本期跃迁中所有可获取的 5 星（含 UP 本身）”。
   */
  includeUpInOffBranch?: boolean;
}

export interface FateConfig {
  rarity: number;
  /** 命定值满值；到达后下一该档物品必为定轨目标。 */
  maxPoints: number;
}

export interface SparkConfig {
  cost: number;
  /** 可选：按兑换物品覆盖默认井价（例如当期 300、往期限定 200）。 */
  targetCosts?: Record<string, number>;
  pointsPerPull: number;
  /** 若指定，则井票余额直接存于钱包该货币中；不指定则使用内部 sparkPoints。 */
  currencyId?: string;
  targetItemIds: string[];
  scope: ScopeMode;
  /** 模拟卡池结束时的井票转化比例。 */
  expiryConversion?: {
    currencyId: string;
    ratio: number;
  };
}

export interface MilestoneConfig {
  id: string;
  at: number;
  scope: ScopeMode;
  label: string;
  rewardItemId?: string;
  rewardWallet?: CurrencyMap;
  /** 自选奖励：未指定 rewardItemId 时，从池内符合该稀有度/类别的物品中由玩家选择发放。 */
  rewardRarity?: number;
  rewardCategory?: string;
}

export interface RewardRule {
  id: string;
  label?: string;
  rarity?: number;
  minRarity?: number;
  category?: string;
  /** true 只匹配 UP；false 只匹配“存在 UP 规则但该物品非 UP”的档位物品。 */
  isUp?: boolean;
  ownedBeforeMin?: number;
  ownedBeforeMax?: number;
  give: CurrencyMap;
}

export interface PoolCost {
  single: CurrencyMap;
  ten?: CurrencyMap;
}

export interface TenPullDiscount {
  currencyId: string;
  /** 前 count 次十连享受折扣。 */
  count: number;
  costPerTen: number;
  scope?: ScopeMode;
}

export interface LifecycleConfig {
  maxPulls?: number;
  closeOnRarity?: number;
  allowedBatchSizes?: number[];
  /** 新手池在十连中途出金时，默认完成本组十连，下一次操作前关池。 */
  finishCurrentBatchOnClose?: boolean;
}

export interface PluginConfig {
  id: string;
  enabled?: boolean;
  scope?: ScopeMode;
  options?: Record<string, unknown>;
}

export interface BannerConfig {
  id: string;
  name: string;
  subtitle: string;
  tagline?: string;
  accent: string;
  /** 池分类标签，用于多池切换器分组与标识。 */
  poolCategory?: PoolCategory;
  /** 抽卡主按钮动词（如 祈愿/唤取/跃迁/调频/寻访/申领），缺省为“抽取”。 */
  pullActionLabel?: string;
  rarityLabels: Record<string, string>;
  itemIds: string[];
  baseRates: Record<string, number>;
  pityRules: PityRule[];
  featuredRules: FeaturedRule[];
  /** 每池（实例）前 withinPulls 次内必定至少获得一件 rarity 及以上物品（例如方舟“前 10 抽内必得 5★+，每池限一次”）。 */
  firstTenFloor?: {
    rarity: number;
    withinPulls: number;
  };
  /** 一次抽取操作产出的物品数（默认 1；终末地一次“申领”产出 10 件武器则为 10）。 */
  itemsPerUnit?: number;
  /** 界面与统计里展示抽取单位名称（默认“抽”，终末地武器池用“次申领”）。 */
  unitLabel?: string;
  /** 按池覆盖物品相对权重（优先于 ItemDef.weight，便于同一物品在不同池有不同权重）。 */
  itemWeights?: Record<string, number>;
  carryGroup?: string;
  cost: PoolCost;
  tenPullDiscount?: TenPullDiscount;
  fate?: FateConfig;
  spark?: SparkConfig;
  milestones?: MilestoneConfig[];
  lifecycle?: LifecycleConfig;
  plugins?: PluginConfig[];
  rewardRules?: RewardRule[];
  /** 官方公示的综合概率等参考值（纯展示与对照，不参与模拟）。 */
  officialReferenceRates?: Record<string, { base?: number; consolidated?: number }>;
  /** 预算/蒙特卡洛货币折算（优先于 pack.pricing，单位：每次抽取单位对应的货币量）。 */
  pricingEquivalent?: {
    currencyId: string;
    perUnit: number;
  };
  notes: string[];
}

export interface ExchangeRule {
  id: string;
  from: string;
  to: string;
  fromAmount: number;
  toAmount: number;
  label: string;
}

export interface BannerPack {
  id: string;
  title: string;
  shortTitle: string;
  gameLabel: string;
  kind: 'original' | 'mechanism-reference' | 'game' | 'custom';
  /** 用于游戏切换器展示的短名称，如“原神”。 */
  gameShortName?: string;
  /** 游戏或卡包图标缩略图。 */
  logoUrl?: string;
  /** 是否在顶部展示捕获明光 55% 拟合口径开关（默认仅对包含 capturing-radiance 的内置包启用）。 */
  supportsRadianceFitToggle?: boolean;
  description: string;
  assumptionNote: string;
  updatedAt: string;
  themeColor: string;
  sources: SourceRef[];
  currencies: CurrencyDef[];
  initialWallet: CurrencyMap;
  exchangeRules: ExchangeRule[];
  /** 蒙特卡洛与预算展示使用的基础计价资源。 */
  pricing: {
    currencyId: string;
    perPull: number;
  };
  items: ItemDef[];
  pools: BannerConfig[];
  defaultPoolId: string;
}

export interface DistanceStat {
  count: number;
  total: number;
  min: number;
  max: number;
}

export interface PullResult {
  seq: number;
  poolId: string;
  itemId: string;
  name: string;
  rarity: number;
  category: string;
  isUp: boolean;
  isNew: boolean;
  copyNumber: number;
  offFate: boolean;
  wasGuaranteed: boolean;
  usedGuarantee: boolean;
  isHardPity: boolean;
  isSoftPity: boolean;
  pityBefore: Record<string, number>;
  tierRate: number;
  rewards: CurrencyMap;
  tags: string[];
  isFreeBonus?: boolean;
}

export interface EngineState {
  version: 1;
  pity: Record<string, number>;
  guarantee: Record<string, boolean>;
  sparkPoints: Record<string, number>;
  scopePulls: Record<string, number>;
  poolPulls: Record<string, number>;
  scopeDrawSeq: Record<string, number>;
  lastTierHitSeq: Record<string, number>;
  distanceStats: Record<string, DistanceStat>;
  fatePoints: Record<string, number>;
  selections: Record<string, string>;
  tenPullsCompleted: Record<string, number>;
  claimedMilestones: Record<string, boolean>;
  closedPools: Record<string, boolean>;
  owned: Record<string, number>;
  wallet: CurrencyMap;
  plugins: Record<string, Record<string, unknown>>;
  history: PullResult[];
  totalPulls: number;
  rarityCounts: Record<string, number>;
  upCounts: Record<string, number>;
  offBannerCounts: Record<string, number>;
  /** 加急招募等免费赠送抽的次数（不计入 poolPulls / scopePulls 保底计数）。 */
  bonusPullsTotal?: number;
  /** firstTenFloor 是否已在窗口内达成（按 pool.id）。 */
  floorMet?: Record<string, boolean>;
  sparkExchanges: number;
  totalSpent: CurrencyMap;
}

export interface PlannedOperation {
  size: number;
  /** 本次操作代表的单位数（单抽 1、十连 10；1 次申领=10 件武器时 size=10 但 units=1）。 */
  units: number;
  cost: CurrencyMap;
  discounted: boolean;
}

export interface PullBatchOutcome {
  requested: number;
  completed: number;
  /** 完成抽取的单位数（普通池等于 completed；终末地申领池等于申领次数）。 */
  completedUnits: number;
  results: PullResult[];
  /** 免费模式下按单抽/十连规则折算的理论消耗；付费模式下为本批实际扣费金额（不受同批返还抵消）。 */
  spent: CurrencyMap;
  converted: CurrencyMap;
  partial: boolean;
  closedDuringBatch: boolean;
  maxPullsReached: boolean;
}

export interface MilestoneStatus extends MilestoneConfig {
  scopePulls: number;
  claimed: boolean;
  ready: boolean;
  claimKey: string;
}

export interface TierCurvePoint {
  futurePull: number;
  totalPityCount: number;
  targetRate: number;
  marginalProbability: number;
  cumulativeProbability: number;
  survivalAfter: number;
}

export interface TierCurveResult {
  rarity: number;
  label: string;
  unitLabel: string;
  startCounter: number;
  points: TierCurvePoint[];
  expectedFuturePulls: number;
  quantiles: { p50?: number; p75?: number; p90?: number; p95?: number; p99?: number };
  guaranteedWithinCap: boolean;
  note?: string;
}
