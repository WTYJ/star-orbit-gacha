import type {
  BannerConfig,
  BannerPack,
  EngineState,
  ItemDef,
  PluginConfig,
  ScopeMode,
  TierCurvePoint,
  TierCurveResult,
} from './types';
import type { RandomSource } from './rng';

export interface BasePluginContext {
  pack: BannerPack;
  pool: BannerConfig;
  itemCatalog: Map<string, ItemDef>;
  state: EngineState;
  pluginData: Record<string, unknown>;
  rng: RandomSource;
  options: Record<string, unknown>;
  /** true 表示加急招募等“基础概率、不吃保底、不改保底计数”的赠送抽。 */
  isFreeBonus: boolean;
  /** 当前池正常（非赠送）已抽次数；本次第 N+1 抽即 pullsInPool + 1。 */
  pullsInPool: number;
}

export interface BeforeRarityRollContext extends BasePluginContext {
  pityCounters: Record<number, number>;
  marginalProbabilities: Record<number, number>;
  itemIndexInBundle: number | null;
}

export interface FeaturedDecision {
  forceUp?: boolean;
  forceItemId?: string;
  /** 自定义候选 ID 列表（允许重复 ID 代表多个槽位），按物品 weight 加权选择。 */
  customCandidateIds?: string[];
  chanceOverride?: number;
  reason?: string;
}

export interface BeforeFeaturedContext extends BasePluginContext {
  rarity: number;
  wasGuaranteed: boolean;
  baseChance: number;
}

export interface AfterPullPluginContext extends BeforeFeaturedContext {
  item: ItemDef;
  isUp: boolean;
  tags: string[];
}

export interface PluginInspectContext {
  pack: BannerPack;
  pool: BannerConfig;
  itemCatalog: Map<string, ItemDef>;
  state: EngineState;
  pluginData: Record<string, unknown>;
  options: Record<string, unknown>;
  entry: PluginConfig;
}

export interface PluginStatusBadge {
  label: string;
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'gold';
}

export interface PluginMetricCard {
  id: string;
  title: string;
  /** 紧凑单行 HUD 徽章使用的精简标题（防止截断）。 */
  shortLabel?: string;
  /** 若该一次性保底/机制已消耗（例如终末地 120 大保底已用、方舟 150 选调已用），供测算页给出醒目说明。 */
  consumedWarning?: string;
  value: string;
  unit?: string;
  subtitle?: string;
  detail?: string;
  footnote?: string;
  progress?: number;
  accent?: string;
  badge?: PluginStatusBadge;
}

export interface PluginSelectorSlot {
  key: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
}

export interface PluginControlGroup {
  id: string;
  title: string;
  description?: string;
  stats?: string[];
  layout?: 'inline' | 'grid';
  slots: PluginSelectorSlot[];
}

export interface PluginEditableField {
  id: string;
  label: string;
  hint?: string;
  type: 'number' | 'boolean';
  min?: number;
  max?: number;
  value: number | boolean;
  apply: (draft: EngineState, nextValue: number | boolean) => void;
}

export interface PluginInspection {
  metrics?: PluginMetricCard[];
  controls?: PluginControlGroup[];
  editableFields?: PluginEditableField[];
  pityChipOverrides?: Record<number, string>;
}

export interface PluginCurveContext {
  pool: BannerConfig;
  state: EngineState;
  pluginData: Record<string, unknown>;
  options: Record<string, unknown>;
  rarity: number;
  fromCurrent: boolean;
}

export interface MechanicPlugin {
  id: string;
  name: string;
  description: string;
  optionsDescription?: string;
  /** 抽取单位开始前调用（例如每次申领 10 件物品的第 1 件）。 */
  beforeRarityRoll?(ctx: BeforeRarityRollContext):
    | {
        forceRarity?: number;
        probabilities?: Record<number, number>;
        reason?: string;
      }
    | void;
  /**
   * 在非必得判定前调用（wasGuaranteed 为 true 时由引擎保底处理，不调用插件）：
   * - forceUp: 强制归入 UP 组；
   * - forceItemId: 直接指定物品；
   * - customCandidateIds: 从指定候选（可含重复槽位）加权抽取，isUp 按所选物品是否在 upItemIds 中计算；
   * - chanceOverride: 覆盖当次非必得 UP 概率。
   */
  beforeFeatured?(ctx: BeforeFeaturedContext): FeaturedDecision | void;
  afterPull?(ctx: AfterPullPluginContext): void;
  /** 向 UI 暴露声明式的状态卡片、交互选择器与状态编辑项（消除组件中的游戏硬编码）。 */
  inspectState?(ctx: PluginInspectContext): PluginInspection | void;
  /** 重置当前池计数时精确清理自身插件数据，不误删其他池或系列的状态。 */
  resetScope?(ctx: {
    pool: BannerConfig;
    state: EngineState;
    entry: PluginConfig;
    options: Record<string, unknown>;
  }): void;
  /** 当插件自身主导高档位保底时（如包型申领保底），提供精确解析分布曲线。 */
  computeTierCurve?(ctx: PluginCurveContext): TierCurveResult | undefined;
}

