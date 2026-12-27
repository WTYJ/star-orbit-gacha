import { getMechanicPlugin, pluginStateKey, resetPoolPluginStates } from './plugins';
import { type RandomSource, weightedIndex } from './rng';
import type {
  BannerConfig,
  BannerPack,
  CurrencyMap,
  DistanceStat,
  EngineState,
  ExchangeRule,
  FeaturedRule,
  ItemDef,
  MilestoneStatus,
  PlannedOperation,
  PullBatchOutcome,
  PullResult,
  PityRule,
  ScopeMode,
} from './types';

const MAX_HISTORY = 3000;

interface CachedItemMap {
  itemsRef: ItemDef[];
  length: number;
  firstRef?: ItemDef;
  midRef?: ItemDef;
  lastRef?: ItemDef;
  map: Map<string, ItemDef>;
}

interface CachedPoolItems {
  idsRef: string[];
  packItemsRef: ItemDef[];
  length: number;
  firstId?: string;
  midId?: string;
  lastId?: string;
  packItemCount: number;
  items: ItemDef[];
}

const itemMapCache = new WeakMap<BannerPack, CachedItemMap>();
const poolItemsCache = new WeakMap<BannerConfig, CachedPoolItems>();

function getItemMap(pack: BannerPack): Map<string, ItemDef> {
  const items = pack.items;
  const len = items.length;
  const firstRef = items[0];
  const midRef = items[len >> 1];
  const lastRef = items[len - 1];
  const cached = itemMapCache.get(pack);
  if (
    cached &&
    cached.itemsRef === items &&
    cached.length === len &&
    cached.firstRef === firstRef &&
    cached.midRef === midRef &&
    cached.lastRef === lastRef
  ) {
    return cached.map;
  }
  const map = new Map(items.map((item) => [item.id, item]));
  itemMapCache.set(pack, { itemsRef: items, length: len, firstRef, midRef, lastRef, map });
  return map;
}

function getPoolItems(pack: BannerPack, pool: BannerConfig): ItemDef[] {
  const ids = pool.itemIds;
  const len = ids.length;
  const firstId = ids[0];
  const midId = ids[len >> 1];
  const lastId = ids[len - 1];
  const cached = poolItemsCache.get(pool);
  if (
    cached &&
    cached.idsRef === ids &&
    cached.packItemsRef === pack.items &&
    cached.length === len &&
    cached.firstId === firstId &&
    cached.midId === midId &&
    cached.lastId === lastId &&
    cached.packItemCount === pack.items.length
  ) {
    return cached.items;
  }
  const map = getItemMap(pack);
  const items = ids
    .map((id) => map.get(id))
    .filter((item): item is ItemDef => Boolean(item));
  poolItemsCache.set(pool, {
    idsRef: ids,
    packItemsRef: pack.items,
    length: len,
    firstId,
    midId,
    lastId,
    packItemCount: pack.items.length,
    items,
  });
  return items;
}

export function cloneState(state: EngineState): EngineState {
  return structuredClone(state);
}

/** 轻量级状态克隆：跳过庞大的 history 数组，供蒙特卡洛与加急拒绝采样复用。 */
export function lightCloneState(base: EngineState): EngineState {
  const plugins: EngineState['plugins'] = {};
  for (const [key, value] of Object.entries(base.plugins)) {
    plugins[key] = structuredClone(value);
  }
  const distanceStats: Record<string, DistanceStat> = {};
  for (const [key, value] of Object.entries(base.distanceStats)) {
    distanceStats[key] = { ...value };
  }
  return {
    ...base,
    pity: { ...base.pity },
    guarantee: { ...base.guarantee },
    sparkPoints: { ...base.sparkPoints },
    scopePulls: { ...base.scopePulls },
    poolPulls: { ...base.poolPulls },
    scopeDrawSeq: { ...base.scopeDrawSeq },
    lastTierHitSeq: { ...base.lastTierHitSeq },
    distanceStats,
    fatePoints: { ...base.fatePoints },
    selections: { ...base.selections },
    tenPullsCompleted: { ...base.tenPullsCompleted },
    claimedMilestones: { ...base.claimedMilestones },
    floorMet: { ...(base.floorMet || {}) },
    bonusPullsTotal: base.bonusPullsTotal || 0,
    closedPools: { ...base.closedPools },
    owned: { ...base.owned },
    wallet: { ...base.wallet },
    plugins,
    history: [],
    rarityCounts: { ...base.rarityCounts },
    upCounts: { ...base.upCounts },
    offBannerCounts: { ...base.offBannerCounts },
    totalSpent: { ...base.totalSpent },
  };
}

export function carryGroupOf(pool: BannerConfig): string {
  return pool.carryGroup || pool.id;
}

function bannerScopeKey(pool: BannerConfig, scope: ScopeMode): string {
  return scope === 'banner' ? `banner:${pool.id}` : `group:${carryGroupOf(pool)}`;
}

export function pityKey(pool: BannerConfig, rule: PityRule): string {
  const group = rule.carryGroup || carryGroupOf(pool);
  return `${group}::rarity:${rule.rarity}`;
}

export function guaranteeKey(pool: BannerConfig, rule: FeaturedRule): string {
  const group = rule.guaranteeScope === 'banner' ? pool.id : carryGroupOf(pool);
  return `${group}::rarity:${rule.rarity}`;
}

function sparkKey(pool: BannerConfig): string {
  if (!pool.spark) return '';
  return `spark:${bannerScopeKey(pool, pool.spark.scope)}`;
}

export function getSparkPoints(state: EngineState, pool: BannerConfig): number {
  if (!pool.spark) return 0;
  return pool.spark.currencyId
    ? state.wallet[pool.spark.currencyId] || 0
    : state.sparkPoints[sparkKey(pool)] || 0;
}

export function setSparkPoints(state: EngineState, pool: BannerConfig, value: number): void {
  if (!pool.spark) return;
  const safe = Math.max(0, Math.floor(value));
  if (pool.spark.currencyId) state.wallet[pool.spark.currencyId] = safe;
  else state.sparkPoints[sparkKey(pool)] = safe;
}

export function sparkCostFor(pool: BannerConfig, itemId: string): number {
  if (!pool.spark) return 0;
  return pool.spark.targetCosts?.[itemId] ?? pool.spark.cost;
}

function tenDiscountKey(pool: BannerConfig): string {
  const scope = pool.tenPullDiscount?.scope ?? 'banner';
  return `ten:${bannerScopeKey(pool, scope)}`;
}

export function fateKey(pool: BannerConfig, rarity: number): string {
  return `${pool.id}::rarity:${rarity}::fate`;
}

export function selectionKey(pool: BannerConfig, rarity: number): string {
  return `${pool.id}::rarity:${rarity}`;
}

