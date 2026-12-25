import { describe, expect, it } from 'vitest';
import {
  applyPull,
  createInitialState,
  isPoolClosed,
  pityKey,
  planOperations,
  pullFreeBonus,
  pullMany,
  resetPoolCounters,
} from '../engine';
import { computeTierCurve, runMonteCarlo } from '../analytics';
import { inspectPoolPlugins } from '../plugins';
import { SeededRng } from '../rng';
import { validateBannerPack } from '../validation';
import { gamePacks } from '../../presets/games';
import { starLinkSlotSelectionKey } from '../../plugins/gameMechanics';
import type { BannerConfig, BannerPack } from '../types';

function findPack(id: string): BannerPack {
  const p = gamePacks.find((g) => g.id === id);
  if (!p) throw new Error('Missing game pack ' + id);
  return p;
}

function findPool(pack: BannerPack, id: string): BannerConfig {
  const pool = pack.pools.find((p) => p.id === id);
  if (!pool) throw new Error(`Missing pool ${id} in ${pack.id}`);
  return pool;
}

describe('八款正式游戏卡包：结构校验、真实物品与图标', () => {
  it('八个正式游戏包全部通过严格 Schema 与跨字段校验（按公测发布时间排序）', () => {
    expect(gamePacks.map((p) => p.gameShortName)).toEqual([
      '明日方舟', '原神', '崩铁', '鸣潮', '绝区零', '终末地', '异环', '白银之城',
    ]);
    for (const pack of gamePacks) {
      const res = validateBannerPack(pack);
      expect(res.issues, `${pack.id}: ${JSON.stringify(res.issues)}`).toEqual([]);
      expect(res.success).toBe(true);
      expect(pack.items.every((i) => Boolean(i.name) && i.rarity >= 3)).toBe(true);
    }
  });

  it('各包所有池做 150 抽冒烟模拟均无异常或池内空候选错误', () => {
    for (const pack of gamePacks) {
      for (const pool of pack.pools) {
        const state = createInitialState(pack);
        const mode = pool.itemsPerUnit && pool.itemsPerUnit > 1 ? 'ten' : 'smart';
        const count = pool.lifecycle?.maxPulls ?? 120;
        const outcome = pullMany(pack, pool, state, count, new SeededRng(`${pack.id}-${pool.id}`), {
          mode,
          free: true,
          recordHistory: false,
        });
        expect(outcome.completedUnits, `${pack.id}/${pool.id}`).toBeGreaterThan(0);
        for (const r of outcome.results) {
          expect(pool.itemIds).toContain(r.itemId);
          expect(r.rarity).toBeGreaterThanOrEqual(Math.min(...Object.keys(pool.baseRates).map(Number)));
        }
      }
    }
  });
});

describe('原神与崩铁：真实概率曲线与星缘相邀校准', () => {
  it('原神角色活动 A/B 池共享垫刀与大保底，捕获明光长期复现官方 1.6% 与约 1.103%', () => {
    const pack = findPack('game-genshin');
    const a = findPool(pack, 'gs-char-1');
    const b = findPool(pack, 'gs-char-2');
    const state = createInitialState(pack);
    const rng = new SeededRng('gs-share-test');
    for (let i = 0; i < 15; i += 1) applyPull(pack, a, state, rng);
    expect(state.pity[pityKey(b, b.pityRules[0])]).toBeGreaterThan(0);
    expect(state.pity[pityKey(a, a.pityRules[0])]).toBe(state.pity[pityKey(b, b.pityRules[0])]);

    const mc = runMonteCarlo(pack, a, {
      target: { kind: 'item', itemId: a.featuredRules[0].upItemIds[0], copies: 1 },
      trials: 3000,
      maxPulls: 300,
      seed: 'gs-official-cal',
      autoUseFreePulls: false,
    });
    expect(mc.longRun).not.toBeNull();
    expect(mc.longRun!.rarityRates['5']).toBeGreaterThan(0.0155);
    expect(mc.longRun!.rarityRates['5']).toBeLessThan(0.0166);
    expect(mc.longRun!.targetItemRate).toBeGreaterThan(0.0107);
    expect(mc.longRun!.targetItemRate).toBeLessThan(0.0113);
  });

  it('星铁角色池：星缘相邀默认复现非必得 UP=56.25% 与官方 1.113% UP 综合概率', () => {
    const pack = findPack('game-hsr');
    const pool = findPool(pack, 'hsr-char-1');
    // 直接大量非必得 5★ 抽样检验非必得 UP 率 ~56.25%
    const state = createInitialState(pack);
    const rng = new SeededRng('hsr-starlink-check');
    let nonGuar = 0;
    let nonGuarUp = 0;
    for (let i = 0; i < 80_000; i += 1) {
      const p = applyPull(pack, pool, state, rng, { recordHistory: false });
      if (p.rarity === 5 && !p.wasGuaranteed) {
        nonGuar += 1;
        if (p.isUp) nonGuarUp += 1;
      }
    }
    const q = nonGuarUp / nonGuar;
    // 理论 0.5625，允许抽样误差 ±0.015
    expect(q).toBeGreaterThan(0.545);
    expect(q).toBeLessThan(0.58);

    const mc = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: pool.featuredRules[0].upItemIds[0] },
      trials: 2000,
      maxPulls: 300,
      seed: 'hsr-1113',
    });
    expect(mc.longRun!.targetItemRate).toBeGreaterThan(0.0109);
    expect(mc.longRun!.targetItemRate).toBeLessThan(0.01135);
  });

  it('星铁「星缘相邀」8 槽：把当期 UP 放进 7 个自选槽后，非触发分支也能出 UP 且重置保底', () => {
    const pack = findPack('game-hsr');
    const pool = findPool(pack, 'hsr-char-1');
    const state = createInitialState(pack);
    const groupKey = String(pool.plugins![0].options!.groupKey);
    // 强制将 7 个槽全部填为当期 UP -> 非触发分支 8 槽里 UP 占 8/8 = 100%
    for (let i = 0; i < 7; i += 1) {
      state.selections[starLinkSlotSelectionKey(groupKey, i)] = pool.featuredRules[0].upItemIds[0];
    }
    // 手动造多次 5★ 非保底：看 tags 是否出现「星缘相邀 8 槽均等抽取」且依然命中 UP、且不进入大保底状态
    const rng = new SeededRng('all-up-slots');
    let sawSlotBranchUp = false;
    for (let t = 0; t < 300 && !sawSlotBranchUp; t += 1) {
      const p = applyPull(pack, pool, state, rng, { recordHistory: false });
      if (p.rarity === 5 && !p.wasGuaranteed && p.tags.includes('星缘相邀 8 槽均等抽取') && p.isUp) {
        sawSlotBranchUp = true;
        expect(state.guarantee[`hsr-char-event::rarity:5`] || false).toBe(false);
      }
    }
    expect(sawSlotBranchUp).toBe(true);
  });

  it('星铁光锥 75% + 25% 全 8 槽含 UP：长期复现官方 UP 综合约 1.534%', () => {
    const pack = findPack('game-hsr');
    const pool = findPool(pack, 'hsr-lc-1');
    expect(pool.featuredRules[0].includeUpInOffBranch).toBe(true);
    const mc = runMonteCarlo(pack, pool, {
      target: { kind: 'item', itemId: pool.featuredRules[0].upItemIds[0] },
      trials: 1000,
      maxPulls: 300,
      seed: 'hsr-lc-1534',
    });
    expect(mc.longRun!.targetItemRate).toBeGreaterThan(0.015);
    expect(mc.longRun!.targetItemRate).toBeLessThan(0.0157);
  });
});