const registry = new Map<string, MechanicPlugin>();

export function registerMechanicPlugin(plugin: MechanicPlugin): void {
  registry.set(plugin.id, plugin);
}

export function getMechanicPlugin(id: string): MechanicPlugin | undefined {
  return registry.get(id);
}

export function listMechanicPlugins(): MechanicPlugin[] {
  return Array.from(registry.values());
}

export function isRegisteredPlugin(id: string): boolean {
  return registry.has(id);
}

function scopeKeyFor(scope: ScopeMode | undefined, pool: BannerConfig): string {
  return scope === 'banner' ? pool.id : pool.carryGroup || pool.id;
}

/** 统一构造“距离下一次命中该档位”的精确解析分布曲线（被引擎默认曲线与所有保底插件共用）。 */
export function buildTierCurveFromRates(params: {
  rarity: number;
  label: string;
  unitLabel: string;
  startCounter: number;
  maxSteps: number;
  rateAt: (futurePull: number, totalPityCount: number) => number;
  hasBoundedPity?: boolean;
  stopWhenTiny?: boolean;
  note?: string;
}): TierCurveResult {
  const { rarity, label, unitLabel, startCounter, maxSteps, rateAt, hasBoundedPity = true, stopWhenTiny = false, note } = params;
  const points: TierCurvePoint[] = [];
  let survival = 1;
  let cumulative = 0;
  let expected = 0;
  const quantiles: TierCurveResult['quantiles'] = {};

  for (let k = 1; k <= maxSteps; k += 1) {
    const totalPityCount = startCounter + k;
    const targetRate = Math.min(1, Math.max(0, rateAt(k, totalPityCount)));
    expected += survival;
    const marginalProbability = survival * targetRate;
    cumulative += marginalProbability;
    survival *= 1 - targetRate;
    points.push({
      futurePull: k,
      totalPityCount,
      targetRate,
      marginalProbability,
      cumulativeProbability: Math.min(1, cumulative),
      survivalAfter: survival,
    });
    if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
    if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
    if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
    if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
    if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    if (stopWhenTiny && survival < 1e-10 && k >= 100) break;
  }

  return {
    rarity,
    label,
    unitLabel,
    startCounter,
    points,
    expectedFuturePulls: expected,
    quantiles,
    guaranteedWithinCap: hasBoundedPity && survival < 1e-10,
    ...(note ? { note } : {}),
  };
}

export function pluginStateKey(pool: BannerConfig, entry: PluginConfig): string {
  return `${scopeKeyFor(entry.scope, pool)}::plugin:${entry.id}`;
}

export function inspectPoolPlugins(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  itemCatalog?: Map<string, ItemDef>,
): {
  metrics: PluginMetricCard[];
  controls: PluginControlGroup[];
  editableFields: PluginEditableField[];
  pityChipOverrides: Record<number, string>;
} {
  const catalog = itemCatalog ?? new Map(pack.items.map((i) => [i.id, i]));
  const metrics: PluginMetricCard[] = [];
  const controls: PluginControlGroup[] = [];
  const editableFields: PluginEditableField[] = [];
  const pityChipOverrides: Record<number, string> = {};

  for (const entry of pool.plugins || []) {
    if (entry.enabled === false) continue;
    const plugin = getMechanicPlugin(entry.id);
    if (!plugin?.inspectState) continue;
    const key = pluginStateKey(pool, entry);
    const pluginData = state.plugins[key] || {};
    const res = plugin.inspectState({
      pack,
      pool,
      itemCatalog: catalog,
      state,
      pluginData,
      options: entry.options || {},
      entry,
    });
    if (!res) continue;
    if (res.metrics) metrics.push(...res.metrics);
    if (res.controls) controls.push(...res.controls);
    if (res.editableFields) editableFields.push(...res.editableFields);
    if (res.pityChipOverrides) Object.assign(pityChipOverrides, res.pityChipOverrides);
  }

  return { metrics, controls, editableFields, pityChipOverrides };
}