function milestoneClaimKey(pool: BannerConfig, id: string, scope: ScopeMode): string {
  return `${bannerScopeKey(pool, scope)}::milestone:${id}`;
}

export function createInitialState(pack: BannerPack): EngineState {
  const state: EngineState = {
    version: 1,
    pity: {},
    guarantee: {},
    sparkPoints: {},
    scopePulls: {},
    poolPulls: {},
    scopeDrawSeq: {},
    lastTierHitSeq: {},
    distanceStats: {},
    fatePoints: {},
    selections: {},
    tenPullsCompleted: {},
    claimedMilestones: {},
    closedPools: {},
    owned: {},
    wallet: { ...pack.initialWallet },
    plugins: {},
    history: [],
    totalPulls: 0,
    rarityCounts: {},
    upCounts: {},
    offBannerCounts: {},
    bonusPullsTotal: 0,
    floorMet: {},
    sparkExchanges: 0,
    totalSpent: {},
  };
  for (const pool of pack.pools) {
    for (const f of pool.featuredRules) {
      if (f.upItemIds[0]) state.selections[selectionKey(pool, f.rarity)] = f.upItemIds[0];
    }
    if (pool.spark?.currencyId && !(pool.spark.currencyId in state.wallet)) {
      state.wallet[pool.spark.currencyId] = 0;
    }
  }
  return state;
}

export function resetPoolCounters(pool: BannerConfig, state: EngineState): void {
  for (const rule of pool.pityRules) state.pity[pityKey(pool, rule)] = 0;
  for (const rule of pool.featuredRules) state.guarantee[guaranteeKey(pool, rule)] = false;
  if (pool.fate) delete state.fatePoints[fateKey(pool, pool.fate.rarity)];
  if (state.floorMet) delete state.floorMet[pool.id];
  if (pool.spark) setSparkPoints(state, pool, 0);
  state.closedPools[pool.id] = false;
  // 有限次数新手池重置计数时同步清零池抽数，确保关闭的新手池可以重新抽取
  if (pool.lifecycle?.maxPulls !== undefined) {
    state.poolPulls[pool.id] = 0;
    state.scopePulls[bannerScopeKey(pool, 'banner')] = 0;
    const tKey = tenDiscountKey(pool);
    if ((pool.tenPullDiscount?.scope ?? 'banner') === 'banner') {
      state.tenPullsCompleted[tKey] = 0;
    }
  }
  resetPoolPluginStates(pool, state);
}

/**
 * 仅清空指定卡池的抽卡记录（可选是否同时重置该池垫刀与保底），不影响同卡包的其他卡池。
 */
export function clearPoolHistory(
  pool: BannerConfig,
  state: EngineState,
  options: { resetCounters?: boolean } = {},
): number {
  const removed = state.history.filter((entry) => entry.poolId === pool.id);
  state.history = state.history.filter((entry) => entry.poolId !== pool.id);

  const removedNormal = removed.filter((r) => !r.isFreeBonus);
  const removedBonus = removed.length - removedNormal.length;

  state.totalPulls = Math.max(0, state.totalPulls - removedNormal.length);
  state.bonusPullsTotal = Math.max(0, (state.bonusPullsTotal || 0) - removedBonus);

  for (const pull of removedNormal) {
    const rKey = String(pull.rarity);
    state.rarityCounts[rKey] = Math.max(0, (state.rarityCounts[rKey] || 0) - 1);
    if (pull.isUp) state.upCounts[rKey] = Math.max(0, (state.upCounts[rKey] || 0) - 1);
    else if (pool.featuredRules.some((f) => f.rarity === pull.rarity)) {
      state.offBannerCounts[rKey] = Math.max(0, (state.offBannerCounts[rKey] || 0) - 1);
    }
  }

  if (options.resetCounters) {
    state.poolPulls[pool.id] = 0;
    state.scopePulls[bannerScopeKey(pool, 'banner')] = 0;
    state.closedPools[pool.id] = false;
    if (state.floorMet) delete state.floorMet[pool.id];
    if ((pool.tenPullDiscount?.scope ?? 'banner') === 'banner') {
      state.tenPullsCompleted[tenDiscountKey(pool)] = 0;
    }
    resetPoolCounters(pool, state);
  }
  return removed.length;
}

export function isPoolClosed(state: EngineState, pool: BannerConfig): boolean {
  if (state.closedPools[pool.id]) return true;
  const max = pool.lifecycle?.maxPulls;
  return max !== undefined && (state.poolPulls[pool.id] || 0) >= max;
}

/** 剩余可产出物品数（对普通池等于剩余抽数；对包型池等于剩余件数）。 */
export function remainingPoolPulls(state: EngineState, pool: BannerConfig): number {
  if (isPoolClosed(state, pool)) return 0;
  const max = pool.lifecycle?.maxPulls;
  if (max === undefined) return Number.POSITIVE_INFINITY;
  return Math.max(0, max - (state.poolPulls[pool.id] || 0));
}

/** 剩余可执行操作单位数（普通池等于抽数，包型池等于申领次数）。 */
export function remainingPoolUnits(state: EngineState, pool: BannerConfig): number {
  const remItems = remainingPoolPulls(state, pool);
  if (!Number.isFinite(remItems)) return Number.POSITIVE_INFINITY;
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit ?? 1);
  return Math.floor(remItems / itemsPerUnit);
}

export interface TierProbabilityDetail {
  rarity: number;
  baseRate: number;
  targetRate: number;
  marginalProbability: number;
  pityCounter: number;
  drawNumber: number;
  hardLimit?: number;
  softStartAt?: number;
  softStep?: number;
  isHard: boolean;
  isSoft: boolean;
}

/**
 * 从高稀有度到低稀有度依次分配互斥概率。
 * 这样 4★ 硬保底时：P(5★) 仍为当前 5★ 概率，剩余概率全部给 4★（与官方“99.4% / 0.6%”一致）。
 * 更高档物品也会重置更低档的“未出计数”，但不清除“下次出该档必为 UP”的状态。
 */