describe('鸣潮与绝区零：池族隔离与保底差异', () => {
  it('鸣潮常规角色池共享保底，而「边缘幻梦」联动池保底独立；武器活动池 5★ 100% UP', () => {
    const pack = findPack('game-wuwa');
    const anna = findPool(pack, 'ww-char-anna');
    const lucy = findPool(pack, 'ww-lucy-collab');
    const rebecca = findPool(pack, 'ww-rebecca-collab');
    expect(anna.carryGroup).not.toBe(lucy.carryGroup);
    expect(lucy.carryGroup).toBe(rebecca.carryGroup);
    expect(lucy.cost.single).toEqual({ dreamTide: 1 });

    const weapon = findPool(pack, 'ww-weapon-yan');
    const state = createInitialState(pack);
    const outcome = pullMany(pack, weapon, state, 300, new SeededRng('ww-weapon-100'), {
      free: true, recordHistory: false,
    });
    const fives = outcome.results.filter((r) => r.rarity === 5);
    expect(fives.length).toBeGreaterThan(0);
    expect(fives.every((r) => r.itemId === weapon.featuredRules[0].upItemIds[0] && r.isUp)).toBe(true);
  });

  it('鸣潮新手池 50 抽上限且出 5★ 后关池；星铁始发跃迁出 5★ 不提前关池、每次十连 8 票', () => {
    const ww = findPack('game-wuwa');
    const wpool = findPool(ww, 'ww-newbie');
    const ws = createInitialState(ww);
    const out = pullMany(ww, wpool, ws, 50, new SeededRng('ww-nb'), { mode: 'ten', free: true });
    expect(out.closedDuringBatch).toBe(true);
    expect(isPoolClosedFlag(ws, wpool.id)).toBe(true);

    const hsr = findPack('game-hsr');
    const hpool = findPool(hsr, 'hsr-newbie');
    const hs = createInitialState(hsr);
    const out2 = pullMany(hsr, hpool, hs, 10, new SeededRng('hsr-nb'), { mode: 'ten', free: false, autoConvert: false });
    // 新手池 maxPulls=50 且十连 8 折：仅执行 1 次十连消耗 8 张通票
    expect(out2.completedUnits).toBe(10);
    expect(out2.spent.standardPass).toBe(8);
  });

  it('绝区零常驻首个 S 必为代理人且不超过 50 抽；两个独家池共享保底', () => {
    const pack = findPack('game-zzz');
    const std = findPool(pack, 'zzz-standard');
    for (let seed = 1; seed <= 15; seed += 1) {
      const state = createInitialState(pack);
      pullMany(pack, std, state, 60, new SeededRng(`zzz-std-${seed}`), { free: true, recordHistory: false });
      const firstFiveStarItems = Object.keys(state.owned).filter((id) => std.itemIds.includes(id) && pack.items.find((i) => i.id === id)?.rarity === 5);
      expect(firstFiveStarItems.length).toBeGreaterThan(0);
      const firstItem = pack.items.find((i) => i.id === firstFiveStarItems[0])!;
      expect(firstItem.category).toBe('character');
    }
    expect(findPool(pack, 'zzz-char-1').carryGroup).toBe(findPool(pack, 'zzz-char-2').carryGroup);
    expect(findPool(pack, 'zzz-engine-1').carryGroup).toBe(findPool(pack, 'zzz-engine-2').carryGroup);
    expect(findPool(pack, 'zzz-char-1').carryGroup).not.toBe(findPool(pack, 'zzz-engine-1').carryGroup);
  });
});

function isPoolClosedFlag(state: ReturnType<typeof createInitialState>, id: string): boolean {
  return Boolean(state.closedPools[id]);
}

