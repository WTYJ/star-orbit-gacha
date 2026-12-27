import { carryGroupOf } from '../../engine/engine';
import type { BannerConfig, BannerPack, PullResult } from '../../engine/types';

export interface GoldDropEntry {
  seq: number;
  poolId: string;
  poolName: string;
  name: string;
  interval: number;
  isUp: boolean;
  usedGuarantee: boolean;
  rarity: number;
}

export interface GoldTimelineSummary {
  drops: GoldDropEntry[];
  total: number;
  avg: number;
  nonGuarCount: number;
  nonGuarWinRate: number;
}

/**
 * 按真实共享保底组（carryGroup）追踪每次高星出货的间隔抽数，
 * 避免“在池 1 垫 50 抽、切到同组池 2 第 25 抽出金”被误算为 25 抽。
 */
export function computeGoldTimeline(
  pack: BannerPack,
  activePool: BannerConfig,
  history: PullResult[],
  topRarity: number,
  poolOnly: boolean,
): GoldTimelineSummary {
  const poolById = new Map(pack.pools.map((p) => [p.id, p]));
  const pullsByGroup = new Map<string, number>();
  const allDrops: GoldDropEntry[] = [];

  for (const p of history) {
    if (p.isFreeBonus) continue;
    const srcPool = poolById.get(p.poolId);
    const groupKey = srcPool ? carryGroupOf(srcPool) : p.poolId;
    const nextCount = (pullsByGroup.get(groupKey) || 0) + 1;
    if (p.rarity === topRarity) {
      allDrops.push({
        seq: p.seq,
        poolId: p.poolId,
        poolName: srcPool?.name || p.poolId,
        name: p.name,
        interval: nextCount,
        isUp: p.isUp,
        usedGuarantee: p.usedGuarantee,
        rarity: p.rarity,
      });
      pullsByGroup.set(groupKey, 0);
    } else {
      pullsByGroup.set(groupKey, nextCount);
    }
  }

  const scoped = poolOnly ? allDrops.filter((d) => d.poolId === activePool.id) : allDrops;
  const avg = scoped.length ? scoped.reduce((sum, d) => sum + d.interval, 0) / scoped.length : 0;
  const nonGuar = scoped.filter((d) => !d.usedGuarantee);
  const nonGuarWinRate = nonGuar.length ? nonGuar.filter((d) => d.isUp).length / nonGuar.length : 0;

  return {
    drops: [...scoped].reverse().slice(0, 80),
    total: scoped.length,
    avg,
    nonGuarCount: nonGuar.length,
    nonGuarWinRate,
  };
}