export function resolveTierDetails(pool: BannerConfig, state: EngineState): TierProbabilityDetail[] {
  const rules = new Map(pool.pityRules.map((r) => [r.rarity, r]));
  const rarities = Object.keys(pool.baseRates)
    .map(Number)
    .sort((a, b) => b - a);
  let remaining = 1;
  const details: TierProbabilityDetail[] = [];

  for (const rarity of rarities) {
    const baseRate = pool.baseRates[String(rarity)] ?? 0;
    const rule = rules.get(rarity);
    const counter = rule ? state.pity[pityKey(pool, rule)] || 0 : 0;
    const drawNumber = counter + 1;
    const softStartAt = rule?.softStartAt;
    const softStep = rule?.softStep;
    let targetRate = baseRate;
    let isSoft = false;

    if (rule && softStartAt !== undefined && softStep !== undefined && drawNumber >= softStartAt) {
      targetRate = baseRate + (drawNumber - softStartAt + 1) * softStep;
      isSoft = true;
    }
    const isHard = Boolean(rule?.hardLimit && drawNumber >= rule.hardLimit);
    if (isHard) targetRate = 1;
    targetRate = Math.min(1, Math.max(0, targetRate));
    const marginalProbability = Math.min(remaining, targetRate);
    remaining = Math.max(0, remaining - marginalProbability);

    details.push({
      rarity,
      baseRate,
      targetRate,
      marginalProbability,
      pityCounter: counter,
      drawNumber,
      hardLimit: rule?.hardLimit,
      softStartAt,
      softStep,
      isHard,
      isSoft,
    });
  }

  if (remaining > 1e-12 && details.length > 0) {
    details[details.length - 1].marginalProbability += remaining;
  }
  return details;
}

function addMap(target: CurrencyMap, source: CurrencyMap): void {
  for (const [key, value] of Object.entries(source)) target[key] = (target[key] || 0) + value;
}

function scaleCost(cost: CurrencyMap, factor: number): CurrencyMap {
  const out: CurrencyMap = {};
  for (const [key, value] of Object.entries(cost)) out[key] = value * factor;
  return out;
}

function baseOperationCost(pool: BannerConfig, size: number): CurrencyMap {
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit ?? 1);
  if (itemsPerUnit > 1 && size === itemsPerUnit) {
    return pool.cost.ten ? { ...pool.cost.ten } : { ...pool.cost.single };
  }
  if (size === 1) return { ...pool.cost.single };
  if (size === 10) return pool.cost.ten ? { ...pool.cost.ten } : scaleCost(pool.cost.single, 10);
  return scaleCost(pool.cost.single, size);
}

export function planOperations(
  pool: BannerConfig,
  state: EngineState,
  requested: number,
  mode: 'single' | 'ten' | 'smart' = 'smart',
): PlannedOperation[] {
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit ?? 1);
  const safeRequestedUnits = Math.max(0, Math.floor(requested));
  let remainingUnits = Math.min(safeRequestedUnits, remainingPoolUnits(state, pool));
  const allowed = pool.lifecycle?.allowedBatchSizes;
  let tenDone = state.tenPullsCompleted[tenDiscountKey(pool)] || 0;
  const ops: PlannedOperation[] = [];

  if (itemsPerUnit > 1) {
    // 包型卡池（如 1 次申领 = 10 件武器）不可单件抽取。
    if (mode === 'single') return [];
    if (allowed && !allowed.includes(itemsPerUnit)) return [];
    const cost = baseOperationCost(pool, itemsPerUnit);
    while (remainingUnits > 0) {
      ops.push({ size: itemsPerUnit, units: 1, cost: { ...cost }, discounted: false });
      remainingUnits -= 1;
    }
    return ops;
  }

  const order = mode === 'single' ? [1] : mode === 'ten' ? [10] : [10, 1];
  const candidates = order.filter((size) => !allowed || allowed.includes(size));

  while (remainingUnits > 0) {
    const size = candidates.find((s) => s <= remainingUnits);
    if (!size) break;
    let cost = baseOperationCost(pool, size);
    let discounted = false;
    const discount = pool.tenPullDiscount;
    if (size === 10 && discount && tenDone < discount.count) {
      cost = { ...cost, [discount.currencyId]: discount.costPerTen };
      discounted = true;
    }
    ops.push({ size, units: size, cost, discounted });
    if (size === 10) tenDone += 1;
    remainingUnits -= size;
  }
  return ops;
}

function tryPayCost(
  pack: BannerPack,
  state: EngineState,
  cost: CurrencyMap,
  autoConvert: boolean,
  convertedAccumulator: CurrencyMap,
  paidAccumulator: CurrencyMap,
): boolean {
  const walletBeforePay = { ...state.wallet };
  const draftWallet = { ...state.wallet };
  const draftConverted: CurrencyMap = {};
  const costs = Object.entries(cost).sort((a, b) => b[1] - a[1]);

  for (const [currencyId, amount] of costs) {
    if (amount <= 0) continue;
    if ((draftWallet[currencyId] || 0) < amount && autoConvert) {
      const rules = pack.exchangeRules.filter((r) => r.to === currencyId && r.toAmount > 0);
      for (const rule of rules) {
        const shortage = amount - (draftWallet[currencyId] || 0);
        if (shortage <= 0) break;
        const batches = Math.ceil(shortage / rule.toAmount);
        const fromCost = batches * rule.fromAmount;
        if ((draftWallet[rule.from] || 0) < fromCost) continue;
        draftWallet[rule.from] = (draftWallet[rule.from] || 0) - fromCost;
        draftWallet[rule.to] = (draftWallet[rule.to] || 0) + batches * rule.toAmount;
        draftConverted[rule.from] = (draftConverted[rule.from] || 0) + fromCost;
      }
    }
    if ((draftWallet[currencyId] || 0) < amount) return false;
    draftWallet[currencyId] -= amount;
  }

  // 在发放本次抽卡任何副产物/返还之前，精确计算钱包本次净流出。
  for (const key of Object.keys(walletBeforePay)) {
    const outflow = (walletBeforePay[key] || 0) - (draftWallet[key] || 0);
    if (outflow > 0) paidAccumulator[key] = (paidAccumulator[key] || 0) + outflow;
  }
  state.wallet = draftWallet;
  addMap(convertedAccumulator, draftConverted);
  return true;
}

export function freeBonusCurrencyId(pool: BannerConfig): string | undefined {
  for (const entry of pool.plugins || []) {
    if (entry.enabled === false) continue;
    const cid = entry.options?.freeCurrencyId;
    if (typeof cid === 'string' && cid) return cid;
  }
  return undefined;
}

export function freeBonusMinRarity(pool: BannerConfig): number {
  for (const entry of pool.plugins || []) {
    if (entry.enabled === false) continue;
    if (typeof entry.options?.freeMinRarity === 'number' && Number.isFinite(entry.options.freeMinRarity)) {
      return entry.options.freeMinRarity;
    }
  }
  const rarities = Object.keys(pool.baseRates).map(Number);
  const maxR = rarities.length ? Math.max(...rarities) : 5;
  return Math.min(5, maxR);
}

export function getFreeBonusCount(state: EngineState, pool: BannerConfig): number {
  const cid = freeBonusCurrencyId(pool);
  return cid ? Math.floor(state.wallet[cid] || 0) : 0;
}