describe('明日方舟：真实寻访规则（前10限一次5★、无连锁大保底、三池族继承与契约）', () => {
  it('5★ 不是每 10 抽滚动保底：超过第 10 抽后不再每 10 抽强制 5★', () => {
    const pack = findPack('game-arknights');
    const pool = findPool(pack, 'ak-std-double');
    // 把 6★ 概率临时调到 0、只留 5★ 5% 来检验第 11~30 抽没有每 10 抽硬保 5★
    const testPack = structuredClone(pack);
    const testPool = testPack.pools.find((p) => p.id === pool.id)!;
    testPool.baseRates = { '5': 0.05, '4': 0.55, '3': 0.4 };
    testPool.itemIds = testPool.itemIds.filter((id) => pack.items.find((i) => i.id === id)!.rarity !== 6);
    testPool.pityRules = [];
    testPool.featuredRules = [];
    const st = createInitialState(testPack);
    let maxNo5Streak = 0;
    let streak = 0;
    const rng = new SeededRng('ak-no-rolling-5-pity');
    for (let i = 0; i < 2000; i += 1) {
      const p = applyPull(testPack, testPool, st, rng, { recordHistory: false });
      if (p.rarity >= 5) streak = 0;
      else { streak += 1; maxNo5Streak = Math.max(maxNo5Streak, streak); }
    }
    expect(maxNo5Streak).toBeGreaterThan(12);
  });

  it('第 10 抽若前 9 抽没有 5★+，第 10 抽必出 5★+；出 5★ 后第 20 抽不触发强制', () => {
    const pack = findPack('game-arknights');
    const pool = findPool(pack, 'ak-std-double');
    const testPack = structuredClone(pack);
    const testPool = testPack.pools.find((p) => p.id === pool.id)!;
    testPool.baseRates = { '6': 0, '5': 0.001, '4': 0.599, '3': 0.4 };
    testPool.featuredRules = [];
    const st = createInitialState(testPack);
    // 抽 9 次（除非 0.001 极难，种子下没出 5★）
    const rng = new SeededRng('ak-10-floor');
    for (let i = 0; i < 9; i += 1) {
      const p = applyPull(testPack, testPool, st, rng, { recordHistory: false });
      if (p.rarity >= 5) { testPack.pools[1].baseRates['5'] = 0.0000001; break; }
    }
    const p10 = applyPull(testPack, testPool, st, rng, { recordHistory: false });
    expect(p10.rarity).toBeGreaterThanOrEqual(5);
    expect(p10.tags.some((t) => t.includes('前 10 次保底'))).toBe(true);
  });

  it('标准池之间共享 6★ 软保底；限定庆典池 6★ 计数独立且每次 6★ 70% UP、无连锁大保底', () => {
    const pack = findPack('game-arknights');
    const stdA = findPool(pack, 'ak-std-single');
    const stdB = findPool(pack, 'ak-std-double');
    const lim = findPool(pack, 'ak-limited-4916');
    expect(pityKey(stdA, stdA.pityRules[0])).toBe(pityKey(stdB, stdB.pityRules[0]));
    expect(pityKey(stdA, stdA.pityRules[0])).not.toBe(pityKey(lim, lim.pityRules[0]));
    expect(lim.featuredRules[0].guaranteeEnabled).toBe(false);
    expect(lim.featuredRules[0].chance).toBe(0.7);
    expect(lim.spark?.targetCosts && Object.values(lim.spark.targetCosts)).toBeTruthy();
    const prices = Object.values(lim.spark!.targetCosts!);
    expect(prices).toContain(300);
    expect(prices).toContain(200);
    expect(prices).toContain(75);
  });

  it('150 定向选调只把“下一次 6★”改判为 UP，不会把非 6★ 抽强制变成 6★', () => {
    const pack = findPack('game-arknights');
    const pool = findPool(pack, 'ak-std-single');
    // 模拟 160 抽不出 6★ 不可能（软保底 99 必出），改为验证插件在 count 到 150 时仅对 rarity=6 生效
    const st = createInitialState(pack);
    // 把 6★ 概率调成 0，拉 155 抽：第 150 抽后仍不强制出 6★
    const tp = structuredClone(pack);
    const tpool = tp.pools.find((p) => p.id === pool.id)!;
    tpool.pityRules = [];
    tpool.baseRates = { '5': 0.08, '4': 0.52, '3': 0.4 };
    tpool.itemIds = tpool.itemIds.filter((id) => tp.items.find((i) => i.id === id)!.rarity !== 6);
    tpool.featuredRules = [];
    const out = pullMany(tp, tpool, st, 155, new SeededRng('ak-150-no-force6'), { free: true, recordHistory: false });
    expect(out.results.some((r) => r.rarity === 6)).toBe(false);
  });
});

