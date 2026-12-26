import type { BeforeRarityRollContext } from '../../engine/plugins';
import type { EngineState } from '../../engine/types';

export function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

export function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

export function getSharedPluginBucket(state: EngineState, key: string): Record<string, unknown> {
  if (!state.plugins[key]) state.plugins[key] = {};
  return state.plugins[key];
}

/** 覆写高稀有度概率时严格保留 4★/A 级 10 抽硬保底，防止 3★/B 级概率泄漏。 */
export function redistributeLowerTiers(
  ctx: BeforeRarityRollContext,
  topRarity: number,
  topProb: number,
): Record<number, number> {
  const remaining = Math.max(0, 1 - topProb);
  const rule4 = ctx.pool.pityRules.find((r) => r.rarity === 4);
  const is4Hard = Boolean(rule4?.hardLimit && (ctx.pityCounters[4] ?? 0) + 1 >= rule4.hardLimit);
  const base4 = ctx.marginalProbabilities[4] ?? ctx.pool.baseRates['4'] ?? 0.06;
  const p4 = is4Hard ? remaining : Math.min(remaining, base4);
  return { [topRarity]: topProb, 4: p4, 3: Math.max(0, remaining - p4) };
}
