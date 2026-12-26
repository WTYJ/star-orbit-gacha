import {
  fateKey,
  getSparkPoints,
  guaranteeKey,
  pityKey,
} from '../../engine/engine';
import { inspectPoolPlugins } from '../../engine/plugins';
import type { BannerConfig, BannerPack, EngineState, ItemDef } from '../../engine/types';

export type GoalPreset = '0+0' | '0+1' | '1+1' | '2+1' | '6+1' | 'weapon1' | 'up1' | 'up2' | 'up6' | 'custom';

export function getTopFeaturedItemId(pool: BannerConfig): string | undefined {
  const topRule = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
  return topRule?.upItemIds[0];
}

export function activePoolPlugins(pool: BannerConfig) {
  return (pool.plugins || []).filter((p) => p.enabled !== false);
}

export function getPluginHardCap(pool: BannerConfig): number | undefined {
  for (const p of activePoolPlugins(pool)) {
    if (p.id === 'sp-non-reset-pity' && typeof p.options?.hardLimit === 'number') return p.options.hardLimit;
    if (p.id === 'nte-arc-research' && typeof p.options?.upHardLimit === 'number') return p.options.upHardLimit;
    if (p.id === 'nte-board-pity' && typeof p.options?.hardLimit === 'number') return p.options.hardLimit;
  }
  return undefined;
}

export function getPluginSoftStart(pool: BannerConfig): number | undefined {
  for (const p of activePoolPlugins(pool)) {
    if (p.id === 'sp-non-reset-pity' && typeof p.options?.softStartAt === 'number') return p.options.softStartAt;
    if (p.id === 'nte-board-pity' && typeof p.options?.transformAt === 'number') return p.options.transformAt;
  }
  return undefined;
}

export function isGuaranteedUpCurve(pool: BannerConfig): boolean {
  return activePoolPlugins(pool).some(
    (p) => p.id === 'sp-non-reset-pity' || (p.id === 'nte-board-pity' && Boolean(p.options?.guaranteedUp)),
  );
}

export function hasStrongUpCap(pool: BannerConfig): boolean {
  const topRule = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
  if (!topRule) return true;
  if (topRule.selectable || topRule.guaranteeEnabled || topRule.chance >= 1) return true;
  if (pool.fate || pool.spark) return true;
  return getPluginHardCap(pool) !== undefined;
}

export function safeMaxPullsForPool(pool: BannerConfig, copies: number, hasConsumedOneTimeCap = false): number {
  const isBundle = (pool.itemsPerUnit || 1) > 1;
  if (isBundle) return Math.min(200, Math.max(36, copies * 24));
  if (pool.lifecycle?.maxPulls) return Math.ceil(pool.lifecycle.maxPulls / (pool.itemsPerUnit || 1));

  const topPity = [...pool.pityRules].sort((a, b) => b.rarity - a.rarity)[0]?.hardLimit ?? 100;
  const sparkMax = pool.spark?.cost ?? 0;
  // 无连锁大保底的池（如方舟标准双 UP、终末地首金之后或多只目标）尾部较长，必须给足上限，杜绝截尾失真！
  const hasOneTimePluginCap = activePoolPlugins(pool).some(
    (p) => p.id === 'ef-headhunt-guarantees' || p.id === 'ak-selector-pity',
  );
  const uncappedTail =
    !hasStrongUpCap(pool) && (!hasOneTimePluginCap || hasConsumedOneTimeCap || copies > 1);
  if (uncappedTail) {
    return Math.min(4000, Math.max(600, Math.ceil(topPity * 7 * copies)));
  }
  const perCopy = Math.max(topPity * 2.4, sparkMax * 1.15, 220);
  return Math.min(3600, Math.max(240, Math.ceil(perCopy * copies)));
}

/**
 * 仅当当前选中的是限定/联动角色池或同币种专武池时，才启用「角色 + 专武」跨池联算；
 * 选中常驻池 / 新手池 / 邦布池时返回 null，严格测算当前所选卡池本身。
 */
export function detectComboPools(
  pack: BannerPack,
  pool: BannerConfig,
): { charPool: BannerConfig; weaponPool: BannerConfig } | null {
  const isCharEvent = (p: BannerConfig) =>
    (p.poolCategory === 'limited' ||
      p.poolCategory === 'collab' ||
      (!p.poolCategory && !p.fate && p.featuredRules.length > 0)) &&
    (p.itemsPerUnit || 1) === 1 &&
    Boolean(getTopFeaturedItemId(p));
  const isCompatWeapon = (p: BannerConfig) =>
    (p.poolCategory === 'weapon' || Boolean(p.fate)) &&
    (p.itemsPerUnit || 1) === 1 &&
    Boolean(getTopFeaturedItemId(p)) &&
    (!p.pricingEquivalent || p.pricingEquivalent.currencyId === pack.pricing.currencyId);

  if (!isCharEvent(pool) && !isCompatWeapon(pool)) return null;
  const charPool = isCharEvent(pool) ? pool : pack.pools.find(isCharEvent);
  const weaponPool = isCompatWeapon(pool) ? pool : pack.pools.find((p) => p.id !== charPool?.id && isCompatWeapon(p));
  if (!charPool || !weaponPool || charPool.id === weaponPool.id) return null;
  return { charPool, weaponPool };
}