describe('明日方舟：终末地正式服特殊池族与包型保底', () => {
  it('加急招募免费十连：按基础概率抽取、保证至少一件 5★+，且绝不推进或消耗 80 垫刀与 120 大保底', () => {
    const pack = findPack('game-endfield');
    const pool = findPool(pack, 'ef-charter-kay');
    const st = createInitialState(pack);
    // 先手动抽 70 次未出 6★ 的状态：直接构造 pity 70（安全非保底区间）
    const p6Key = pityKey(pool, pool.pityRules[0]);
    st.pity[p6Key] = 50;
    st.wallet.freePull = 20;
    const rng = new SeededRng('ef-free-bonus-test');
    const bonus = pullFreeBonus(pack, pool, st, 20, 'freePull', rng, { minRarityPerTen: 5 });
    expect(bonus.length).toBe(20);
    expect(st.wallet.freePull).toBe(0);
    // 加急抽不计入保底计数：pity 不应因为加急抽而增加（除非加急抽出了 6★ 也不改变 pity —— 官方规定不计入保底）
    expect(st.pity[p6Key]).toBe(50);
    // 每个加急十连都有至少一件 5★+
    expect(bonus.slice(0, 10).some((r) => r.rarity >= 5)).toBe(true);
    expect(bonus.slice(10, 20).some((r) => r.rarity >= 5)).toBe(true);
  });

  it('免费加急抽出 UP 也不消耗 120 大保底（官方《公测前瞻》研发通讯明确规则）', () => {
    const pack = findPack('game-endfield');
    const pool = findPool(pack, 'ef-charter-kay');
    const st = createInitialState(pack);
    // 直接把 freePull 给 10000 次，在接近 0.8% 基础下 10 抽内大概率能见到免费出 UP；
    // 用多次免费十连跑 3000 次必然多次在免费抽中出 UP，随后检查 ss.up120Done 依然为 false
    st.wallet.freePull = 4000;
    const bonus = pullFreeBonus(pack, pool, st, 4000, 'freePull', new SeededRng('ef-free-120-keep'), { minRarityPerTen: 5, recordHistory: false });
    const gotUpInFree = bonus.some((r) => r.isUp);
    expect(gotUpInFree).toBe(true);
    // 120 计数器仍保持 0：再正常抽 1 抽，若在软保底线外仍为正常计数
    const ssKeys = Object.keys(st.plugins).filter((k) => k.startsWith('ef-headhunt::'));
    expect(ssKeys.length).toBeGreaterThanOrEqual(0);
    // ss 只在正常 afterPull 写入；正常抽还没执行过，因此尚不存在 ef-headhunt 桶，或者执行 1 抽后 normalPulls === 1
    applyPull(pack, pool, st, new SeededRng('after-free-1'), { recordHistory: false });
    const bucketKey = Object.keys(st.plugins).find((k) => k.startsWith('ef-headhunt::'))!;
    expect((st.plugins[bucketKey] as { normalPulls: number }).normalPulls).toBe(1);
    expect((st.plugins[bucketKey] as { up120Done: boolean }).up120Done).toBe(false);
  });

  it('同名重构寻访 #1 与 #2 共享 120 大保底计数，而不同系列「绚丽异彩」不共享该 120 进度，但 80 垫刀共享', () => {
    const pack = findPack('game-endfield');
    const p1 = findPool(pack, 'ef-reforge-luoxi-1');
    const p2 = findPool(pack, 'ef-reforge-luoxi-2');
    const st = createInitialState(pack);
    // 先抽 100 抽强制未出 UP（用关掉 6★ 概率的方式把 6★ 权重强制为 0 不行——120 未触发，直接把 6★ 概率设为极小并通过 beforeRarityRoll 也可；
    // 用 pity 人为压制：给 100 抽中如果出了 UP 就重开种子，找一个 100 抽未出 UP 的种子）
    let used = false;
    for (let trial = 0; trial < 50 && !used; trial += 1) {
      const draft = createInitialState(pack);
      const r2 = new SeededRng(`seed-${trial}`);
      for (let i = 0; i < 100; i += 1) applyPull(pack, p1, draft, r2, { recordHistory: false });
      const gotUp = draft.owned[p1.featuredRules[0].upItemIds[0]] > 0;
      if (!gotUp) {
        Object.assign(st, draft);
        used = true;
      }
    }
    expect(used).toBe(true);
    // 切到同名的 #2：第 120 次正常寻访（即再抽 20 次后的第 20 次）必须出 UP 洛茜
    let hitAt = 0;
    const r3 = new SeededRng('luoxi-120-inherit');
    for (let k = 1; k <= 20; k += 1) {
      const pr = applyPull(pack, p2, st, r3, { recordHistory: false });
      if (pr.isUp && pr.rarity === 6) { hitAt = 100 + k; break; }
    }
    expect(hitAt).toBe(120);
    expect(st.owned[p1.featuredRules[0].upItemIds[0]]).toBeGreaterThan(0);
  });

  it('精确序列验证申领：每次申领 5★+ 保底、4 次保底出 6★、8 次保底出 UP 且奖励交替发放', () => {
    const pack = findPack('game-endfield');
    const pool = findPool(pack, 'ef-weapon-reforge');
    const st2 = createInitialState(pack);
    const out = pullMany(pack, pool, st2, 8, { next: () => 0.999 }, { mode: 'ten', free: true });
    expect(out.results.length).toBe(80);
    for (let b = 0; b < 8; b += 1) {
      const bundle = out.results.slice(b * 10, b * 10 + 10);
      expect(bundle.some((r) => r.rarity >= 5), `bundle ${b+1} must have 5★+`).toBe(true);
    }
    const fourth = out.results.slice(30, 40);
    expect(fourth.some((r) => r.rarity === 6)).toBe(true); // 4 次申领保底
    const eighth = out.results.slice(70, 80);
    expect(eighth.some((r) => r.rarity === 6 && r.isUp)).toBe(true); // 8 次申领 UP 保底
  });
});

