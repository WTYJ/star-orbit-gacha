import { describe, expect, it } from 'vitest';
import {
  applyPull,
  claimMilestone,
  clearPoolHistory,
  createInitialState,
  estimateWalletUnits,
  exchangeSpark,
  getMilestoneStatuses,
  pityKey,
  pullMany,
  pullUntil,
  resetPoolCounters,
  resolveTierDetails,
  selectionKey,
  setPoolSelection,
  setSparkPoints,
  guaranteeKey,
} from '../engine';
import { computeTierCurve, runComboMonteCarlo, runMonteCarlo } from '../analytics';
import type { RandomSource } from '../rng';
import type { BannerPack } from '../types';
import { validateBannerPack } from '../validation';
import { allBuiltinPacks, deepClone, labPack, refArknightsPack, refMihoyoCharacterPack } from '../../presets';

class SequenceRng implements RandomSource {
  private index = 0;
  constructor(private values: number[], private fallback = 0) {}
  next(): number {
    const value = this.values[this.index] ?? this.fallback;
    this.index += 1;
    return value;
  }
}

const getPool = (pack: BannerPack, id: string) => {
  const pool = pack.pools.find((p) => p.id === id);
  if (!pool) throw new Error(`missing pool ${id}`);
  return pool;
};

describe('内置预设与配置校验', () => {
  it('所有内置预设都通过 JSON Schema 和跨字段引用校验', () => {
    for (const pack of allBuiltinPacks) {
      const result = validateBannerPack(pack);
      expect(result.issues, `${pack.id}: ${JSON.stringify(result.issues)}`).toEqual([]);
      expect(result.success).toBe(true);
    }
  });

  it('能拦截错误的 UP 稀有度、概率和不为 1 与未知插件', () => {
    const bad = deepClone(labPack);
    bad.pools[0].baseRates['5'] = 0.2;
    bad.pools[0].featuredRules[0].upItemIds = ['lab-c4-1'];
    bad.pools[0].plugins = [{ id: 'not-exist' }];
    const result = validateBannerPack(bad);
    expect(result.success).toBe(false);
    expect(result.issues.map((i) => i.message).join('\n')).toMatch(/概率之和/);
    expect(result.issues.map((i) => i.message).join('\n')).toMatch(/稀有度与规则档位不一致/);
    expect(result.issues.map((i) => i.message).join('\n')).toMatch(/未注册/);
  });

  it('校验器能拦截未知 cost.ten 货币、重复 itemIds、孤儿 itemWeights 与非法 ownedBefore 区间', () => {
    const bad = deepClone(labPack);
    bad.pools[0].cost.ten = { ghostCurrency: 10 };
    bad.pools[0].itemIds.push(bad.pools[0].itemIds[0]);
    bad.pools[0].itemWeights = { 'non-existent-item': 5 };
    bad.pools[0].rewardRules = [
      { id: 'bad-range', rarity: 4, ownedBeforeMin: 5, ownedBeforeMax: 2, give: { stardust: 1 } },
    ];
    const result = validateBannerPack(bad);
    expect(result.success).toBe(false);
    const msg = result.issues.map((i) => i.message).join('\n');
    expect(msg).toMatch(/十连消耗引用未知货币/);
    expect(msg).toMatch(/重复物品 ID/);
    expect(msg).toMatch(/itemWeights/);
    expect(msg).toMatch(/ownedBeforeMin/);
  });
});