export function applyPull(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  rng: RandomSource,
  options: { recordHistory?: boolean; isFreeBonus?: boolean } = {},
): PullResult {
  const isFreeBonus = Boolean(options.isFreeBonus);
  if (!isFreeBonus && isPoolClosed(state, pool)) {
    throw new Error(`卡池「${pool.name}」已关闭或达到抽取上限`);
  }

  const itemMap = getItemMap(pack);
  const poolItems = getPoolItems(pack, pool);
  const details = isFreeBonus
    ? Object.keys(pool.baseRates)
        .map(Number)
        .sort((a, b) => b - a)
        .map((r) => ({
          rarity: r,
          baseRate: pool.baseRates[String(r)] ?? 0,
          targetRate: pool.baseRates[String(r)] ?? 0,
          marginalProbability: pool.baseRates[String(r)] ?? 0,
          pityCounter: 0,
          drawNumber: 1,
          isHard: false,
          isSoft: false,
        }))
    : resolveTierDetails(pool, state);

  const rarities = details.map((d) => d.rarity);
  const marginalMap: Record<number, number> = {};
  for (const d of details) marginalMap[d.rarity] = d.marginalProbability;
  const pityCounters: Record<number, number> = {};
  for (const rule of pool.pityRules) pityCounters[rule.rarity] = state.pity[pityKey(pool, rule)] || 0;

  const pullsInPoolBefore = state.poolPulls[pool.id] || 0;
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const itemIndexInBundle = itemsPerUnit > 1 ? (pullsInPoolBefore % itemsPerUnit) + 1 : null;

  const activePlugins = (pool.plugins || [])
    .filter((entry) => entry.enabled !== false && getMechanicPlugin(entry.id))
    .map((entry) => {
      const key = pluginStateKey(pool, entry);
      const pluginData = state.plugins[key] || {};
      state.plugins[key] = pluginData;
      return { entry, plugin: getMechanicPlugin(entry.id)!, pluginData };
    });

  const tags: string[] = [];
  let forcedRarity: number | null = null;
  for (const { entry, plugin, pluginData } of activePlugins) {
    const decision = plugin.beforeRarityRoll?.({
      pack,
      pool,
      itemCatalog: itemMap,
      state,
      pluginData,
      rng,
      options: entry.options || {},
      isFreeBonus,
      pullsInPool: pullsInPoolBefore,
      pityCounters,
      marginalProbabilities: { ...marginalMap },
      itemIndexInBundle,
    });
    if (!decision) continue;
    if (decision.probabilities) {
      for (const [rk, val] of Object.entries(decision.probabilities)) {
        const numR = Number(rk);
        if (Number.isFinite(val)) marginalMap[numR] = Math.max(0, val);
      }
    }
    if (decision.forceRarity !== undefined) {
      forcedRarity = decision.forceRarity;
    }
    if (decision.reason) tags.push(decision.reason);
  }

  // 方舟等“每池前 N 次内必出 rarity 及以上一次”：在档位抽取前就将低档概率并入保底档，
  // 从而保持更高档（如 6★ 2%）的原始比例不变，并完整走后续 UP 规则结算！
  const floorCfg = pool.firstTenFloor;
  const floorWindowActive =
    !isFreeBonus &&
    Boolean(floorCfg) &&
    pullsInPoolBefore < floorCfg!.withinPulls &&
    !state.floorMet?.[pool.id];
  const floorMustTrigger = Boolean(
    floorWindowActive && floorCfg && pullsInPoolBefore === floorCfg.withinPulls - 1,
  );
  if (floorMustTrigger && floorCfg && forcedRarity === null) {
    let lowMass = 0;
    for (const r of rarities) {
      if (r < floorCfg.rarity) {
        lowMass += marginalMap[r] || 0;
        marginalMap[r] = 0;
      }
    }
    const receiver =
      rarities.includes(floorCfg.rarity)
        ? floorCfg.rarity
        : [...rarities].reverse().find((r) => r >= floorCfg.rarity);
    if (receiver !== undefined) {
      marginalMap[receiver] = (marginalMap[receiver] || 0) + lowMass;
    }
    tags.push(`前 ${floorCfg.withinPulls} 次保底`);
  }

  let rarity: number;
  let tierIndex: number;
  if (forcedRarity !== null && rarities.includes(forcedRarity)) {
    rarity = forcedRarity;
    tierIndex = rarities.indexOf(forcedRarity);
    for (const r of rarities) marginalMap[r] = r === rarity ? 1 : 0;
  } else {
    const weights = rarities.map((r) => marginalMap[r] || 0);
    const sumWeights = weights.reduce((a, b) => a + b, 0) || 1;
    const normalized = weights.map((w) => w / sumWeights);
    tierIndex = weightedIndex(normalized, rng);
    rarity = rarities[tierIndex];
    for (let i = 0; i < rarities.length; i += 1) marginalMap[rarities[i]] = normalized[i];
  }

  if (floorWindowActive && floorCfg && rarity >= floorCfg.rarity) {
    state.floorMet = state.floorMet || {};
    state.floorMet[pool.id] = true;
  }

  const baseTierDetail = details[tierIndex];
  const tierDetail = {
    ...baseTierDetail,
    marginalProbability: forcedRarity !== null ? 1 : marginalMap[rarity] ?? baseTierDetail.marginalProbability,
    isHard: baseTierDetail.isHard,
  };

  const pityBefore: Record<string, number> = {};
  for (const rule of pool.pityRules) pityBefore[String(rule.rarity)] = state.pity[pityKey(pool, rule)] || 0;

  const featured = pool.featuredRules.find((r) => r.rarity === rarity);
  const gKey = featured ? guaranteeKey(pool, featured) : '';
  const wasGuaranteed = !isFreeBonus && Boolean(featured?.guaranteeEnabled && gKey && state.guarantee[gKey]);
  let item: ItemDef | undefined;
  let isUp = false;
  let offFate = false;
  let usedGuarantee = false;
  const upIds = featured?.upItemIds ?? [];
  const rarityPoolItems = poolItems.filter((i) => i.rarity === rarity);
  const upCandidates = upIds
    .map((id) => itemMap.get(id))
    .filter((i): i is ItemDef => i !== undefined && i.rarity === rarity);
  const offCandidates = rarityPoolItems.filter((i) => !upIds.includes(i.id));

  const pickWeighted = (items: ItemDef[]): ItemDef => {
    if (!items.length) throw new Error(`卡池「${pool.name}」的 ${rarity} 档没有可分配物品`);
    const idx = weightedIndex(
      items.map((i) => pool.itemWeights?.[i.id] ?? i.weight ?? 1),
      rng,
    );
    return items[idx];
  };

  const fateActive = Boolean(pool.fate && pool.fate.rarity === rarity && featured && !isFreeBonus);
  const configuredSelection = featured ? state.selections[selectionKey(pool, rarity)] : undefined;
  const selectedId = configuredSelection && upIds.includes(configuredSelection) ? configuredSelection : upIds[0];

  if (!featured) {
    let customIds: string[] | undefined;
    let forcedId: string | undefined;
    for (const { entry: pluginEntry, plugin, pluginData } of activePlugins) {
      const decision = plugin.beforeFeatured?.({
        pack,
        pool,
        itemCatalog: itemMap,
        rarity,
        wasGuaranteed: false,
        baseChance: 1,
        state,
        pluginData,
        rng,
        options: pluginEntry.options || {},
        isFreeBonus,
        pullsInPool: pullsInPoolBefore,
      });
      if (!decision) continue;
      if (decision.forceItemId) forcedId = decision.forceItemId;
      if (decision.customCandidateIds?.length) customIds = decision.customCandidateIds;
      if (decision.reason) tags.push(decision.reason);
    }
    if (forcedId) {
      const cand = itemMap.get(forcedId);
      if (cand && pool.itemIds.includes(cand.id) && cand.rarity === rarity) item = cand;
    }
    if (!item && customIds?.length) {
      const mapped = customIds
        .map((id) => itemMap.get(id))
        .filter((i): i is ItemDef => i !== undefined && i.rarity === rarity && pool.itemIds.includes(i.id));
      if (mapped.length) item = pickWeighted(mapped);
    }
    if (!item) item = pickWeighted(rarityPoolItems);
    isUp = false;
  } else {
    let forceUp = false;
    let customDecisionItemId: string | undefined;
    let customCandidateIds: string[] | undefined;
    let chanceOverride: number | undefined;

    if (!wasGuaranteed) {
      for (const { entry: pluginEntry, plugin, pluginData } of activePlugins) {
        const decision = plugin.beforeFeatured?.({
          pack,
          pool,
          itemCatalog: itemMap,
          rarity,
          wasGuaranteed,
          baseChance: featured.chance,
          state,
          pluginData,
          rng,
          options: pluginEntry.options || {},
          isFreeBonus,
          pullsInPool: pullsInPoolBefore,
        });
        if (!decision) continue;
        if (decision.forceUp) forceUp = true;
        if (decision.forceItemId) customDecisionItemId = decision.forceItemId;
        if (decision.customCandidateIds?.length) customCandidateIds = decision.customCandidateIds;
        if (decision.chanceOverride !== undefined) chanceOverride = decision.chanceOverride;
        if (decision.reason) tags.push(decision.reason);
      }
    }

    if (featured.selectable && !isFreeBonus) {
      item = upCandidates.find((i) => i.id === selectedId) || upCandidates[0] || pickWeighted(rarityPoolItems);
      tags.push('自选必得');
    } else {
      const fatedPoints = pool.fate ? state.fatePoints[fateKey(pool, rarity)] || 0 : 0;
      const fateReady = Boolean(fateActive && pool.fate && fatedPoints >= pool.fate.maxPoints);
      const fatedId = fateActive ? selectedId : undefined;

      let choseByCustom = false;
      if (fateReady && pool.fate && fatedId) {
        item = itemMap.get(fatedId);
        tags.push('定轨必得');
        choseByCustom = true;
      } else if (wasGuaranteed) {
        item = pickWeighted(upCandidates);
        usedGuarantee = true;
        tags.push('UP 大保底');
        choseByCustom = true;
      } else if (customDecisionItemId && itemMap.has(customDecisionItemId)) {
        const candidate = itemMap.get(customDecisionItemId)!;
        if (pool.itemIds.includes(candidate.id) && candidate.rarity === rarity) {
          item = candidate;
          choseByCustom = true;
        }
      } else if (customCandidateIds?.length) {
        const mapped = customCandidateIds
          .map((id) => itemMap.get(id))
          .filter((i): i is ItemDef => i !== undefined && i.rarity === rarity && pool.itemIds.includes(i.id));
        if (mapped.length) {
          item = pickWeighted(mapped);
          choseByCustom = true;
        }
      }

      if (!choseByCustom) {
        let hitFeaturedGroup: boolean;
        if (forceUp) {
          hitFeaturedGroup = true;
        } else {
          const chance = Math.min(1, Math.max(0, chanceOverride ?? featured.chance));
          hitFeaturedGroup = rng.next() < chance;
          if (!hitFeaturedGroup) tags.push('歪了');
        }
        if (hitFeaturedGroup) {
          item = pickWeighted(upCandidates);
        } else {
          const poolForOff = featured.includeUpInOffBranch
            ? rarityPoolItems
            : offCandidates.length
              ? offCandidates
              : rarityPoolItems;
          item = pickWeighted(poolForOff);
        }
      }
    }

    if (!item) throw new Error(`未能为稀有度 ${rarity} 选择物品`);
    isUp = upIds.includes(item.id);

    if (fateActive && item && pool.fate) {
      const fatedId = selectedId;
      const fatedPoints = state.fatePoints[fateKey(pool, rarity)] || 0;
      if (item.id === fatedId) {
        state.fatePoints[fateKey(pool, rarity)] = 0;
      } else {
        offFate = true;
        state.fatePoints[fateKey(pool, rarity)] = Math.min(pool.fate.maxPoints, fatedPoints + 1);
        if (!tags.includes('定轨外物品')) tags.push('定轨外物品');
      }
    }
  }

  if (!item) throw new Error(`未能为稀有度 ${rarity} 选择物品`);

  // UP 保底状态只在“获得同档物品”时更新；免费赠送抽不消耗也不改变 UP 保底状态。
  if (!isFreeBonus) {
    for (const rule of pool.featuredRules) {
      if (rule.rarity !== item.rarity) continue;
      const key = guaranteeKey(pool, rule);
      state.guarantee[key] = rule.guaranteeEnabled && !isUp;
    }

    for (const rule of pool.pityRules) {
      const key = pityKey(pool, rule);
      state.pity[key] = item.rarity >= rule.rarity ? 0 : (state.pity[key] || 0) + 1;
    }
  }

  const ownedBefore = state.owned[item.id] || 0;
  state.owned[item.id] = ownedBefore + 1;

  const rewards: CurrencyMap = {};
  for (const reward of pool.rewardRules || []) {
    if (reward.rarity !== undefined && item.rarity !== reward.rarity) continue;
    if (reward.minRarity !== undefined && item.rarity < reward.minRarity) continue;
    if (reward.category && item.category !== reward.category) continue;
    if (reward.isUp === true && !isUp) continue;
    if (reward.isUp === false && (isUp || !featured)) continue;
    if (reward.ownedBeforeMin !== undefined && ownedBefore < reward.ownedBeforeMin) continue;
    if (reward.ownedBeforeMax !== undefined && ownedBefore > reward.ownedBeforeMax) continue;
    addMap(rewards, reward.give);
  }
  addMap(state.wallet, rewards);

  if (isFreeBonus) {
    state.bonusPullsTotal = (state.bonusPullsTotal || 0) + 1;
  } else {
    state.totalPulls += 1;
    state.poolPulls[pool.id] = (state.poolPulls[pool.id] || 0) + 1;
    state.rarityCounts[String(item.rarity)] = (state.rarityCounts[String(item.rarity)] || 0) + 1;
    if (featured && isUp) state.upCounts[String(item.rarity)] = (state.upCounts[String(item.rarity)] || 0) + 1;
    if (featured && !isUp) {
      state.offBannerCounts[String(item.rarity)] = (state.offBannerCounts[String(item.rarity)] || 0) + 1;
    }
  }

  const seqNumber = (state.totalPulls || 0) + (state.bonusPullsTotal || 0);

  if (!isFreeBonus) {
    const group = carryGroupOf(pool);
    const groupScopeKey = bannerScopeKey(pool, 'carryGroup');
    const currentBannerScopeKey = bannerScopeKey(pool, 'banner');
    state.scopePulls[groupScopeKey] = (state.scopePulls[groupScopeKey] || 0) + 1;
    state.scopePulls[currentBannerScopeKey] = (state.scopePulls[currentBannerScopeKey] || 0) + 1;
    state.scopeDrawSeq[group] = (state.scopeDrawSeq[group] || 0) + 1;
    const drawSeq = state.scopeDrawSeq[group];

    for (const rule of pool.pityRules) {
      if (item.rarity < rule.rarity) continue;
      const dKey = `${group}::rarity:${rule.rarity}`;
      const lastSeq = state.lastTierHitSeq[dKey] || 0;
      const distance = Math.max(1, drawSeq - lastSeq);
      const prev: DistanceStat = state.distanceStats[dKey] || {
        count: 0,
        total: 0,
        min: distance,
        max: distance,
      };
      state.distanceStats[dKey] = {
        count: prev.count + 1,
        total: prev.total + distance,
        min: Math.min(prev.min, distance),
        max: Math.max(prev.max, distance),
      };
      state.lastTierHitSeq[dKey] = drawSeq;
    }

    if (pool.spark) {
      if (pool.spark.currencyId) {
        const cid = pool.spark.currencyId;
        state.wallet[cid] = (state.wallet[cid] || 0) + pool.spark.pointsPerPull;
      } else {
        const sKey = sparkKey(pool);
        state.sparkPoints[sKey] = (state.sparkPoints[sKey] || 0) + pool.spark.pointsPerPull;
      }
    }
  }

  for (const { entry, plugin, pluginData } of activePlugins) {
    plugin.afterPull?.({
      pack,
      pool,
      itemCatalog: itemMap,
      item,
      rarity: item.rarity,
      isUp,
      wasGuaranteed,
      baseChance: featured?.chance ?? 0,
      state,
      pluginData,
      rng,
      options: entry.options || {},
      isFreeBonus,
      pullsInPool: state.poolPulls[pool.id] || 0,
      tags,
    });
  }

  const result: PullResult = {
    seq: seqNumber,
    poolId: pool.id,
    itemId: item.id,
    name: item.name,
    rarity: item.rarity,
    category: item.categoryLabel || item.category,
    isUp,
    isNew: ownedBefore === 0,
    copyNumber: ownedBefore + 1,
    offFate,
    wasGuaranteed,
    usedGuarantee,
    isHardPity: Boolean(!isFreeBonus && tierDetail?.isHard && item.rarity === tierDetail.rarity),
    isSoftPity: Boolean(!isFreeBonus && tierDetail?.isSoft && item.rarity === tierDetail.rarity),
    pityBefore,
    tierRate: tierDetail?.marginalProbability ?? 0,
    rewards,
    tags: isFreeBonus ? [...tags, '免费赠送抽'] : tags,
    isFreeBonus: isFreeBonus || undefined,
  };

  if (options.recordHistory !== false) {
    state.history.push(result);
    if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
  }
  return result;
}

