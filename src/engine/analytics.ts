import {
  applyPull,
  claimMilestone,
  createInitialState,
  exchangeSpark,
  freeBonusCurrencyId,
  getSparkPoints,
  getMilestoneStatuses,
  isPoolClosed,
  pityKey,
  pullFreeBonus,
  remainingPoolPulls,
  sparkCostFor,
} from './engine';
import { SeededRng } from './rng';
import type { BannerConfig, BannerPack, EngineState, PullResult } from './types';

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
  startCounter: number;
  points: TierCurvePoint[];
  expectedFuturePulls: number;
  quantiles: { p50?: number; p75?: number; p90?: number; p95?: number; p99?: number };
  guaranteedWithinCap: boolean;
}

/** 精确计算“距离下一次获得该档或以上物品”的分布，不依赖模拟。 */
export function computeTierCurve(
  pool: BannerConfig,
  state: EngineState,
  rarity?: number,
): TierCurveResult {
  const sortedPity = [...pool.pityRules].sort((a, b) => b.rarity - a.rarity);
  const targetRarity = rarity ?? sortedPity[0]?.rarity ?? Math.max(...Object.keys(pool.baseRates).map(Number));
  const rule = pool.pityRules.find((r) => r.rarity === targetRarity);
  const startCounter = rule ? state.pity[pityKey(pool, rule)] || 0 : 0;
  const baseRate = pool.baseRates[String(targetRarity)] ?? 0;
  const maxDraws = Math.max(1, Math.min(20_000, rule?.hardLimit ?? 20_000));
  const points: TierCurvePoint[] = [];
  let survival = 1;
  let cumulative = 0;
  let expected = 0;
  const quantiles: TierCurveResult['quantiles'] = {};

  for (let k = 1; k <= maxDraws; k += 1) {
    const drawNumber = startCounter + k;
    let targetRate = baseRate;
    if (rule?.softStartAt !== undefined && rule.softStep !== undefined && drawNumber >= rule.softStartAt) {
      targetRate = baseRate + (drawNumber - rule.softStartAt + 1) * rule.softStep;
    }
    if (rule?.hardLimit !== undefined && drawNumber >= rule.hardLimit) targetRate = 1;
    targetRate = Math.min(1, Math.max(0, targetRate));

    expected += survival;
    const marginalProbability = survival * targetRate;
    cumulative += marginalProbability;
    survival *= 1 - targetRate;
    points.push({
      futurePull: k,
      totalPityCount: drawNumber,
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

    // 已几乎不可能再往后延时可提前停止，避免无硬保底卡池生成无意义长尾。
    if (survival < 1e-10 && k >= 100) break;
  }

  return {
    rarity: targetRarity,
    label: pool.rarityLabels[String(targetRarity)] || `${targetRarity} 档`,
    startCounter,
    points,
    expectedFuturePulls: expected,
    quantiles,
    guaranteedWithinCap: survival < 1e-10,
  };
}

export type MonteCarloTarget =
  | { kind: 'item'; itemId: string; copies?: number }
  | { kind: 'up'; rarity: number }
  | { kind: 'rarity'; rarity: number };

export interface MonteCarloOptions {
  target: MonteCarloTarget;
  trials: number;
  maxPulls: number;
  seed?: string;
  initialState?: EngineState;
  autoSpark?: boolean;
  autoMilestones?: boolean;
  /** 自动使用加急招募等免费赠送抽（默认 true；赠送抽命中目标计入 freeFinishRate）。 */
  autoUseFreePulls?: boolean;
}

export interface MonteCarloResult {
  trials: number;
  seed: string;
  targetLabel: string;
  maxPulls: number;
  achievedTrials: number;
  achievedRate: number;
  directFinishRate: number;
  sparkFinishRate: number;
  milestoneFinishRate: number;
  freeFinishRate: number;
  /** 单位标签（抽 / 次申领），单位与 pool.itemsPerUnit 对应。 */
  unitLabel: string;
  itemsPerUnit: number;
  capRate: number;
  closedRate: number;
  meanAchievedPulls: number;
  stdAchievedPulls: number;
  quantiles: { p50?: number; p75?: number; p90?: number; p95?: number; p99?: number };
  currency: { currencyId: string; perPull: number; mean: number; p50: number; p90: number; p95: number };
  meanSparkExchanges: number;
  sparkUsageRate: number;
  /** 独立运行、不在首次达成目标处停止的长期稳态采样；有限生命周期卡池为 null。 */
  longRun: {
    burnInPulls: number;
    samplePulls: number;
    rarityRates: Record<string, number>;
    /** 每次抽取落入该档 UP 组的无条件长期概率（含大小保底等全部机制）。 */
    upGroupRates: Record<string, number>;
    targetItemRate?: number;
    targetItemName?: string;
  } | null;
  histogram: Array<{ start: number; end: number; count: number; ratio: number }>;
  censoredCount: number;
  totalSimulatedPulls: number;
  durationMs: number;
}

function lightCloneForTrial(base: EngineState): EngineState {
  const plugins: EngineState['plugins'] = {};
  for (const [key, value] of Object.entries(base.plugins)) plugins[key] = structuredClone(value);
  return {
    ...base,
    pity: { ...base.pity },
    guarantee: { ...base.guarantee },
    sparkPoints: { ...base.sparkPoints },
    scopePulls: { ...base.scopePulls },
    poolPulls: { ...base.poolPulls },
    scopeDrawSeq: { ...base.scopeDrawSeq },
    lastTierHitSeq: { ...base.lastTierHitSeq },
    distanceStats: Object.fromEntries(
      Object.entries(base.distanceStats).map(([k, v]) => [k, { ...v }]),
    ),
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
    rarityCounts: {},
    upCounts: {},
    offBannerCounts: {},
    totalSpent: {},
  };
}

export function runMonteCarlo(
  pack: BannerPack,
  pool: BannerConfig,
  options: MonteCarloOptions,
  onProgress?: (ratio: number, completedTrials: number) => void,
): MonteCarloResult {
  const started = performance.now();
  const trials = Math.max(1, Math.min(2_000_000, Math.floor(options.trials)));
  const maxPulls = Math.max(1, Math.min(100_000, Math.floor(options.maxPulls)));
  const seed = options.seed || 'gacha-lab-default';
  const autoSpark = options.autoSpark ?? false;
  const autoMilestones = options.autoMilestones ?? true;
  const autoUseFreePulls = options.autoUseFreePulls ?? true;
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const unitLabel = pool.unitLabel || '抽';
  const rng = new SeededRng(seed);
  const cleanState = createInitialState(pack);
  const template = options.initialState ? lightCloneForTrial(options.initialState) : cleanState;
  const itemNameMap = new Map(pack.items.map((item) => [item.id, item.name]));

  const pullAt = new Uint32Array(maxPulls + 1);
  let achieved = 0;
  let direct = 0;
  let viaSpark = 0;
  let viaMilestone = 0;
  let viaFree = 0;
  let capped = 0;
  let closedBeforeTarget = 0;
  let achievedSum = 0;
  let achievedSquareSum = 0;
  let sparkUsedTrials = 0;
  let totalSparks = 0;
  let totalSimulatedPulls = 0;
  const progressEvery = Math.max(1, Math.floor(trials / 40));

  const targetMetByOwned = (state: EngineState, baselineOwned: number): boolean => {
    if (options.target.kind === 'item') {
      const copies = Math.max(1, Math.floor(options.target.copies || 1));
      return (state.owned[options.target.itemId] || 0) - baselineOwned >= copies;
    }
    return false;
  };

  const recordFinish = (pullsUsed: number, route: 'pull' | 'spark' | 'milestone' | 'free') => {
    achieved += 1;
    if (route === 'pull') direct += 1;
    else if (route === 'spark') viaSpark += 1;
    else if (route === 'milestone') viaMilestone += 1;
    else viaFree += 1;
    pullAt[pullsUsed] += 1;
    achievedSum += pullsUsed;
    achievedSquareSum += pullsUsed * pullsUsed;
  };

  const target = options.target;
  const targetMatchesResults = (state: EngineState, baselineOwned: number, items: PullResult[]): boolean => {
    if (target.kind === 'item') return targetMetByOwned(state, baselineOwned);
    if (target.kind === 'rarity') return items.some((p) => p.rarity === target.rarity);
    return items.some((p) => p.rarity === target.rarity && p.isUp);
  };

  const freeCurrencyId = freeBonusCurrencyId(pool);
  let freeMinRarity = 5;
  for (const pl of pool.plugins || []) {
    if (pl.enabled !== false && typeof pl.options?.freeMinRarity === 'number') {
      freeMinRarity = pl.options.freeMinRarity;
    }
  }

  for (let trial = 0; trial < trials; trial += 1) {
    const state = lightCloneForTrial(template);
    const baselineOwned =
      options.target.kind === 'item' ? state.owned[options.target.itemId] || 0 : 0;
    let trialUnits = 0;
    let trialSparks = 0;
    let finished = false;

    while (trialUnits < maxPulls && !isPoolClosed(state, pool)) {
      const unitResults: PullResult[] = [];
      for (let k = 0; k < itemsPerUnit; k += 1) {
        if (remainingPoolPulls(state, pool) <= 0 || isPoolClosed(state, pool)) break;
        unitResults.push(applyPull(pack, pool, state, rng, { recordHistory: false }));
      }
      if (!unitResults.length) break;
      trialUnits += 1;
      totalSimulatedPulls += unitResults.length;

      if (targetMatchesResults(state, baselineOwned, unitResults)) {
        recordFinish(trialUnits, 'pull');
        finished = true;
        break;
      }

      if (autoMilestones && pool.milestones?.length) {
        for (const status of getMilestoneStatuses(pool, state)) {
          if (!status.ready) continue;
          claimMilestone(pack, pool, status.id, state);
          if (options.target.kind === 'item' && targetMetByOwned(state, baselineOwned)) {
            recordFinish(trialUnits, 'milestone');
            finished = true;
            break;
          }
        }
        if (finished) break;
      }

      if (
        autoSpark &&
        pool.spark &&
        options.target.kind === 'item' &&
        pool.spark.targetItemIds.includes(options.target.itemId)
      ) {
        while (getSparkPoints(state, pool) >= sparkCostFor(pool, options.target.itemId)) {
          const result = exchangeSpark(pack, pool, state, options.target.itemId);
          if (!result.ok) break;
          trialSparks += 1;
          totalSparks += 1;
          if (targetMetByOwned(state, baselineOwned)) {
            recordFinish(trialUnits, 'spark');
            finished = true;
            break;
          }
        }
        if (finished) break;
      }

      if (autoUseFreePulls && freeCurrencyId) {
        let safety = 0;
        while ((state.wallet[freeCurrencyId] || 0) >= 10 && safety < 50) {
          safety += 1;
          const bonusItems = pullFreeBonus(pack, pool, state, 10, freeCurrencyId, rng, {
            recordHistory: false,
            minRarityPerTen: freeMinRarity,
          });
          if (!bonusItems.length) break;
          totalSimulatedPulls += bonusItems.length;
          if (targetMatchesResults(state, baselineOwned, bonusItems)) {
            recordFinish(trialUnits, 'free');
            finished = true;
            break;
          }
        }
        if (finished) break;
      }

      if (isPoolClosed(state, pool)) {
        closedBeforeTarget += 1;
        finished = true;
        break;
      }
    }

    if (!finished) capped += 1;
    if (trialSparks > 0) sparkUsedTrials += 1;
    if ((trial + 1) % progressEvery === 0 || trial + 1 === trials) {
      onProgress?.((trial + 1) / trials, trial + 1);
    }
  }

  // 只在成功达成目标的样本中计算“完成抽数”分位数；cap/关池比例单独列出。
  const targetCum = (q: number): number | undefined => {
    if (achieved === 0) return undefined;
    const threshold = Math.ceil(achieved * q);
    let acc = 0;
    for (let p = 1; p <= maxPulls; p += 1) {
      acc += pullAt[p];
      if (acc >= threshold) return p;
    }
    return maxPulls;
  };

  const widthCandidates = [5, 10, 20, 25, 50, 100];
  const bucketWidth =
    widthCandidates.find((width) => Math.ceil(maxPulls / width) <= 36) ||
    Math.ceil(maxPulls / 30 / 50) * 50;
  const bucketCount = Math.ceil(maxPulls / bucketWidth);
  const histogram = Array.from({ length: bucketCount }, (_, index) => {
    const start = index * bucketWidth + 1;
    const end = Math.min(maxPulls, (index + 1) * bucketWidth);
    let count = 0;
    for (let p = start; p <= end; p += 1) count += pullAt[p];
    return { start, end, count, ratio: count / trials };
  });

  const mean = achieved > 0 ? achievedSum / achieved : 0;
  const variance = achieved > 1 ? Math.max(0, achievedSquareSum / achieved - mean * mean) : 0;
  const q50 = targetCum(0.5) ?? maxPulls;
  const q90 = targetCum(0.9) ?? maxPulls;
  const q95 = targetCum(0.95) ?? maxPulls;
  const eq = pool.pricingEquivalent || { currencyId: pack.pricing.currencyId, perUnit: pack.pricing.perPull };
  const perPull = eq.perUnit;

  let targetLabel = '';
  if (options.target.kind === 'item') {
    const copies = options.target.copies || 1;
    targetLabel = `获得 ${copies > 1 ? `${copies} 个 ` : ''}「${itemNameMap.get(options.target.itemId) || options.target.itemId}」`;
  } else if (options.target.kind === 'up') {
    targetLabel = `获得任一 ${pool.rarityLabels[String(options.target.rarity)] || options.target.rarity} UP`;
  } else {
    targetLabel = `获得任一 ${pool.rarityLabels[String(options.target.rarity)] || options.target.rarity} 物品`;
  }

  // 独立做“长期不中断抽卡”的稳态采样，避免“达成目标即停”对档位/UP 率造成截尾偏差。
  let longRun: MonteCarloResult['longRun'] = null;
  if (pool.lifecycle?.maxPulls === undefined && pool.lifecycle?.closeOnRarity === undefined) {
    const longState = createInitialState(pack);
    const longRng = new SeededRng(`${seed}:long-run`);
    const burnInPulls = 3000;
    const samplePulls = 200_000;
    for (let i = 0; i < burnInPulls; i += 1) applyPull(pack, pool, longState, longRng, { recordHistory: false });
    const longRarity: Record<string, number> = {};
    const longUpGroup: Record<string, number> = {};
    let targetItemCount = 0;
    const targetItemId = options.target.kind === 'item' ? options.target.itemId : undefined;
    for (let i = 0; i < samplePulls; i += 1) {
      const pull = applyPull(pack, pool, longState, longRng, { recordHistory: false });
      const rKey = String(pull.rarity);
      longRarity[rKey] = (longRarity[rKey] || 0) + 1;
      if (pull.isUp) longUpGroup[rKey] = (longUpGroup[rKey] || 0) + 1;
      if (targetItemId && pull.itemId === targetItemId) targetItemCount += 1;
    }
    const rarityRates: Record<string, number> = {};
    const upGroupRates: Record<string, number> = {};
    for (const rarity of Object.keys(pool.baseRates)) {
      rarityRates[rarity] = (longRarity[rarity] || 0) / samplePulls;
      upGroupRates[rarity] = (longUpGroup[rarity] || 0) / samplePulls;
    }
    longRun = {
      burnInPulls,
      samplePulls,
      rarityRates,
      upGroupRates,
      targetItemRate: targetItemId ? targetItemCount / samplePulls : undefined,
      targetItemName: targetItemId ? itemNameMap.get(targetItemId) || targetItemId : undefined,
    };
  }

  return {
    trials,
    seed,
    targetLabel,
    maxPulls,
    achievedTrials: achieved,
    achievedRate: achieved / trials,
    directFinishRate: direct / trials,
    sparkFinishRate: viaSpark / trials,
    milestoneFinishRate: viaMilestone / trials,
    freeFinishRate: viaFree / trials,
    unitLabel,
    itemsPerUnit,
    capRate: capped / trials,
    closedRate: closedBeforeTarget / trials,
    meanAchievedPulls: mean,
    stdAchievedPulls: Math.sqrt(variance),
    quantiles: {
      p50: targetCum(0.5),
      p75: targetCum(0.75),
      p90: targetCum(0.9),
      p95: targetCum(0.95),
      p99: targetCum(0.99),
    },
    currency: {
      currencyId: eq.currencyId,
      perPull,
      mean: mean * perPull,
      p50: q50 * perPull,
      p90: q90 * perPull,
      p95: q95 * perPull,
    },
    meanSparkExchanges: totalSparks / trials,
    sparkUsageRate: sparkUsedTrials / trials,
    longRun,
    histogram,
    censoredCount: capped + closedBeforeTarget,
    totalSimulatedPulls,
    durationMs: performance.now() - started,
  };
}