export function defaultBudgetForPool(pool: BannerConfig): number {
  const isBundle = (pool.itemsPerUnit || 1) > 1;
  if (isBundle) return 8;
  const topFeat = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
  const topHard = [...pool.pityRules].sort((a, b) => b.rarity - a.rarity)[0]?.hardLimit;
  const pluginHard = getPluginHardCap(pool);
  if (!topFeat) {
    return Math.min(90, pool.lifecycle?.maxPulls ?? topHard ?? pluginHard ?? 90);
  }
  if (pluginHard) return pluginHard;
  if ((topFeat.chance >= 1 || topFeat.selectable) && topHard) {
    return Math.min(120, topHard);
  }
  return 120;
}

export function getPityCurveRarities(pool: BannerConfig): number[] {
  const topR = Math.max(...Object.keys(pool.baseRates).map(Number));
  const hasTopPlugin =
    getPluginHardCap(pool) !== undefined ||
    activePoolPlugins(pool).some((p) => p.id === 'ef-arsenal');
  const fromPity = pool.pityRules.map((r) => r.rarity);
  if (fromPity.length) {
    return [...new Set([...(hasTopPlugin ? [topR] : []), ...fromPity])].sort((a, b) => b - a);
  }
  return Object.keys(pool.baseRates).map(Number).sort((a, b) => b - a).slice(0, 2);
}

export function getQuickBudgetChips(isBundle: boolean, isComboActive: boolean, maxObserved?: number): number[] {
  if (isBundle) {
    return maxObserved && maxObserved <= 10 ? [4, 6, 8, 10] : [4, 8, 12, 18];
  }
  if (maxObserved && maxObserved <= 85) return [...new Set([30, 50, 70, maxObserved])];
  if (maxObserved && maxObserved <= 105) return [...new Set([40, 66, 80, maxObserved])];
  if (maxObserved && maxObserved <= 125) return [...new Set([40, 80, 100, maxObserved])];
  if (isComboActive || (maxObserved && maxObserved > 260)) return [160, 240, 320, 420];
  return [80, 120, 160, 180];
}

export function buildTargetOptions(pack: BannerPack, pool: BannerConfig): Array<{ value: string; label: string }> {
  const options: Array<{ value: string; label: string }> = [];
  for (const rule of [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)) {
    for (const id of rule.upItemIds) {
      const item = pack.items.find((i) => i.id === id);
      options.push({
        value: `item:${id}`,
        label: `${pool.rarityLabels[String(rule.rarity)] || `${rule.rarity}★`} UP：${item?.name || id}`,
      });
    }
  }
  for (const rule of pool.featuredRules) {
    options.push({
      value: `up:${rule.rarity}`,
      label: `任一 ${pool.rarityLabels[String(rule.rarity)] || `${rule.rarity}★`} UP`,
    });
  }
  for (const rarityText of Object.keys(pool.baseRates).sort((a, b) => Number(b) - Number(a))) {
    options.push({
      value: `rarity:${rarityText}`,
      label: `任一 ${pool.rarityLabels[rarityText] || `${rarityText}★`}`,
    });
  }
  return options;
}

export function summarizePoolState(
  pack: BannerPack,
  pl: BannerConfig,
  state: EngineState,
  itemMap: Map<string, ItemDef>,
  prefix = '',
): string {
  const parts: string[] = [];
  const topRule = [...pl.pityRules].sort((a, b) => b.rarity - a.rarity)[0];
  if (topRule) {
    parts.push(`${prefix}垫 ${state.pity[pityKey(pl, topRule)] || 0}`);
  }
  const topFeat = [...pl.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
  if (topFeat?.guaranteeEnabled) {
    const guar = Boolean(state.guarantee[guaranteeKey(pl, topFeat)]);
    parts.push(guar ? '大保底' : '小保底');
  }
  if (pl.fate) {
    parts.push(`命定 ${state.fatePoints[fateKey(pl, pl.fate.rarity)] || 0}/${pl.fate.maxPoints}`);
  }
  if (pl.spark) {
    const pts = getSparkPoints(state, pl);
    if (pts > 0) parts.push(`井票 ${pts}/${pl.spark.cost}`);
  }
  const plug = inspectPoolPlugins(pack, pl, state, itemMap);
  for (const m of plug.metrics) {
    const label = m.shortLabel || m.title;
    parts.push(`${label} ${m.value}${m.unit || ''}`);
  }
  return parts.join(' · ') || '初始进度';
}
