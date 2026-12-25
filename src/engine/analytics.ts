import {
  applyPull,
  claimMilestone,
  createInitialState,
  exchangeSpark,
  freeBonusCurrencyId,
  freeBonusMinRarity,
  getMilestoneStatuses,
  getSparkPoints,
  isPoolClosed,
  lightCloneState,
  pityKey,
  pullFreeBonus,
  remainingPoolPulls,
  sparkCostFor,
} from './engine';
import { getMechanicPlugin, pluginStateKey } from './plugins';
import { SeededRng } from './rng';
import type {
  BannerConfig,
  BannerPack,
  EngineState,
  PullResult,
  TierCurvePoint,
  TierCurveResult,
} from './types';

export type { TierCurvePoint, TierCurveResult };

/** 精确计算“距离下一次获得该档或以上物品”的分布，不依赖模拟。 */
export function computeTierCurve(
  pool: BannerConfig,
  state: EngineState,
  rarity?: number,
  fromCurrent = true,
): TierCurveResult {
  const sortedPity = [...pool.pityRules].sort((a, b) => b.rarity - a.rarity);
  const targetRarity = rarity ?? sortedPity[0]?.rarity ?? Math.max(...Object.keys(pool.baseRates).map(Number));

  // 允许插件（如终末地武库申领包型保底）提供精确的专属解析曲线。
  for (const entry of pool.plugins || []) {
    if (entry.enabled === false) continue;
    const plugin = getMechanicPlugin(entry.id);
    if (!plugin?.computeTierCurve) continue;
    const pluginData = state.plugins[pluginStateKey(pool, entry)] || {};
    const customCurve = plugin.computeTierCurve({
      pool,
      state,
      pluginData,
      options: entry.options || {},
      rarity: targetRarity,
      fromCurrent,
    });
    if (customCurve) return customCurve;
  }

  const rule = pool.pityRules.find((r) => r.rarity === targetRarity);
  const startCounter = fromCurrent && rule ? state.pity[pityKey(pool, rule)] || 0 : 0;
  const baseRate = pool.baseRates[String(targetRarity)] ?? 0;
  const hasBoundedPity = Boolean(rule?.hardLimit || (rule?.softStartAt && rule?.softStep));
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

    if (survival < 1e-10 && k >= 100) break;
  }

  return {
    rarity: targetRarity,
    label: pool.rarityLabels[String(targetRarity)] || `${targetRarity} 档`,
    unitLabel: pool.unitLabel || '抽',
    startCounter,
    points,
    expectedFuturePulls: expected,
    quantiles,
    guaranteedWithinCap: hasBoundedPity && survival < 1e-10,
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
  /** 是否顺带运行 20 万抽长期稳态采样（默认 true 以兼容已有单测；互动规划器传 false 提速 5 倍）。 */
  includeLongRun?: boolean;
}

export interface ComboStageSpec {
  poolId: string;
  target: MonteCarloTarget;
}

export interface ComboMonteCarloOptions {
  stages: ComboStageSpec[];
  trials: number;
  maxPulls: number;
  seed?: string;
  initialState?: EngineState;
  autoSpark?: boolean;
  autoMilestones?: boolean;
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
  quantiles: { p25?: number; p50?: number; p75?: number; p90?: number; p95?: number; p99?: number };
  currency: { currencyId: string; perPull: number; mean: number; p50: number; p90: number; p95: number };
  meanSparkExchanges: number;
  sparkUsageRate: number;
  /** 累计达成概率曲线（用于“给定预算反查达成概率”滑块）。 */
  cdf: Array<{ units: number; rate: number }>;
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
  const template = options.initialState ? lightCloneState(options.initialState) : cleanState;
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
  const freeMinRarity = freeBonusMinRarity(pool);

