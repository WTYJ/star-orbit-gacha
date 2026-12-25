import { describe, expect, it } from 'vitest';
import { applyPull, createInitialState } from '../engine';
import { SeededRng } from '../rng';
import { runMonteCarlo } from '../analytics';
import { CR_SIMPLIFIED_RANDOM_CHANCE } from '../../presets/references';
import { deepClone, labPack, refMihoyoCharacterPack } from '../../presets';

describe('长期稳态综合率与首次达成目标分布分离', () => {
  it('CR 拟合参数的解析稳态条件 UP 精确为 55%，引擎随机抽样落在再生周期方差区间内', () => {
    // 解析：a 为单次非必得判定落到“先歪”的概率；从 N0 出发的再生周期长度分布为
    // L=1: s, L=2: a*s, L=3: a²*s, L=4: a³（N3 必触发保护），故平稳 N0 占比 q = 1/(1+a+a²+a³)。
    const a = (1 - CR_SIMPLIFIED_RANDOM_CHANCE) * 0.5;
    const analyticQ = 1 / (1 + a + a * a + a * a * a);
    expect(analyticQ).toBeCloseTo(0.55, 12);

    // 随机抽样验证：q 是“周期数 / 周期内非必得金数”，存在周期自相关，标准差明显大于独立伯努利抽样。
    const pack = deepClone(refMihoyoCharacterPack);
    const pool = pack.pools[0];
    const state = createInitialState(pack);
    const rng = new SeededRng('cr-non-guarantee-check');
    let nonGuaranteedFives = 0;
    let nonGuaranteedWins = 0;
    for (let i = 0; i < 150_000; i += 1) {
      const pull = applyPull(pack, pool, state, rng, { recordHistory: false });
      if (pull.rarity === 5 && !pull.wasGuaranteed) {
        nonGuaranteedFives += 1;
        if (pull.isUp) nonGuaranteedWins += 1;
      }
    }
    const conditionalUp = nonGuaranteedWins / nonGuaranteedFives;
    expect(conditionalUp).toBeGreaterThan(0.535);
    expect(conditionalUp).toBeLessThan(0.568);
  });

  it('软保底+校准后的 CR 简化拟合能复现官方 5★ 综合约 1.6% 与单 UP 综合约 1.103%', () => {
    const pack = deepClone(refMihoyoCharacterPack);
    const pool = pack.pools[0];
    const result = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: 'ref-c5-up-a', copies: 1 },
      trials: 5000,
      maxPulls: 400,
      seed: 'official-consolidated-check',
    });
    expect(result.longRun).not.toBeNull();
    expect(result.longRun!.rarityRates['5']).toBeGreaterThan(0.0155);
    expect(result.longRun!.rarityRates['5']).toBeLessThan(0.0165);
    expect(result.longRun!.targetItemRate).toBeGreaterThan(0.0108);
    expect(result.longRun!.targetItemRate).toBeLessThan(0.01125);
    expect(result.achievedRate).toBe(1);
  });

  it('新手关池等有限生命周期池不输出虚假的无限稳态综合率', () => {
    const pool = labPack.pools.find((p) => p.id === 'lab-newbie')!;
    const result = runMonteCarlo(labPack, pool, {
      target: { kind: 'rarity', rarity: 5 },
      trials: 100,
      maxPulls: 100,
      seed: 'finite-pool',
    });
    expect(result.longRun).toBeNull();
  });
});