/** 加急招募等赠送抽：消耗钱包中的赠送抽券（若有 currencyId），按基础概率结算且不影响任何保底计数。 */
export function pullFreeBonus(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  count: number,
  currencyId: string | undefined,
  rng: RandomSource,
  options: { recordHistory?: boolean; minRarityPerTen?: number } = {},
): PullResult[] {
  const totalCount = Math.max(0, Math.floor(count));
  if (totalCount === 0) return [];
  if (currencyId && (state.wallet[currencyId] || 0) < totalCount) return [];
  const results: PullResult[] = [];
  const minRarity = options.minRarityPerTen ?? freeBonusMinRarity(pool);
  let done = 0;

  while (done < totalCount) {
    const blockSize = Math.min(10, totalCount - done);
    let accepted: EngineState | null = null;
    let acceptedResults: PullResult[] = [];
    let fallbackDraft: EngineState | null = null;
    let fallbackResults: PullResult[] = [];

    for (let attempt = 0; attempt < 500; attempt += 1) {
      const draft = lightCloneState(state);
      if (currencyId) {
        draft.wallet[currencyId] = (draft.wallet[currencyId] || 0) - blockSize;
      }
      const block: PullResult[] = [];
      for (let i = 0; i < blockSize; i += 1) {
        block.push(applyPull(pack, pool, draft, rng, { recordHistory: false, isFreeBonus: true }));
      }
      fallbackDraft = draft;
      fallbackResults = block;
      if (!minRarity || block.some((r) => r.rarity >= minRarity)) {
        accepted = draft;
        acceptedResults = block;
        break;
      }
    }

    const chosen = accepted || fallbackDraft;
    const chosenResults = accepted ? acceptedResults : fallbackResults;
    if (!chosen) break;

    const existingHistory = state.history;
    Object.assign(state, chosen, { history: existingHistory });
    if (options.recordHistory !== false) {
      state.history.push(...chosenResults);
      if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY);
    }
    results.push(...chosenResults);
    done += blockSize;
  }
  return results;
}