export function resetPoolPluginStates(pool: BannerConfig, state: EngineState): void {
  for (const entry of pool.plugins || []) {
    const key = pluginStateKey(pool, entry);
    delete state.plugins[key];
    const plugin = getMechanicPlugin(entry.id);
    plugin?.resetScope?.({ pool, state, entry, options: entry.options || {} });
  }
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/**
 * 原神「捕获明光」：
 * - 官方公开了 0.018% 基础概率、非必得综合 55.000% UP 占比，以及“连续三次都在第二次出 5★ 时才拿到 UP，下次出 5★ 必触发”的确定性规则。
 * - 确定性保护本身已把非必得综合 UP 从 50% 提升到 53.333%；插件合并 randomChance（默认 0.042122 简化拟合值）后精确回到 55.000%。
 */
registerMechanicPlugin({
  id: 'capturing-radiance',
  name: '捕获明光 / 连歪周期保护',
  description:
    '连续 N 个周期都“先歪后大保底”才拿到 UP 时，下一次出该档必为 UP；可选 randomChance 叠加随机触发（仅非赠送正常抽）。',
  optionsDescription: '{ rarity: 5, consecutiveDelayedCycles?: 3, randomChance?: 0.042122 }',
  beforeFeatured(ctx) {
    const rarity = asNumber(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity || ctx.wasGuaranteed) return;
    if (ctx.isFreeBonus) return;
    const limit = asNumber(ctx.options.consecutiveDelayedCycles, 3);
    const cycles = asNumber(ctx.pluginData.delayedCycles, 0);
    if (limit > 0 && cycles >= limit) {
      return { forceUp: true, reason: '连续延迟获取保护（捕获明光）' };
    }
    const randomChance = asNumber(ctx.options.randomChance, 0);
    if (randomChance > 0 && ctx.rng.next() < randomChance) {
      return { forceUp: true, reason: '捕获明光' };
    }
    return undefined;
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = asNumber(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return;
    if (!ctx.isUp) {
      ctx.pluginData.offBannerInCycle = true;
      return;
    }
    if (!ctx.wasGuaranteed) {
      ctx.pluginData.delayedCycles = 0;
      ctx.pluginData.offBannerInCycle = false;
      return;
    }
    if (ctx.pluginData.offBannerInCycle) {
      ctx.pluginData.delayedCycles = asNumber(ctx.pluginData.delayedCycles, 0) + 1;
    }
    ctx.pluginData.offBannerInCycle = false;
  },
  inspectState(ctx) {
    const limit = asNumber(ctx.options.consecutiveDelayedCycles, 3);
    const cycles = asNumber(ctx.pluginData.delayedCycles, 0);
    const randomChance = asNumber(ctx.options.randomChance, 0);
    const ready = limit > 0 && cycles >= limit;
    const key = pluginStateKey(ctx.pool, ctx.entry);
    return {
      metrics: [
        {
          id: 'capturing-radiance-cycles',
          title: '捕获明光',
          shortLabel: '明光连歪',
          value: `${cycles}`,
          unit: `/${limit}`,
          subtitle: ready ? '下次小保底必触发明光' : `还差 ${Math.max(0, limit - cycles)} 轮连歪触发必中`,
          detail: randomChance > 0 ? '按官方 55% 综合不歪率模拟' : '仅启用 3 连歪必中保护',
          footnote: `连续 ${limit} 次小保底歪了后，下次小保底必触发明光`,
          progress: limit > 0 ? Math.min(100, (cycles / limit) * 100) : 0,
          accent: '#c084fc',
          badge: ready
            ? { label: '明光必触发', tone: 'gold' }
            : { label: `连歪 ${cycles}/${limit}`, tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'cr-delayed-cycles',
          label: '捕获明光：此前小保底已连歪次数',
          hint: `达到 ${limit} 次后，下次小保底必触发明光`,
          type: 'number',
          min: 0,
          max: Math.max(limit, 10),
          value: cycles,
          apply: (draft, nextVal) => {
            draft.plugins[key] = { ...(draft.plugins[key] || {}), delayedCycles: Math.max(0, Number(nextVal) || 0) };
          },
        },
      ],
    };
  },
});