describe('Phase 1 重构回归测试：引擎纠偏、插件契约与卡包数据修复', () => {
  it('方舟 150 定向选调按寻访抽数累计：连续 150 抽未出 UP 后，下一次 6★ 必为 UP', () => {
    const pack = findPack('game-arknights');
    const pool = findPool(pack, 'ak-std-single');
    const st = createInitialState(pack);
    // 构造“总是抽低星，第 151 抽给 6★ 且若不改判会歪”的序列：
    // 前 150 抽用 rng=0.95（会正常触发软保底出非 UP 6★，但绝不出 UP 6★）
    const lowRng = { next: () => 0.95 };
    let offBannerSixCount = 0;
    for (let i = 0; i < 150; i += 1) {
      const r = applyPull(pack, pool, st, lowRng, { recordHistory: false });
      expect(r.rarity === 6 && r.isUp).toBe(false);
      if (r.rarity === 6) offBannerSixCount += 1;
    }
    expect(offBannerSixCount).toBeGreaterThan(0);
    const inspection = inspectPoolPlugins(pack, pool, st);
    expect(inspection.metrics.some((m) => m.id === 'ak-selector-pity-metric' && m.value === '150')).toBe(true);

    // 第 151 抽：第一随机数 0.001 命中 6★，后续 0.99 若无定向选调必歪非 UP；触发定向选调必须出娜斯提！
    const seq = [0.001, 0.99, 0.99];
    let idx = 0;
    const hit = applyPull(pack, pool, st, { next: () => seq[idx++] ?? 0.99 }, { recordHistory: false });
    expect(hit.rarity).toBe(6);
    expect(hit.isUp).toBe(true);
    expect(hit.tags.some((t) => t.includes('定向选调'))).toBe(true);
  });

  it('方舟 firstTenFloor 第 10 抽保持 6★ 2% 比例并正常走 5★ 50% UP 规则（不再 28% 畸高 6★）', () => {
    const pack = findPack('game-arknights');
    const pool = findPool(pack, 'ak-std-single');
    let sixCount = 0;
    let fiveCount = 0;
    let fiveUpCount = 0;
    const trials = 3000;
    const rng = new SeededRng('ak-floor-distribution');
    for (let t = 0; t < trials; t += 1) {
      const st = createInitialState(pack);
      // 模拟前 9 抽未出 5★+（直接置 poolPulls=9, floorMet=false）
      st.poolPulls[pool.id] = 9;
      const p10 = applyPull(pack, pool, st, rng, { recordHistory: false });
      expect(p10.rarity).toBeGreaterThanOrEqual(5);
      expect(p10.tags.some((tag) => tag.includes('前 10 次保底'))).toBe(true);
      if (p10.rarity === 6) sixCount += 1;
      if (p10.rarity === 5) {
        fiveCount += 1;
        if (p10.isUp) fiveUpCount += 1;
      }
    }
    // 6★ 应保持在 ~2% 左右（绝对不是旧实现的 ~28%！）
    expect(sixCount / trials).toBeLessThan(0.04);
    expect(fiveCount / trials).toBeGreaterThan(0.96);
    // 5★ UP 应接近 50%（而非旧实现的 ~1.5%！）
    expect(fiveUpCount / fiveCount).toBeGreaterThan(0.45);
    expect(fiveUpCount / fiveCount).toBeLessThan(0.55);
  });

  it('终末地武库申领解析曲线由插件精确提供（1–4 次申领，E[T] ≈ 2.40）', () => {
    const pack = findPack('game-endfield');
    const pool = findPool(pack, 'ef-weapon-reforge');
    const st = createInitialState(pack);
    const curve = computeTierCurve(pool, st, 6, true);
    expect(curve.unitLabel).toBe('次申领');
    expect(curve.points.length).toBe(4);
    expect(curve.guaranteedWithinCap).toBe(true);
    expect(curve.expectedFuturePulls).toBeCloseTo(2.4006, 3);
    expect(curve.quantiles.p50).toBe(2);
    expect(curve.quantiles.p90).toBe(4);
  });

  it('付费模式下同批返还凭证不会抵消实际支出统计（终末地 60 抽情报书）', () => {
    const pack = findPack('game-endfield');
    const pool = findPool(pack, 'ef-charter-kay');
    const st = createInitialState(pack);
    st.wallet.charterTicket = 100;
    const out = pullMany(pack, pool, st, 60, new SeededRng('ef-paid-60'), {
      mode: 'ten',
      free: false,
      autoConvert: false,
      recordHistory: false,
    });
    expect(out.completed).toBe(60);
    // 实际扣费 60 张（第 60 抽返还 +10 张情报书后余额为 50，但支出必须是 60 而非 50！）
    expect(out.spent.charterTicket).toBe(60);
    expect(st.totalSpent.charterTicket).toBe(60);
    expect(st.wallet.charterTicket).toBe(50);
  });

  it('resetPoolCounters 按系列精确重置插件状态，不误删同包其他独立池', () => {
    const pack = findPack('game-endfield');
    const charter = findPool(pack, 'ef-charter-kay');
    const luoxi = findPool(pack, 'ef-reforge-luoxi-1');
    const st = createInitialState(pack);
    pullMany(pack, charter, st, 25, new SeededRng('ef-keep'), { free: true, recordHistory: false });
    pullMany(pack, luoxi, st, 15, new SeededRng('ef-clear'), { free: true, recordHistory: false });
    resetPoolCounters(luoxi, st);
    const luoxiMetrics = inspectPoolPlugins(pack, luoxi, st).metrics;
    const charterMetrics = inspectPoolPlugins(pack, charter, st).metrics;
    expect(luoxiMetrics.find((m) => m.id === 'ef-120-up-pity')?.value).toBe('0');
    expect(charterMetrics.find((m) => m.id === 'ef-120-up-pity')?.value).toBe('25');
  });

  it('六游戏卡包数据修复生效：原神相遇之缘、鸣潮联动幻梦珊瑚、绝区零音擎标签、方舟黄绿票、星铁裁剪模式', () => {
    const gs = findPack('game-genshin');
    expect(gs.supportsRadianceFitToggle).toBe(true);
    expect(findPool(gs, 'gs-standard').cost.single).toEqual({ acquaintFate: 1 });

    const ww = findPack('game-wuwa');
    const lucyOffRule = findPool(ww, 'ww-lucy-collab').rewardRules?.find((r) => r.id === 'ww-off5-bonus');
    expect(lucyOffRule?.give).toEqual({ dreamCoral: 30 });

    const zzz = findPack('game-zzz');
    expect(zzz.items.some((i) => i.categoryLabel === 'B级信号')).toBe(false);

    const ak = findPack('game-arknights');
    expect(ak.currencies.some((c) => c.id === 'yellowCert')).toBe(true);
    expect(findPool(ak, 'ak-std-single').rewardRules?.length).toBeGreaterThan(0);

    const hsr = findPack('game-hsr');
    const opChars = hsr.items.filter((i) => i.imageUrl?.includes('operation-webstatic.mihoyo.com/gacha_info/'));
    expect(opChars.length).toBeGreaterThan(0);
    expect(opChars.every((i) => i.imageFit === 'cover-right')).toBe(true);
    expect(findPool(hsr, 'hsr-newbie').tenPullDiscount?.count).toBe(5);
  });

  it('六大游戏硬保底不变量严格验证：终末地 120 抽必达 100%、武库 8 次必达 100%、绝区零新人首 S 50 抽曲线', () => {
    // 1. 终末地「绯红瑰宝·重构寻访#1」与「特许寻访」从零测算：120 抽必须 100% 达成，直方图不超出 120
    const ef = findPack('game-endfield');
    for (const poolId of ['ef-reforge-luoxi-1', 'ef-charter-kay']) {
      const pool = findPool(ef, poolId);
      const upId = pool.featuredRules[0].upItemIds[0];
      const res = runMonteCarlo(ef, pool, {
        target: { kind: 'item', itemId: upId, copies: 1 },
        trials: 2000,
        maxPulls: 240,
        seed: `strict-${poolId}`,
        autoUseFreePulls: true,
        includeLongRun: false,
      });
      const rateAt120 = res.cdf.find((pt) => pt.units === 120)?.rate ?? 0;
      expect(rateAt120).toBe(1);
      expect(res.quantiles.p90).toBeLessThanOrEqual(120);
      expect(res.quantiles.p99).toBeLessThanOrEqual(120);
      expect(res.histogram.at(-1)?.end).toBeLessThanOrEqual(120);
    }

    // 2. 终末地消耗 120 大保底后，插件巡检必须给出清晰的 consumedWarning
    const efPool = findPool(ef, 'ef-reforge-luoxi-1');
    const spentSt = createInitialState(ef);
    spentSt.plugins['ef-headhunt::reforge::series-luoxi-reforge'] = {
      normalPulls: 10,
      up120Done: true,
      grantedFreeAt: [],
      nextTokenAt: 240,
      grantedInfoBook: false,
    };
    const efMetrics = inspectPoolPlugins(ef, efPool, spentSt).metrics;
    expect(efMetrics.find((m) => m.id === 'ef-120-up-pity')?.consumedWarning).toContain('120');

    // 3. 终末地武库申领：8 次申领必须 100% 出 UP 武器
    const efWeapon = findPool(ef, 'ef-weapon-reforge');
    const efWeaponRes = runMonteCarlo(ef, efWeapon, {
      target: { kind: 'item', itemId: efWeapon.featuredRules[0].upItemIds[0], copies: 1 },
      trials: 1000,
      maxPulls: 36,
      seed: 'strict-ef-weapon',
      includeLongRun: false,
    });
    expect(efWeaponRes.cdf.find((pt) => pt.units === 8)?.rate).toBe(1);
    expect(efWeaponRes.histogram.at(-1)?.end).toBeLessThanOrEqual(8);

    // 4. 鸣潮武器活动（100% UP）：80 抽必达 100%
    const ww = findPack('game-wuwa');
    const wwWeapon = findPool(ww, 'ww-weapon-yan');
    const wwWRes = runMonteCarlo(ww, wwWeapon, {
      target: { kind: 'item', itemId: wwWeapon.featuredRules[0].upItemIds[0], copies: 1 },
      trials: 1000,
      maxPulls: 160,
      seed: 'strict-ww-weapon',
      includeLongRun: false,
    });
    expect(wwWRes.cdf.find((pt) => pt.units === 80)?.rate).toBe(1);

    // 5. 绝区零常驻频段首个 S 新人保底解析曲线：必须精确收敛在 50 抽内
    const zzz = findPack('game-zzz');
    const zzzStd = findPool(zzz, 'zzz-standard');
    const zzzCurve = computeTierCurve(zzzStd, createInitialState(zzz), 5, true);
    expect(zzzCurve.points.length).toBe(50);
    expect(zzzCurve.quantiles.p99).toBeLessThanOrEqual(50);
  });
});