export function pullMany(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  requested: number,
  rng: RandomSource,
  options: {
    mode?: 'single' | 'ten' | 'smart';
    free?: boolean;
    autoConvert?: boolean;
    recordHistory?: boolean;
  } = {},
): PullBatchOutcome {
  const mode = options.mode ?? 'smart';
  const free = options.free ?? true;
  const autoConvert = options.autoConvert ?? true;
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const ops = planOperations(pool, state, requested, mode);
  const results: PullResult[] = [];
  const converted: CurrencyMap = {};
  const hypotheticalSpent: CurrencyMap = {};
  const actualPaidSpent: CurrencyMap = {};
  let partial = false;
  let closedDuringBatch = false;
  let maxPullsReached = false;
  let completedUnits = 0;

  for (const op of ops) {
    if (isPoolClosed(state, pool)) break;
    const opUnits = op.units;
    const opItemCount = itemsPerUnit > 1 ? itemsPerUnit : op.size;
    const remainingItemsBeforeOp = remainingPoolPulls(state, pool);
    if (remainingItemsBeforeOp < opItemCount) break;

    if (!free) {
      const walletSnapshot = { ...state.wallet };
      if (!tryPayCost(pack, state, op.cost, autoConvert, converted, actualPaidSpent)) {
        state.wallet = walletSnapshot;
        partial = true;
        break;
      }
    } else {
      addMap(hypotheticalSpent, op.cost);
    }

    if (itemsPerUnit === 1 && op.size === 10) {
      const tKey = tenDiscountKey(pool);
      state.tenPullsCompleted[tKey] = (state.tenPullsCompleted[tKey] || 0) + 1;
    }

    const finishBatch = pool.lifecycle?.finishCurrentBatchOnClose !== false;
    const batchResults: PullResult[] = [];
    let earlyClose = false;
    for (let i = 0; i < opItemCount; i += 1) {
      if (remainingPoolPulls(state, pool) <= 0) break;
      const pull = applyPull(pack, pool, state, rng, { recordHistory: options.recordHistory });
      results.push(pull);
      batchResults.push(pull);
      if (
        !finishBatch &&
        pool.lifecycle?.closeOnRarity !== undefined &&
        pull.rarity >= pool.lifecycle.closeOnRarity
      ) {
        earlyClose = true;
        break;
      }
    }
    completedUnits += earlyClose ? Math.ceil(batchResults.length / itemsPerUnit) : opUnits;

    if (earlyClose && batchResults.length < opItemCount) partial = true;
    if (
      pool.lifecycle?.closeOnRarity !== undefined &&
      batchResults.some((r) => r.rarity >= pool.lifecycle!.closeOnRarity!)
    ) {
      state.closedPools[pool.id] = true;
      closedDuringBatch = true;
      break;
    }

    const max = pool.lifecycle?.maxPulls;
    if (max !== undefined && (state.poolPulls[pool.id] || 0) >= max) {
      maxPullsReached = true;
      if (completedUnits < requested) partial = true;
      break;
    }
  }

  if (completedUnits < requested) partial = true;

  const spent = free ? hypotheticalSpent : actualPaidSpent;
  if (!free) {
    addMap(state.totalSpent, actualPaidSpent);
  }

  return {
    requested,
    completed: results.length,
    completedUnits,
    results,
    spent,
    converted,
    partial,
    closedDuringBatch,
    maxPullsReached,
  };
}