  for (let trial = 0; trial < trials; trial += 1) {
    const state = lightCloneState(template);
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

  // 无条件分位数：按全部 trials 计算（而非仅按达成样本），与滑块达成率 CDF 严格一致！
  const targetCum = (q: number): number | undefined => {
    if (achieved === 0) return undefined;
    const threshold = Math.ceil(trials * q);
    if (achieved < threshold) return undefined;
    let acc = 0;
    for (let p = 1; p <= maxPulls; p += 1) {
      acc += pullAt[p];
      if (acc >= threshold) return p;
    }
    return undefined;
  };

  let maxObserved = 0;
  for (let p = maxPulls; p >= 1; p -= 1) {
    if (pullAt[p] > 0) {
      maxObserved = p;
      break;
    }
  }

  // 构建累计达成概率序列（<=1500 全保留，确保与分位数精确一致）
  const cdf: Array<{ units: number; rate: number }> = [];
  const cdfStep = maxPulls <= 1500 ? 1 : Math.ceil(maxPulls / 600);
  let cumCount = 0;
  for (let p = 1; p <= maxPulls; p += 1) {
    cumCount += pullAt[p];
    if (p === 1 || p === maxPulls || p % cdfStep === 0) {
      cdf.push({ units: p, rate: cumCount / trials });
    }
  }

  // 直方图范围裁剪至实际有样本的最大抽数（消除大段空白死区），让柱状图铺满画布且精度更高
  const histEnd = Math.max(1, maxObserved > 0 ? maxObserved : maxPulls);
  const widthCandidates = [1, 2, 5, 10, 20, 25, 50, 100];
  const bucketWidth =
    (histEnd <= 36 ? 1 : widthCandidates.find((width) => width >= 5 && Math.ceil(histEnd / width) <= 36)) ||
    Math.ceil(histEnd / 30 / 50) * 50;
  const bucketCount = Math.ceil(histEnd / bucketWidth);
  const histogram = Array.from({ length: bucketCount }, (_, index) => {
    const start = index * bucketWidth + 1;
    const end = Math.min(histEnd, (index + 1) * bucketWidth);
    let count = 0;
    for (let p = start; p <= end; p += 1) count += pullAt[p];
    return { start, end, count, ratio: count / trials };
  });

  const mean = achieved > 0 ? achievedSum / achieved : 0;
  const variance = achieved > 1 ? Math.max(0, achievedSquareSum / achieved - mean * mean) : 0;
  const q25 = targetCum(0.25);
  const q50 = targetCum(0.5);
  const q75 = targetCum(0.75);
  const q90 = targetCum(0.9);
  const q95 = targetCum(0.95);
  const q99 = targetCum(0.99);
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

  let longRun: MonteCarloResult['longRun'] = null;
  if (
    options.includeLongRun !== false &&
    pool.lifecycle?.maxPulls === undefined &&
    pool.lifecycle?.closeOnRarity === undefined
  ) {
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
      p25: q25,
      p50: q50,
      p75: q75,
      p90: q90,
      p95: q95,
      p99: q99,
    },
    currency: {
      currencyId: eq.currencyId,
      perPull,
      mean: mean * perPull,
      p50: (q50 ?? maxPulls) * perPull,
      p90: (q90 ?? maxPulls) * perPull,
      p95: (q95 ?? maxPulls) * perPull,
    },
    meanSparkExchanges: totalSparks / trials,
    sparkUsageRate: sparkUsedTrials / trials,
    cdf,
    longRun,
    histogram,
    censoredCount: capped + closedBeforeTarget,
    totalSimulatedPulls,
    durationMs: performance.now() - started,
  };
}

/**
 * 跨池联合规划蒙特卡洛（如角色池抽 1 只 UP + 武器池抽 1 把专武，即 0+1 / 2+1 真实联合分布）。
 */