describe('逐抽结算：互斥档位概率与多档保底', () => {
  it('第 10 抽必出 4 星或以上，且 P(4★)=1-P(5★)', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    pool.pityRules[0].softStartAt = undefined;
    pool.pityRules[0].softStep = undefined;
    const state = createInitialState(pack);
    const rng = new SequenceRng([], 0.5); // 0.5 落在普通 3★ 区间
    for (let i = 0; i < 9; i += 1) {
      expect(applyPull(pack, pool, state, rng).rarity).toBe(3);
    }
    const details = resolveTierDetails(pool, state);
    const d5 = details.find((d) => d.rarity === 5)!;
    const d4 = details.find((d) => d.rarity === 4)!;
    expect(d5.marginalProbability).toBeCloseTo(0.006, 10);
    expect(d4.marginalProbability).toBeCloseTo(0.994, 10);
    expect(applyPull(pack, pool, state, rng).rarity).toBe(4);
  });

  it('出 5★ 同时清零 5★ 与 4★ 计数，但不会吃掉“下一个 4★ 必为 UP”状态', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    pool.pityRules[0].softStartAt = undefined;
    pool.pityRules[0].softStep = undefined;
    const state = createInitialState(pack);
    // 先垫 4 抽未出 5，再出非 UP 4★
    const seq = [0.5, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0.02, 0.99, 0.1, 0, 0.99, 0.2, 0.02, 0.3];
    const rng = new SequenceRng(seq);
    applyPull(pack, pool, state, rng);
    applyPull(pack, pool, state, rng);
    applyPull(pack, pool, state, rng);
    applyPull(pack, pool, state, rng);
    const offFour = applyPull(pack, pool, state, rng);
    expect(offFour.rarity).toBe(4);
    expect(offFour.isUp).toBe(false);
    const f4 = pool.featuredRules[1];
    const f5 = pool.featuredRules[0];
    const p5Key = pityKey(pool, pool.pityRules[0]);
    const p4Key = pityKey(pool, pool.pityRules[1]);
    expect(state.pity[p5Key]).toBe(5);
    expect(state.pity[p4Key]).toBe(0);
    expect(state.guarantee[guaranteeKey(pool, f4)]).toBe(true);

    const five = applyPull(pack, pool, state, rng);
    expect(five.rarity).toBe(5);
    expect(state.pity[p5Key]).toBe(0);
    expect(state.pity[p4Key]).toBe(0);
    expect(state.guarantee[guaranteeKey(pool, f5)]).toBe(true);
    expect(state.guarantee[guaranteeKey(pool, f4)]).toBe(true);

    const guaranteedFour = applyPull(pack, pool, state, rng);
    expect(guaranteedFour.rarity).toBe(4);
    expect(guaranteedFour.isUp).toBe(true);
    expect(guaranteedFour.usedGuarantee).toBe(true);
    expect(state.guarantee[guaranteeKey(pool, f4)]).toBe(false);
  });

  it('无软保底时第 90 抽严格 100% 出金，软保底分段从指定抽数递增', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    pool.pityRules[0].softStartAt = undefined;
    pool.pityRules[0].softStep = undefined;
    const state = createInitialState(pack);
    const rng = new SequenceRng([], 0.9);
    for (let i = 0; i < 89; i += 1) applyPull(pack, pool, state, rng);
    const last = applyPull(pack, pool, state, rng);
    expect(last.rarity).toBe(5);
    expect(last.isHardPity).toBe(true);
    expect(last.tierRate).toBe(1);

    pool.pityRules[0] = { rarity: 5, hardLimit: 90, softStartAt: 74, softStep: 0.06 };
    const clean = createInitialState(pack);
    clean.pity[pityKey(pool, pool.pityRules[0])] = 72;
    expect(resolveTierDetails(pool, clean).find((d) => d.rarity === 5)!.marginalProbability).toBeCloseTo(0.006, 6);
    clean.pity[pityKey(pool, pool.pityRules[0])] = 73;
    expect(resolveTierDetails(pool, clean).find((d) => d.rarity === 5)!.marginalProbability).toBeCloseTo(0.066, 6);
  });
});