/**
 * 连续抽取直到命中目标（出最高档金卡 / 出当期 UP），到达安全上限、关池或预算耗尽时自动停手。
 */
export function pullUntil(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  rng: RandomSource,
  goal: 'topRarity' | 'up',
  options: {
    free?: boolean;
    autoConvert?: boolean;
    maxUnits?: number;
    recordHistory?: boolean;
  } = {},
): PullBatchOutcome & { targetHit: boolean } {
  const free = options.free ?? true;
  const autoConvert = options.autoConvert ?? true;
  const maxUnits = Math.max(1, Math.min(2000, options.maxUnits ?? 360));
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const topRarity = Math.max(...Object.keys(pool.baseRates).map(Number));
  const topFeatured = pool.featuredRules.find((f) => f.rarity === topRarity);
  const canSingle =
    itemsPerUnit === 1 && (!pool.lifecycle?.allowedBatchSizes || pool.lifecycle.allowedBatchSizes.includes(1));
  const stepUnits = itemsPerUnit > 1 ? 1 : canSingle ? 1 : 10;
  const stepMode = itemsPerUnit > 1 ? 'ten' : canSingle ? 'single' : 'ten';

  const allResults: PullResult[] = [];
  const totalSpent: CurrencyMap = {};
  const totalConverted: CurrencyMap = {};
  let completedUnits = 0;
  let closedDuringBatch = false;
  let maxPullsReached = false;
  let targetHit = false;
  let stoppedEarly = false;

  while (completedUnits < maxUnits && !isPoolClosed(state, pool)) {
    const out = pullMany(pack, pool, state, stepUnits, rng, {
      mode: stepMode,
      free,
      autoConvert,
      recordHistory: options.recordHistory,
    });
    if (out.completed === 0) {
      stoppedEarly = true;
      break;
    }
    allResults.push(...out.results);
    completedUnits += out.completedUnits;
    addMap(totalSpent, out.spent);
    addMap(totalConverted, out.converted);
    if (out.closedDuringBatch) closedDuringBatch = true;
    if (out.maxPullsReached) maxPullsReached = true;

    const hit =
      goal === 'up' && topFeatured
        ? out.results.some((r) => r.rarity === topRarity && r.isUp)
        : out.results.some((r) => r.rarity >= topRarity);
    if (hit) {
      targetHit = true;
      break;
    }
    if (out.closedDuringBatch || out.maxPullsReached) break;
  }

  return {
    requested: completedUnits,
    completed: allResults.length,
    completedUnits,
    results: allResults,
    spent: totalSpent,
    converted: totalConverted,
    partial: !targetHit && (stoppedEarly || completedUnits >= maxUnits),
    closedDuringBatch,
    maxPullsReached,
    targetHit,
  };
}

/** 估算当前钱包可支持指定卡池抽取的总单位数（直接票券 + 可自动兑换的基础货币）。 */
export function estimateWalletUnits(pack: BannerPack, pool: BannerConfig, state: EngineState): {
  totalUnits: number;
  directTicketUnits: number;
  convertedUnits: number;
  primaryCurrencyId: string;
  ticketCurrencyId: string;
  remainderPrimary: number;
} {
  const unitCostEntries = Object.entries(
    (pool.itemsPerUnit || 1) > 1 ? pool.cost.ten || pool.cost.single : pool.cost.single,
  ).filter(([, v]) => v > 0);
  const [ticketCurrencyId = pack.pricing.currencyId, perUnitTickets = 1] = unitCostEntries[0] || [];
  const directBalance = Math.max(0, state.wallet[ticketCurrencyId] || 0);
  const directTicketUnits = Math.floor(directBalance / Math.max(1, perUnitTickets));

  const exchangeRule = pack.exchangeRules.find((r) => r.to === ticketCurrencyId && r.toAmount > 0);
  let convertedUnits = 0;
  let primaryCurrencyId = ticketCurrencyId;
  let remainderPrimary = 0;

  if (exchangeRule) {
    primaryCurrencyId = exchangeRule.from;
    const primaryBalance = Math.max(0, state.wallet[primaryCurrencyId] || 0);
    const ticketsFromPrimary = Math.floor(primaryBalance / exchangeRule.fromAmount) * exchangeRule.toAmount;
    const leftoverTickets = directBalance - directTicketUnits * perUnitTickets;
    convertedUnits = Math.floor((ticketsFromPrimary + leftoverTickets) / Math.max(1, perUnitTickets));
    const usedBatches = Math.floor(primaryBalance / exchangeRule.fromAmount);
    remainderPrimary = primaryBalance - usedBatches * exchangeRule.fromAmount;
  }

  return {
    totalUnits: directTicketUnits + convertedUnits,
    directTicketUnits,
    convertedUnits,
    primaryCurrencyId,
    ticketCurrencyId,
    remainderPrimary,
  };
}