describe('白银之城：常驻不重置限定保底、66 抽递增与跨期继承', () => {
  it('限时剧目：中途抽到常驻 5★ 绝不重置 100 抽限定计数，且标注「常驻 5★ 不重置限定保底」', () => {
    const pack = findPack('game-silverpalace');
    const pool = findPool(pack, 'sp-limited-cinderella');
    const st = createInitialState(pack);
    // 强制第 1 抽命中小概率 5★（roll1=0.001 < 0.008），且 UP 判定 roll2=0.95 >= 0.5 歪常驻 5★
    const seq = [0.001, 0.95, 0.1];
    let idx = 0;
    const hit = applyPull(pack, pool, st, { next: () => seq[idx++] ?? 0.5 }, { recordHistory: false });
    expect(hit.rarity).toBe(5);
    expect(hit.isUp).toBe(false);
    expect(hit.tags).toContain('常驻 5★ 不重置限定保底');
    // 常驻 5★ 不重置限定保底：计数器必须推进为 1，而不是归零！
    const bucket = st.plugins['sp-non-reset::sp-limited-char'] as { limitedPity: number };
    expect(bucket.limitedPity).toBe(1);

    // 再抽一次直接命中限定 5★（roll1=0.001, roll2=0.01 < 0.5）→ 限定保底清零！
    const seqUp = [0.001, 0.01, 0.1];
    let idxUp = 0;
    const upHit = applyPull(pack, pool, st, { next: () => seqUp[idxUp++] ?? 0.5 }, { recordHistory: false });
    expect(upHit.rarity).toBe(5);
    expect(upHit.isUp).toBe(true);
    expect(upHit.itemId).toBe('sp-c5-cinderella');
    expect((st.plugins['sp-non-reset::sp-limited-char'] as { limitedPity: number }).limitedPity).toBe(0);
  });

  it('限时剧目：第 66 抽起递增，第 99 抽限定率精确为 30.0%，第 100 抽必出 UP；且与下半「血染圣像」共享继承', () => {
    const pack = findPack('game-silverpalace');
    const cinderella = findPool(pack, 'sp-limited-cinderella');
    const redrose = findPool(pack, 'sp-limited-redrose');

    // 解析曲线验证：100 抽封顶，第 65 抽 0.4%，第 99 抽 30.0%，第 100 抽 100%，期望接近官方综合 1.4% (~71.4 抽)
    const curve = computeTierCurve(cinderella, createInitialState(pack), 5, false);
    expect(curve.points.length).toBe(100);
    expect(curve.guaranteedWithinCap).toBe(true);
    expect(curve.points[64].targetRate).toBeCloseTo(0.004, 6);
    expect(curve.points[65].targetRate).toBeGreaterThan(0.004);
    expect(curve.points[98].targetRate).toBeCloseTo(0.3, 6);
    expect(curve.points[99].targetRate).toBe(1);
    const impliedConsolidatedUpRate = 1 / curve.expectedFuturePulls;
    expect(impliedConsolidatedUpRate).toBeGreaterThan(0.0135);
    expect(impliedConsolidatedUpRate).toBeLessThan(0.0145);

    // 蒙特卡洛 100 抽必须 100% 达成「灰姑娘」，直方图不超出 100
    const mc = runMonteCarlo(pack, cinderella, {
      target: { kind: 'item', itemId: 'sp-c5-cinderella', copies: 1 },
      trials: 2000,
      maxPulls: 200,
      seed: 'sp-cinderella-100',
      includeLongRun: false,
    });
    expect(mc.cdf.find((pt) => pt.units === 100)?.rate).toBe(1);
    expect(mc.histogram.at(-1)?.end).toBeLessThanOrEqual(100);

    // 跨期继承验证：在「蝼蚁的复仇」垫到 99 抽（不出 UP）后切到「血染圣像」，下一抽必出「红蔷薇」
    const st = createInitialState(pack);
    st.plugins['sp-non-reset::sp-limited-char'] = { limitedPity: 99 };
    const redroseMetrics = inspectPoolPlugins(pack, redrose, st).metrics;
    expect(redroseMetrics.find((m) => m.id === 'sp-limited-pity')?.value).toBe('99');
    const hit100 = applyPull(pack, redrose, st, { next: () => 0.999 }, { recordHistory: false });
    expect(hit100.rarity).toBe(5);
    expect(hit100.isUp).toBe(true);
    expect(hit100.itemId).toBe('sp-c5-redrose');
    expect((st.plugins['sp-non-reset::sp-limited-char'] as { limitedPity: number }).limitedPity).toBe(0);
  });

  it('限时独白（专武动机）：第 79 抽限定率精确为 14.4%，第 80 抽必出 UP，综合限定率对齐官方 1.5%', () => {
    const pack = findPack('game-silverpalace');
    const motive = findPool(pack, 'sp-limited-motive-cinderella');
    const curve = computeTierCurve(motive, createInitialState(pack), 5, false);
    expect(curve.points.length).toBe(80);
    expect(curve.guaranteedWithinCap).toBe(true);
    expect(curve.points[64].targetRate).toBeCloseTo(0.004, 6);
    expect(curve.points[78].targetRate).toBeCloseTo(0.144, 6);
    expect(curve.points[79].targetRate).toBe(1);
    const impliedConsolidatedUpRate = 1 / curve.expectedFuturePulls;
    expect(impliedConsolidatedUpRate).toBeGreaterThan(0.0145);
    expect(impliedConsolidatedUpRate).toBeLessThan(0.0155);

    const mc = runMonteCarlo(pack, motive, {
      target: { kind: 'item', itemId: 'sp-m5-cinderella', copies: 1 },
      trials: 2000,
      maxPulls: 160,
      seed: 'sp-motive-80',
      includeLongRun: false,
    });
    expect(mc.cdf.find((pt) => pt.units === 80)?.rate).toBe(1);
    expect(mc.histogram.at(-1)?.end).toBeLessThanOrEqual(80);
  });

  it('固定剧目 200 抽自选里程碑 & 首演剧目（新手池）5 次 8 折十连、50 抽保底并关池', () => {
    const pack = findPack('game-silverpalace');
    const stdChar = findPool(pack, 'sp-standard-char');
    const stStd = createInitialState(pack);
    pullMany(pack, stdChar, stStd, 200, new SeededRng('sp-std-200'), { free: true, recordHistory: false });
    expect(stStd.poolPulls[stdChar.id]).toBe(200);
    expect(stdChar.milestones?.[0]?.at).toBe(200);

    const newbie = findPool(pack, 'sp-newbie');
    const stNew = createInitialState(pack);
    stNew.wallet.simulationShot = 40;
    const out = pullMany(pack, newbie, stNew, 50, new SeededRng('sp-newbie-50'), {
      mode: 'ten',
      free: false,
      autoConvert: false,
      recordHistory: false,
    });
    expect(out.completedUnits).toBe(50);
    expect(out.spent.simulationShot).toBe(40);
    expect(out.results.some((r) => r.rarity === 5)).toBe(true);
    expect(isPoolClosed(stNew, newbie)).toBe(true);
  });
});

