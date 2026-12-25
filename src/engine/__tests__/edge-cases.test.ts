import { describe, expect, it } from 'vitest';
import {
  createInitialState,
  getSparkPoints,
  pullMany,
  setSparkPoints,
  settleSparkExpiry,
} from '../engine';
import { runMonteCarlo } from '../analytics';
import { deepClone, labPack, refArknightsPack, refSpark200Pack } from '../../presets';
import { validateBannerPack } from '../validation';
import type { RandomSource } from '../rng';

class FixedRng implements RandomSource {
  constructor(private value = 0.5) {}
  next() { return this.value; }
}

describe('预算扣费、过期转化与纯天井边界', () => {
  it('资源不足时事务性取消当前操作，钱包不会变负或留下半截兑换', () => {
    const pack = deepClone(labPack);
    const pool = pack.pools[0];
    const state = createInitialState(pack);
    state.wallet.ticket = 3;
    const outcome = pullMany(pack, pool, state, 10, new FixedRng(0.5), {
      mode: 'ten',
      free: false,
      autoConvert: false,
    });
    expect(outcome.completed).toBe(0);
    expect(outcome.partial).toBe(true);
    expect(state.wallet.ticket).toBe(3);
  });

  it('预算模式支持票券不足时自动用晶石补票，并记录实际扣减的水晶', () => {
    const pack = deepClone(labPack);
    const pool = pack.pools[0];
    const state = createInitialState(pack);
    state.wallet.ticket = 0;
    state.wallet.crystal = 1600;
    const outcome = pullMany(pack, pool, state, 10, new FixedRng(0.5), {
      mode: 'ten',
      free: false,
      autoConvert: true,
    });
    expect(outcome.completed).toBe(10);
    expect(outcome.spent.crystal).toBe(1600);
    expect(state.wallet.crystal).toBe(0);
    expect(state.wallet.ticket).toBe(0);
  });

  it('绑定钱包货币的井票在过期结算时从钱包清零并按比例转化', () => {
    const pack = deepClone(refArknightsPack);
    const pool = pack.pools[0];
    const state = createInitialState(pack);
    state.wallet.model = 10;
    setSparkPoints(state, pool, 145);
    expect(getSparkPoints(state, pool)).toBe(145);
    const result = settleSparkExpiry(pack, pool, state);
    expect(result.ok).toBe(true);
    expect(state.wallet.contract).toBe(0);
    expect(state.wallet.model).toBe(10 + 145 * 6);
  });

  it('纯 200 井且自动兑换时，第 200 抽必完成目标（自然抽出或井兑换）', () => {
    const pack = refSpark200Pack;
    const pool = pack.pools[0];
    const result = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: 'ba-up-3', copies: 1 },
      trials: 300,
      maxPulls: 200,
      autoSpark: true,
      seed: 'spark-200-proof',
    });
    expect(result.achievedRate).toBe(1);
    expect(result.capRate).toBe(0);
    // 自然 UP 为 3% × (0.7/3) = 0.7%/抽：200 抽自然获得概率约 1-(0.993)^200 ≈ 75.6%，约 24% 走井。
    expect(result.directFinishRate).toBeGreaterThan(0.68);
    expect(result.directFinishRate).toBeLessThan(0.83);
    expect(result.sparkFinishRate).toBeGreaterThan(0.14);
    expect(result.sparkFinishRate).toBeLessThan(0.32);
    expect(result.directFinishRate + result.sparkFinishRate).toBeCloseTo(1, 8);
  });

  it('累计 300 抽里程碑 + 当期 300 井同时开启时目标达成率为 100%', () => {
    const pack = refArknightsPack;
    const pool = pack.pools[0];
    const result = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: 'ak-up-new-limited', copies: 1 },
      trials: 200,
      maxPulls: 300,
      autoSpark: true,
      autoMilestones: true,
      seed: 'ak-300-ceiling',
    });
    expect(result.achievedRate).toBe(1);
    expect(result.capRate).toBe(0);
  });

  it('新手关池型卡池在达到上限或出金关池时不会产生未统计样本', () => {
    const pack = labPack;
    const pool = pack.pools.find((p) => p.id === 'lab-newbie')!;
    const targetFive = pool.itemIds.find((id) => id === 'lab-c5-3')!;
    const result = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: targetFive },
      trials: 200,
      maxPulls: 100,
      autoMilestones: false,
      seed: 'newbie-closure',
    });
    expect(result.capRate).toBe(0);
    expect(result.achievedRate + result.closedRate).toBeCloseTo(1, 8);
  });

  it('targetCosts 指向不可兑换目标会被校验拦截', () => {
    const pack = deepClone(refArknightsPack);
    pack.pools[0].spark!.targetCosts = { 'ak-5-std-1': 10 };
    const result = validateBannerPack(pack);
    expect(result.success).toBe(false);
    expect(result.issues.some((i) => i.message.includes('targetCosts'))).toBe(true);
  });
});
