import type { BannerConfig, BannerPack, EngineState, ItemDef, PluginConfig, ScopeMode } from './types';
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

export function scopeKeyFor(scope: ScopeMode | undefined, pool: BannerConfig): string {
  return scope === 'banner' ? pool.id : pool.carryGroup || pool.id;
}

export function pluginStateKey(pool: BannerConfig, entry: PluginConfig): string {
  return `${scopeKeyFor(entry.scope, pool)}::plugin:${entry.id}`;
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
});