export function exchangeCurrency(
  state: EngineState,
  rule: ExchangeRule,
  times = 1,
): { ok: boolean; message: string; amount: number } {
  const safeTimes = Math.max(1, Math.floor(times));
  const maxAffordable = Math.floor((state.wallet[rule.from] || 0) / rule.fromAmount);
  const count = Math.min(safeTimes, maxAffordable);
  if (count <= 0) return { ok: false, message: '兑换资源不足', amount: 0 };
  state.wallet[rule.from] -= count * rule.fromAmount;
  state.wallet[rule.to] = (state.wallet[rule.to] || 0) + count * rule.toAmount;
  return { ok: true, message: `已兑换 ${count * rule.toAmount} 个目标资源`, amount: count };
}

export function exchangeSpark(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
  itemId: string,
): { ok: boolean; message: string; item?: ItemDef } {
  const spark = pool.spark;
  if (!spark) return { ok: false, message: '该卡池未配置井/天井兑换' };
  if (!spark.targetItemIds.includes(itemId)) return { ok: false, message: '该物品不在当前井票兑换列表中' };
  const points = getSparkPoints(state, pool);
  const price = sparkCostFor(pool, itemId);
  if (points < price) {
    return { ok: false, message: `井票不足：当前 ${points} / ${price}` };
  }
  setSparkPoints(state, pool, points - price);
  state.owned[itemId] = (state.owned[itemId] || 0) + 1;
  state.sparkExchanges += 1;
  const item = getItemMap(pack).get(itemId);
  return { ok: true, message: `已用 ${price} 点井票兑换「${item?.name ?? itemId}」`, item };
}

export function milestoneSelectionKey(poolId: string, milestoneId: string): string {
  return `milestone-reward::${poolId}::${milestoneId}`;
}

export function milestoneCandidates(pack: BannerPack, pool: BannerConfig, milestoneId: string): ItemDef[] {
  const m = pool.milestones?.find((item) => item.id === milestoneId);
  if (!m || m.rewardItemId) return [];
  const map = getItemMap(pack);
  return pool.itemIds
    .map((id) => map.get(id))
    .filter(
      (item): item is ItemDef =>
        item !== undefined &&
        (m.rewardRarity === undefined || item.rarity === m.rewardRarity) &&
        (!m.rewardCategory || item.category === m.rewardCategory),
    );
}

export function getMilestoneStatuses(pool: BannerConfig, state: EngineState): MilestoneStatus[] {
  return (pool.milestones || []).map((m) => {
    const scopePulls = state.scopePulls[bannerScopeKey(pool, m.scope)] || 0;
    const claimKey = milestoneClaimKey(pool, m.id, m.scope);
    const claimed = Boolean(state.claimedMilestones[claimKey]);
    return {
      ...m,
      scopePulls,
      claimed,
      ready: !claimed && scopePulls >= m.at,
      claimKey,
    };
  });
}

export function claimMilestone(
  pack: BannerPack,
  pool: BannerConfig,
  milestoneId: string,
  state: EngineState,
): { ok: boolean; message: string } {
  const m = pool.milestones?.find((item) => item.id === milestoneId);
  if (!m) return { ok: false, message: '里程碑不存在' };
  const scopePulls = state.scopePulls[bannerScopeKey(pool, m.scope)] || 0;
  const claimKey = milestoneClaimKey(pool, m.id, m.scope);
  if (state.claimedMilestones[claimKey]) return { ok: false, message: '该里程碑奖励已领取' };
  if (scopePulls < m.at) return { ok: false, message: `还需抽取 ${m.at - scopePulls} 次` };
  state.claimedMilestones[claimKey] = true;
  let grantedItemId = m.rewardItemId;
  if (!grantedItemId && m.rewardRarity !== undefined) {
    const cands = milestoneCandidates(pack, pool, milestoneId);
    const chosen = state.selections[milestoneSelectionKey(pool.id, m.id)];
    grantedItemId = (chosen && cands.some((c) => c.id === chosen) ? chosen : cands[0]?.id) || undefined;
  }
  if (grantedItemId) state.owned[grantedItemId] = (state.owned[grantedItemId] || 0) + 1;
  if (m.rewardWallet) addMap(state.wallet, m.rewardWallet);
  const itemName = grantedItemId ? getItemMap(pack).get(grantedItemId)?.name : undefined;
  return { ok: true, message: `已领取：${m.label}${itemName ? `（${itemName}）` : ''}` };
}

export function settleSparkExpiry(
  pack: BannerPack,
  pool: BannerConfig,
  state: EngineState,
): { ok: boolean; message: string } {
  const conversion = pool.spark?.expiryConversion;
  if (!conversion) return { ok: false, message: '该卡池未配置井票过期转化' };
  const points = getSparkPoints(state, pool);
  if (points <= 0) return { ok: false, message: '当前没有可结算的井票' };
  const convertedAmount = points * conversion.ratio;
  setSparkPoints(state, pool, 0);
  state.wallet[conversion.currencyId] = (state.wallet[conversion.currencyId] || 0) + convertedAmount;
  const currencyName = pack.currencies.find((c) => c.id === conversion.currencyId)?.name || conversion.currencyId;
  return { ok: true, message: `已将 ${points} 点井票转化为 ${convertedAmount} 个「${currencyName}」` };
}

export function setPoolSelection(
  pool: BannerConfig,
  state: EngineState,
  rarity: number,
  itemId: string,
): void {
  const f = pool.featuredRules.find((rule) => rule.rarity === rarity && rule.upItemIds.includes(itemId));
  if (!f) throw new Error('所选物品不属于该档 UP 候选');
  state.selections[selectionKey(pool, rarity)] = itemId;
  if (pool.fate?.rarity === rarity) {
    state.fatePoints[fateKey(pool, rarity)] = 0;
  }
}