describe('跨池继承、定轨、插件与生命周期', () => {
  it('两个当期角色池共享 5★/4★ 计数与大保底，并各自使用自己的 UP 列表', () => {
    const pack = deepClone(labPack);
    pack.pools.forEach((p) => {
      p.pityRules[0].softStartAt = undefined;
      p.pityRules[0].softStep = undefined;
    });
    const poolA = getPool(pack, 'lab-up-frost');
    const poolB = getPool(pack, 'lab-up-ember');
    const state = createInitialState(pack);
    const rng = new SequenceRng([0.02, 0.99, 0.1]);
    const offA = applyPull(pack, poolA, state, rng);
    expect(offA.isUp).toBe(false);

    // 切到 B：B 的下一次 4★ 必为 B 自己的三个 UP 之一
    const bFour = applyPull(pack, poolB, state, new SequenceRng([0.02, 0.99, 0.99]));
    expect(bFour.rarity).toBe(4);
    expect(bFour.isUp).toBe(true);
    expect(poolB.featuredRules[1].upItemIds).toContain(bFour.itemId);
    expect(pityKey(poolA, poolA.pityRules[0])).toBe(pityKey(poolB, poolB.pityRules[0]));
  });

  it('武器定轨：非定轨 5★ 后命定值满 1，下一 5★ 必为定轨目标；切换定轨清零命定值', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-weapon');
    pool.pityRules[0].softStartAt = undefined;
    pool.pityRules[0].softStep = undefined;
    const state = createInitialState(pack);
    // 先中一把“另一把 UP”（非定轨）：tier rng 0，75% 组判定 0.5，组内加权选第二个 rng 0.6
    const first = applyPull(pack, pool, state, new SequenceRng([0, 0.5, 0.6]));
    expect(first.rarity).toBe(5);
    expect(first.itemId).toBe('lab-w-2');
    expect(first.offFate).toBe(true);
    expect(state.fatePoints[`${pool.id}::rarity:5::fate`]).toBe(1);

    setPoolSelection(pool, state, 5, 'lab-w-2');
    expect(state.fatePoints[`${pool.id}::rarity:5::fate`]).toBe(0);
    expect(state.selections[selectionKey(pool, 5)]).toBe('lab-w-2');
  });

  it('无软保底的 5★ 连歪周期保护：连续三次“先歪后大保底”后下一金强制 UP', () => {
    const pack = deepClone(refMihoyoCharacterPack);
    const pool = getPool(pack, 'ref-char-a');
    const plugin = pool.plugins!.find((p) => p.id === 'capturing-radiance')!;
    plugin.options = { rarity: 5, consecutiveDelayedCycles: 3, randomChance: 0 };
    pool.pityRules[0].softStartAt = undefined;
    pool.pityRules[0].softStep = undefined;
    const state = createInitialState(pack);
    const p5Rule = pool.pityRules[0];

    for (let cycle = 0; cycle < 3; cycle += 1) {
      state.pity[pityKey(pool, p5Rule)] = 89;
      const off = applyPull(pack, pool, state, new SequenceRng([0, 0.99, 0.1]));
      expect(off.isUp).toBe(false);
      state.pity[pityKey(pool, p5Rule)] = 89;
      const guaranteed = applyPull(pack, pool, state, new SequenceRng([0, 0.2]));
      expect(guaranteed.isUp).toBe(true);
      expect(guaranteed.usedGuarantee).toBe(true);
    }

    state.pity[pityKey(pool, p5Rule)] = 89;
    const rescued = applyPull(pack, pool, state, new SequenceRng([0, 0.3]));
    expect(rescued.isUp).toBe(true);
    expect(rescued.tags.some((t) => t.includes('连续延迟获取保护'))).toBe(true);
    expect(state.guarantee[guaranteeKey(pool, pool.featuredRules[0])]).toBe(false);
  });

  it('新手池前 5 次十连 8 折，第 50 抽硬保底后关池', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-newbie');
    const state = createInitialState(pack);
    const outcome = pullMany(pack, pool, state, 50, new SequenceRng([], 0.99), {
      mode: 'ten',
      free: false,
    });
    expect(outcome.completed).toBe(50);
    expect(outcome.closedDuringBatch).toBe(true);
    expect(state.closedPools[pool.id]).toBe(true);
    // 5 次十连每次都打 8 折，共 5×8=40 张券
    expect(outcome.spent.standardTicket).toBe(40);
    expect(outcome.results.at(-1)?.rarity).toBe(5);
    expect(pullMany(pack, pool, state, 10, new SequenceRng([], 0.5), { mode: 'ten' }).completed).toBe(0);
  });
});