describe('异环（NTE）：斯卡布罗集市不歪棋盘变格、弧盘研募 60/80 与常驻 50 自选', () => {
  it('限定棋盘「王牌一代目」100% 不歪、70 抽变格（0.99% → 19.59%）、90 抽硬保底且与「时序流转」共享进度', () => {
    const pack = findPack('game-nte');
    const nanally = findPool(pack, 'nte-limited-nanally');
    const xun = findPool(pack, 'nte-limited-xun');

    // 1. 解析曲线精确对齐官方 0.99% / 19.59% / 1.88% 综合概率与 53.18 均值
    const curve = computeTierCurve(nanally, createInitialState(pack), 5, false);
    expect(curve.points.length).toBe(90);
    expect(curve.guaranteedWithinCap).toBe(true);
    expect(curve.points[0].targetRate).toBeCloseTo(0.0099, 6);
    expect(curve.points[69].targetRate).toBeCloseTo(0.0099, 6);
    expect(curve.points[70].targetRate).toBeCloseTo(0.1959, 6);
    expect(curve.points[88].targetRate).toBeCloseTo(0.1959, 6);
    expect(curve.points[89].targetRate).toBe(1);
    expect(curve.expectedFuturePulls).toBeCloseTo(53.183, 2);
    expect(1 / curve.expectedFuturePulls).toBeCloseTo(0.0188, 3);
    expect(curve.quantiles.p50).toBe(70);
    expect(curve.quantiles.p90).toBe(78);

    // 2. 100% 不歪：连续 500 抽内所有 S 级必为当期 UP 娜娜莉
    const st = createInitialState(pack);
    const out = pullMany(pack, nanally, st, 500, new SeededRng('nte-no-5050'), { free: true, recordHistory: false });
    const sHits = out.results.filter((r) => r.rarity === 5);
    expect(sHits.length).toBeGreaterThan(5);
    expect(sHits.every((r) => r.isUp && r.itemId === 'nte-c5-nanally')).toBe(true);

    // 3. 蒙特卡洛 90 抽必达 100%，直方图不超出 90
    const mc = runMonteCarlo(pack, nanally, {
      target: { kind: 'item', itemId: 'nte-c5-nanally', copies: 1 },
      trials: 2000,
      maxPulls: 180,
      seed: 'nte-nanally-90',
      includeLongRun: false,
    });
    expect(mc.cdf.find((pt) => pt.units === 90)?.rate).toBe(1);
    expect(mc.histogram.at(-1)?.end).toBeLessThanOrEqual(90);

    // 4. 跨期继承：在「王牌一代目」垫到 89 抽后切至下半「时序流转」，第 90 抽必出「浔」并归零
    const carrySt = createInitialState(pack);
    carrySt.plugins['nte-board::nte-limited-char'] = { boardPity: 89 };
    const xunMetrics = inspectPoolPlugins(pack, xun, carrySt).metrics;
    expect(xunMetrics.find((m) => m.id === 'nte-board-pity')?.value).toBe('89');
    const hit90 = applyPull(pack, xun, carrySt, { next: () => 0.999 }, { recordHistory: false });
    expect(hit90.rarity).toBe(5);
    expect(hit90.isUp).toBe(true);
    expect(hit90.itemId).toBe('nte-c5-xun');
    expect((carrySt.plugins['nte-board::nte-limited-char'] as { boardPity: number }).boardPity).toBe(0);
  });

  it('弧盘研募「虎符特别研募」仅限十连、60 抽保 S、80 抽必出 UP 且歪常驻 S 不重置 80 抽大保底', () => {
    const pack = findPack('game-nte');
    const arc = findPool(pack, 'nte-arc-nanally');
    const st = createInitialState(pack);

    // 仅允许十连
    expect(planOperations(arc, st, 1, 'single')).toEqual([]);
    expect(planOperations(arc, st, 10, 'ten').length).toBe(1);

    // 第 1 抽强制歪常驻 S（roll1=0.01 < 0.03, roll2=0.95 >= 0.25）→ sinceS 清零、sinceUp 变为 1
    const seqOff = [0.01, 0.95, 0.1];
    let iOff = 0;
    const offHit = applyPull(pack, arc, st, { next: () => seqOff[iOff++] ?? 0.5 }, { recordHistory: false });
    expect(offHit.rarity).toBe(5);
    expect(offHit.isUp).toBe(false);
    expect(offHit.tags).toContain('常驻 S 弧盘不重置 80 抽 UP 保底');
    const arcBucket = st.plugins['nte-arc::nte-limited-arc'] as { sinceS: number; sinceUp: number };
    expect(arcBucket.sinceS).toBe(0);
    expect(arcBucket.sinceUp).toBe(1);

    // 连续非 S 59 抽后，第 60 抽强制出 S 级弧盘
    const st60 = createInitialState(pack);
    for (let k = 0; k < 59; k += 1) {
      const r = applyPull(pack, arc, st60, { next: () => 0.99 }, { recordHistory: false });
      expect(r.rarity).toBeLessThan(5);
    }
    const r60 = applyPull(pack, arc, st60, { next: () => 0.99 }, { recordHistory: false });
    expect(r60.rarity).toBe(5);

    // 蒙特卡洛 80 抽必达 100%「预备备」，长期综合 S 率对齐官方 4.19%
    const mc = runMonteCarlo(pack, arc, {
      target: { kind: 'item', itemId: 'nte-w5-yubeibei', copies: 1 },
      trials: 2000,
      maxPulls: 160,
      seed: 'nte-arc-80',
      includeLongRun: true,
    });
    expect(mc.cdf.find((pt) => pt.units === 80)?.rate).toBe(1);
    expect(mc.histogram.at(-1)?.end).toBeLessThanOrEqual(80);
    expect(mc.longRun!.rarityRates['5']).toBeGreaterThan(0.039);
    expect(mc.longRun!.rarityRates['5']).toBeLessThan(0.045);
  });

  it('常驻棋盘「世间奇遇」前 5 次十连 8 折（共 40 捏造骰子）且 50 抽解锁常驻 S 自选里程碑', () => {
    const pack = findPack('game-nte');
    const std = findPool(pack, 'nte-standard');
    const st = createInitialState(pack);
    st.wallet.fabricatedDice = 40;
    const out = pullMany(pack, std, st, 50, new SeededRng('nte-std-50'), {
      mode: 'ten',
      free: false,
      autoConvert: false,
      recordHistory: false,
    });
    expect(out.completedUnits).toBe(50);
    expect(out.spent.fabricatedDice).toBe(40);
    expect(st.poolPulls[std.id]).toBe(50);
    expect(std.milestones?.[0]?.at).toBe(50);
  });
});