export function runComboMonteCarlo(
  pack: BannerPack,
  options: ComboMonteCarloOptions,
  onProgress?: (ratio: number, completedTrials: number) => void,
): MonteCarloResult {
  const started = performance.now();
  const validStages = options.stages
    .map((s) => ({ ...s, pool: pack.pools.find((p) => p.id === s.poolId) }))
    .filter((s): s is ComboStageSpec & { pool: BannerConfig } => Boolean(s.pool));
  if (!validStages.length) {
    throw new Error('联合规划至少需要一个有效卡池');
  }

  const trials = Math.max(1, Math.min(500_000, Math.floor(options.trials)));
  const maxPulls = Math.max(1, Math.min(100_000, Math.floor(options.maxPulls)));
  const seed = options.seed || 'gacha-combo-default';
  const autoSpark = options.autoSpark ?? true;
  const autoMilestones = options.autoMilestones ?? true;
  const autoUseFreePulls = options.autoUseFreePulls ?? true;
  const rng = new SeededRng(seed);
  const template = options.initialState ? lightCloneState(options.initialState) : createInitialState(pack);
  const itemNameMap = new Map(pack.items.map((i) => [i.id, i.name]));

  const pullAt = new Uint32Array(maxPulls + 1);
  let achieved = 0;
  let capped = 0;
  let closedBeforeTarget = 0;
  let achievedSum = 0;
  let achievedSquareSum = 0;
  let totalSimulatedPulls = 0;
  const progressEvery = Math.max(1, Math.floor(trials / 30));

  for (let trial = 0; trial < trials; trial += 1) {
    const state = lightCloneState(template);
    let totalUnits = 0;
    let allStagesMet = true;
    let closedEarly = false;

    for (const stage of validStages) {
      const { pool, target } = stage;
      const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
      const baselineOwned = target.kind === 'item' ? state.owned[target.itemId] || 0 : 0;
      const copiesNeeded = target.kind === 'item' ? Math.max(1, Math.floor(target.copies || 1)) : 1;
      const freeCid = freeBonusCurrencyId(pool);
      const freeMinR = freeBonusMinRarity(pool);
      let stageMet = false;

      const checkMet = (items: PullResult[]) => {
        if (target.kind === 'item') return (state.owned[target.itemId] || 0) - baselineOwned >= copiesNeeded;
        if (target.kind === 'rarity') return items.some((r) => r.rarity === target.rarity);
        return items.some((r) => r.rarity === target.rarity && r.isUp);
      };

      while (totalUnits < maxPulls && !isPoolClosed(state, pool)) {
        const batch: PullResult[] = [];
        for (let k = 0; k < itemsPerUnit; k += 1) {
          if (remainingPoolPulls(state, pool) <= 0 || isPoolClosed(state, pool)) break;
          batch.push(applyPull(pack, pool, state, rng, { recordHistory: false }));
        }
        if (!batch.length) break;
        totalUnits += 1;
        totalSimulatedPulls += batch.length;

        if (checkMet(batch)) {
          stageMet = true;
          break;
        }
        if (autoMilestones && pool.milestones?.length) {
          for (const st of getMilestoneStatuses(pool, state)) {
            if (!st.ready) continue;
            claimMilestone(pack, pool, st.id, state);
            if (target.kind === 'item' && checkMet([])) {
              stageMet = true;
              break;
            }
          }
          if (stageMet) break;
        }
        if (autoSpark && pool.spark && target.kind === 'item' && pool.spark.targetItemIds.includes(target.itemId)) {
          while (getSparkPoints(state, pool) >= sparkCostFor(pool, target.itemId)) {
            const ex = exchangeSpark(pack, pool, state, target.itemId);
            if (!ex.ok) break;
            if (checkMet([])) {
              stageMet = true;
              break;
            }
          }
          if (stageMet) break;
        }
        if (autoUseFreePulls && freeCid) {
          let guard = 0;
          while ((state.wallet[freeCid] || 0) >= 10 && guard < 40) {
            guard += 1;
            const bonus = pullFreeBonus(pack, pool, state, 10, freeCid, rng, {
              recordHistory: false,
              minRarityPerTen: freeMinR,
            });
            if (!bonus.length) break;
            totalSimulatedPulls += bonus.length;
            if (checkMet(bonus)) {
              stageMet = true;
              break;
            }
          }
          if (stageMet) break;
        }
        if (isPoolClosed(state, pool)) {
          closedEarly = true;
          break;
        }
      }

      if (!stageMet) {
        allStagesMet = false;
        break;
      }
    }

    if (allStagesMet) {
      achieved += 1;
      pullAt[totalUnits] += 1;
      achievedSum += totalUnits;
      achievedSquareSum += totalUnits * totalUnits;
    } else if (closedEarly) {
      closedBeforeTarget += 1;
    } else {
      capped += 1;
    }

    if ((trial + 1) % progressEvery === 0 || trial + 1 === trials) {
      onProgress?.((trial + 1) / trials, trial + 1);
    }
  }

  const targetCum = (q: number): number | undefined => {
    if (achieved === 0) return undefined;
    const threshold = Math.ceil(trials * q);
    if (achieved < threshold) return undefined;
    let acc = 0;
    for (let p = 1; p <= maxPulls; p += 1) {
      acc += pullAt[p];
      if (acc >= threshold) return p;
    }
    return undefined;
  };

  let maxObserved = 0;
  for (let p = maxPulls; p >= 1; p -= 1) {
    if (pullAt[p] > 0) {
      maxObserved = p;
      break;
    }
  }

  const cdf: Array<{ units: number; rate: number }> = [];
  const cdfStep = maxPulls <= 1500 ? 1 : Math.ceil(maxPulls / 600);
  let cumCount = 0;
  for (let p = 1; p <= maxPulls; p += 1) {
    cumCount += pullAt[p];
    if (p === 1 || p === maxPulls || p % cdfStep === 0) cdf.push({ units: p, rate: cumCount / trials });
  }

  const histEnd = Math.max(1, maxObserved > 0 ? maxObserved : maxPulls);
  const widthCandidates = [5, 10, 20, 25, 50, 100];
  const bucketWidth =
    widthCandidates.find((w) => Math.ceil(histEnd / w) <= 36) || Math.ceil(histEnd / 30 / 50) * 50;
  const bucketCount = Math.ceil(histEnd / bucketWidth);
  const histogram = Array.from({ length: bucketCount }, (_, i) => {
    const start = i * bucketWidth + 1;
    const end = Math.min(histEnd, (i + 1) * bucketWidth);
    let count = 0;
    for (let p = start; p <= end; p += 1) count += pullAt[p];
    return { start, end, count, ratio: count / trials };
  });

  const mean = achieved > 0 ? achievedSum / achieved : 0;
  const variance = achieved > 1 ? Math.max(0, achievedSquareSum / achieved - mean * mean) : 0;
  const q25 = targetCum(0.25);
  const q50 = targetCum(0.5);
  const q75 = targetCum(0.75);
  const q90 = targetCum(0.9);
  const q95 = targetCum(0.95);
  const q99 = targetCum(0.99);
  const perPull = pack.pricing.perPull;

  const targetLabel = validStages
    .map((s) => {
      if (s.target.kind === 'item') {
        const c = s.target.copies || 1;
        return `${itemNameMap.get(s.target.itemId) || s.target.itemId} ×${c}`;
      }
      return s.pool.name;
    })
    .join(' + ');

  return {
    trials,
    seed,
    targetLabel: `联合目标：${targetLabel}`,
    maxPulls,
    achievedTrials: achieved,
    achievedRate: achieved / trials,
    directFinishRate: achieved / trials,
    sparkFinishRate: 0,
    milestoneFinishRate: 0,
    freeFinishRate: 0,
    unitLabel: validStages[0].pool.unitLabel || '抽',
    itemsPerUnit: 1,
    capRate: capped / trials,
    closedRate: closedBeforeTarget / trials,
    meanAchievedPulls: mean,
    stdAchievedPulls: Math.sqrt(variance),
    quantiles: {
      p25: q25,
      p50: q50,
      p75: q75,
      p90: q90,
      p95: q95,
      p99: q99,
    },
    currency: {
      currencyId: pack.pricing.currencyId,
      perPull,
      mean: mean * perPull,
      p50: (q50 ?? maxPulls) * perPull,
      p90: (q90 ?? maxPulls) * perPull,
      p95: (q95 ?? maxPulls) * perPull,
    },
    meanSparkExchanges: 0,
    sparkUsageRate: 0,
    cdf,
    longRun: null,
    histogram,
    censoredCount: capped + closedBeforeTarget,
    totalSimulatedPulls,
    durationMs: performance.now() - started,
  };
}