describe('井票、交换所分档价格、里程碑与统计', () => {
  it('支持同一交换所不同物品不同井价，里程碑赠送与井兑换不影响抽数保底', () => {
    const pack = deepClone(refArknightsPack);
    const pool = getPool(pack, 'ak-limited-now');
    const state = createInitialState(pack);
    setSparkPoints(state, pool, 200);
    expect(exchangeSpark(pack, pool, state, 'ak-up-new-limited').ok).toBe(false);
    expect(exchangeSpark(pack, pool, state, 'ak-past-limited-a').ok).toBe(true);
    expect(state.wallet.contract).toBe(0);

    // 用可复现抽卡补到 300 抽
    pullMany(pack, pool, state, 300, new SequenceRng([], 0.5), { free: true, recordHistory: false });
    // 中途出了 6★ 不影响 300 次累计里程碑计数
    const status = getMilestoneStatuses(pool, state).find((m) => m.id === 'ak-300-extra')!;
    expect(status.scopePulls).toBe(300);
    expect(status.ready).toBe(true);
    const contractBefore = state.wallet.contract || 0;
    const ownedBefore = state.owned['ak-up-new-limited'] || 0;
    expect(claimMilestone(pack, pool, 'ak-300-extra', state).ok).toBe(true);
    expect(state.owned['ak-up-new-limited']).toBe(ownedBefore + 1);
    expect(state.wallet.contract || 0).toBe(contractBefore);
  });

  it('蒙特卡洛种子可复现，精确分布累计概率收敛到 1', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    const curve = computeTierCurve(pool, createInitialState(pack));
    expect(curve.quantiles.p50!).toBeLessThanOrEqual(90);
    expect(curve.quantiles.p99!).toBeLessThanOrEqual(90);
    expect(curve.guaranteedWithinCap).toBe(true);
    expect(curve.expectedFuturePulls).toBeGreaterThan(20);

    const options = {
      target: { kind: 'item' as const, itemId: 'lab-c5-1', copies: 1 },
      trials: 600,
      maxPulls: 600,
      seed: 'repro-seed',
      autoSpark: false,
    };
    const a = runMonteCarlo(pack, pool, options);
    const b = runMonteCarlo(pack, pool, options);
    expect(a.meanAchievedPulls).toBe(b.meanAchievedPulls);
    expect(a.histogram).toEqual(b.histogram);
    expect(a.achievedRate).toBeGreaterThan(0.99);

    const fast = runMonteCarlo(pack, pool, { ...options, includeLongRun: false });
    expect(fast.longRun).toBeNull();
    expect(fast.achievedRate).toBeGreaterThan(0.99);
  });
});

describe('玩家高频操作辅助函数：单池清空、抽到出金/UP、预算折算与 0+1 联算', () => {
  it('clearPoolHistory 仅移除指定卡池记录，并可按选项保留或重置保底与重开新手池', () => {
    const pack = deepClone(labPack);
    const poolA = getPool(pack, 'lab-up-frost');
    const poolWeapon = getPool(pack, 'lab-weapon');
    const poolNewbie = getPool(pack, 'lab-newbie');
    const state = createInitialState(pack);

    pullMany(pack, poolA, state, 12, new SequenceRng([], 0.5), { free: true });
    pullMany(pack, poolWeapon, state, 7, new SequenceRng([], 0.5), { free: true });
    expect(state.history).toHaveLength(19);
    const pityABefore = state.pity[pityKey(poolA, poolA.pityRules[0])];
    expect(pityABefore).toBe(12);

    // 仅清空 poolA 记录，保留垫刀与池进度计数
    const removed = clearPoolHistory(poolA, state, { resetCounters: false });
    expect(removed).toBe(12);
    expect(state.history).toHaveLength(7);
    expect(state.history.every((h) => h.poolId === poolWeapon.id)).toBe(true);
    expect(state.poolPulls[poolA.id]).toBe(12);
    expect(state.poolPulls[poolWeapon.id]).toBe(7);
    expect(state.totalPulls).toBe(7);
    expect(state.pity[pityKey(poolA, poolA.pityRules[0])]).toBe(12);

    // 清空记录 + 重置保底：同时归零垫刀与池抽数
    pullMany(pack, poolA, state, 5, new SequenceRng([], 0.5), { free: true });
    const removed2 = clearPoolHistory(poolA, state, { resetCounters: true });
    expect(removed2).toBe(5);
    expect(state.poolPulls[poolA.id]).toBe(0);
    expect(state.pity[pityKey(poolA, poolA.pityRules[0])]).toBe(0);

    // 关闭新手池后调用 resetPoolCounters 应可重新开放新手池
    pullMany(pack, poolNewbie, state, 50, new SequenceRng([], 0.99), { mode: 'ten', free: true });
    expect(state.closedPools[poolNewbie.id]).toBe(true);
    resetPoolCounters(poolNewbie, state);
    expect(state.closedPools[poolNewbie.id]).toBe(false);
    expect(state.poolPulls[poolNewbie.id]).toBe(0);
    expect(pullMany(pack, poolNewbie, state, 10, new SequenceRng([], 0.5), { mode: 'ten', free: true }).completed).toBe(10);
  });

  it('pullUntil 支持一键抽到出金与一键抽到 UP，并在达成瞬间停止', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    const state = createInitialState(pack);
    const goldOut = pullUntil(pack, pool, state, new SequenceRng([], 0.99), 'topRarity', { free: true });
    expect(goldOut.targetHit).toBe(true);
    expect(goldOut.results.at(-1)?.rarity).toBe(5);
    expect(goldOut.completedUnits).toBeLessThanOrEqual(90);

    const state2 = createInitialState(pack);
    const upOut = pullUntil(pack, pool, state2, new SequenceRng([], 0.99), 'up', { free: true });
    expect(upOut.targetHit).toBe(true);
    expect(upOut.results.at(-1)?.rarity).toBe(5);
    expect(upOut.results.at(-1)?.isUp).toBe(true);
    expect(upOut.completedUnits).toBeLessThanOrEqual(180);
  });

  it('estimateWalletUnits 能正确合并直接抽票与主货币折算并给出余数', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    const state = createInitialState(pack);
    const ticketCid = Object.keys(pool.cost.single)[0];
    const exRule = pack.exchangeRules.find((r) => r.to === ticketCid)!;
    state.wallet[exRule.from] = exRule.fromAmount * 10 + 80; // 10 抽余 80
    state.wallet[ticketCid] = 15;
    const est = estimateWalletUnits(pack, pool, state);
    expect(est.directTicketUnits).toBe(15);
    expect(est.convertedUnits).toBe(10);
    expect(est.totalUnits).toBe(25);
    expect(est.remainderPrimary).toBe(80);
  });

  it('runComboMonteCarlo 支持跨角色池 + 武器池 0+1 联合模拟且种子可复现', () => {
    const pack = deepClone(labPack);
    const opts = {
      stages: [
        { poolId: 'lab-up-frost', target: { kind: 'item' as const, itemId: 'lab-c5-1', copies: 1 } },
        { poolId: 'lab-weapon', target: { kind: 'item' as const, itemId: 'lab-w-1', copies: 1 } },
      ],
      trials: 400,
      maxPulls: 400,
      seed: 'combo-01',
    };
    const r1 = runComboMonteCarlo(pack, opts);
    const r2 = runComboMonteCarlo(pack, opts);
    expect(r1.achievedRate).toBeGreaterThan(0.95);
    expect(r1.meanAchievedPulls).toBe(r2.meanAchievedPulls);
    expect(r1.quantiles.p50).toBeGreaterThan(50);
    expect(r1.targetLabel).toContain('+');
  });

  it('无条件分位数与 CDF 达成率严格自洽：达不到 90% 时绝不给出虚假 p90', () => {
    const pack = deepClone(labPack);
    const pool = getPool(pack, 'lab-up-frost');
    // 故意把 maxPulls 设到 80（低于 90% 达成率），验证 p90 必须返回 undefined，且 p50 与 CDF 精确一致
    const res = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: 'lab-c5-1', copies: 1 },
      trials: 1000,
      maxPulls: 80,
      seed: 'strict-quantile-check',
      includeLongRun: false,
    });
    expect(res.achievedRate).toBeLessThan(0.9);
    expect(res.quantiles.p90).toBeUndefined();
    if (res.quantiles.p50 !== undefined) {
      const rateAtP50 = res.cdf.find((pt) => pt.units === res.quantiles.p50)?.rate ?? 0;
      const rateBeforeP50 = res.cdf.find((pt) => pt.units === res.quantiles.p50! - 1)?.rate ?? 0;
      expect(rateAtP50).toBeGreaterThanOrEqual(0.5);
      expect(rateBeforeP50).toBeLessThan(0.5);
    }
  });
});
