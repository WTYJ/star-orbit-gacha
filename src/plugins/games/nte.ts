import { buildTierCurveFromRates, registerMechanicPlugin } from '../../engine/plugins';
import type { TierCurveResult } from '../../engine/types';
import { getSharedPluginBucket, num, redistributeLowerTiers, str } from './shared';

/* -------------------------------------------------------------------------- */
/* 异环（NTE）—— 斯卡布罗集市：70 抽棋盘变格（0.99% → 19.59%）+ 90 抽硬保底     */
/* -------------------------------------------------------------------------- */

interface NteBoardScopeState {
  boardPity: number;
}

function nteBoardBucketKey(pool: { id: string; carryGroup?: string }, options: Record<string, unknown>): string {
  const group = str(options.carryGroup) || pool.carryGroup || pool.id;
  return `nte-board::${group}`;
}

function evalNteBoardRate(
  drawNumber: number,
  options: Record<string, unknown>,
): { sProb: number; isHard: boolean; isTransformed: boolean } {
  const hardLimit = Math.max(2, num(options.hardLimit, 90));
  const transformAt = Math.max(2, Math.min(hardLimit, num(options.transformAt, 71)));
  const baseRate = Math.max(0, Math.min(1, num(options.baseRate, 0.0099)));
  const transformRate = Math.max(baseRate, Math.min(1, num(options.transformRate, 0.1959)));

  if (drawNumber >= hardLimit) {
    return { sProb: 1, isHard: true, isTransformed: true };
  }
  if (drawNumber >= transformAt) {
    return { sProb: transformRate, isHard: false, isTransformed: true };
  }
  return { sProb: baseRate, isHard: false, isTransformed: false };
}

registerMechanicPlugin({
  id: 'nte-board-pity',
  name: '异环·斯卡布罗集市棋盘变格',
  description:
    '《异环》大富翁动态棋盘机制：前 70 抽处于基准棋盘（S 级基础概率 0.99%），连续 70 抽未出 S 级后触发「棋盘变格」，第 71–89 抽 S 级概率跃升至 19.59%，第 90 抽硬保底必得 S 级（综合概率约 1.88%）。限定角色池 100% 不歪，跨期继承。',
  optionsDescription:
    '{ rarity?: 5, baseRate?: 0.0099, transformAt?: 71, transformRate?: 0.1959, hardLimit?: 90, guaranteedUp?: boolean }',
  beforeRarityRoll(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const bKey = nteBoardBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as NteBoardScopeState;
    ss.boardPity = num(ss.boardPity, 0);
    const drawNumber = ss.boardPity + 1;
    const { sProb, isHard, isTransformed } = evalNteBoardRate(drawNumber, ctx.options);

    if (isHard) {
      return { forceRarity: rarity, reason: `${num(ctx.options.hardLimit, 90)} 抽棋盘硬保底` };
    }

    return {
      probabilities: redistributeLowerTiers(ctx, rarity, sProb),
      reason: isTransformed ? '变格棋盘（19.59%）' : undefined,
    };
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const bKey = nteBoardBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as NteBoardScopeState;
    if (ctx.rarity === rarity) {
      ss.boardPity = 0;
    } else {
      ss.boardPity = num(ss.boardPity, 0) + 1;
    }
  },
  computeTierCurve(ctx): TierCurveResult | undefined {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return undefined;
    const hardLimit = Math.max(2, num(ctx.options.hardLimit, 90));
    const transformAt = Math.max(2, Math.min(hardLimit, num(ctx.options.transformAt, 71)));
    const transformRate = num(ctx.options.transformRate, 0.1959);
    const bKey = nteBoardBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<NteBoardScopeState>;
    const startCounter = ctx.fromCurrent ? Math.min(hardLimit - 1, Math.max(0, num(ss.boardPity, 0))) : 0;
    const guaranteedUp = Boolean(ctx.options.guaranteedUp);
    return buildTierCurveFromRates({
      rarity,
      label: guaranteedUp ? '当期限定 S 级（不歪）' : ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      maxSteps: Math.max(1, hardLimit - startCounter),
      rateAt: (_k, totalPityCount) => evalNteBoardRate(totalPityCount, ctx.options).sProb,
      note: `《异环》斯卡布罗集市两段式变格曲线：第 1–${transformAt - 1} 抽基准棋盘 ${(num(ctx.options.baseRate, 0.0099) * 100).toFixed(2)}%，第 ${transformAt} 抽起触发变格棋盘跃升至 ${(transformRate * 100).toFixed(2)}%，第 ${hardLimit} 抽 100% 硬保底${guaranteedUp ? '（限定池绝对不歪）' : ''}。`,
    });
  },
  inspectState(ctx) {
    const hardLimit = Math.max(2, num(ctx.options.hardLimit, 90));
    const transformAt = Math.max(2, Math.min(hardLimit, num(ctx.options.transformAt, 71)));
    const guaranteedUp = Boolean(ctx.options.guaranteedUp);
    const bKey = nteBoardBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<NteBoardScopeState>;
    const current = Math.min(hardLimit - 1, Math.max(0, num(ss.boardPity, 0)));
    const next = evalNteBoardRate(current + 1, ctx.options);
    return {
      pityChipOverrides: {
        5: guaranteedUp ? '70 抽变格 · 90 抽必出 UP（不歪）' : '70 抽变格 · 90 抽必出 S',
      },
      metrics: [
        {
          id: 'nte-board-pity',
          title: guaranteedUp ? '棋盘保底（100% 不歪）' : '常驻棋盘保底',
          shortLabel: '棋盘保底',
          value: `${current}`,
          unit: `/${hardLimit}`,
          subtitle: next.isHard
            ? '下抽硬保底 100%'
            : next.isTransformed
              ? `变格棋盘已激活 · 下抽 ${(next.sProb * 100).toFixed(2)}%`
              : `下抽 S 级 ${(next.sProb * 100).toFixed(2)}%（${transformAt} 抽变格）`,
          detail: `至多再掷 ${Math.max(1, hardLimit - current)} 次必出${guaranteedUp ? '当期 S 级 UP' : '常驻 S 级'}`,
          footnote: `基准棋盘 0.99% → 第 ${transformAt} 抽起变格 19.59% → 第 ${hardLimit} 抽 100%`,
          progress: Math.min(100, (current / hardLimit) * 100),
          accent: next.isTransformed ? '#f6c453' : '#ff4d7d',
          badge: next.isTransformed
            ? { label: '变格棋盘 19.59%', tone: 'gold' }
            : guaranteedUp
              ? { label: '100% 不歪', tone: 'success' }
              : { label: '基准棋盘', tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'nte-board-pity-edit',
          label: `斯卡布罗集市已垫掷骰数（0–${hardLimit - 1}）`,
          hint: `达到 ${transformAt - 1} 抽后下一抽触发变格棋盘（19.59%）`,
          type: 'number',
          min: 0,
          max: hardLimit - 1,
          value: current,
          apply: (draft, nextVal) => {
            const safe = Math.min(hardLimit - 1, Math.max(0, Math.floor(Number(nextVal) || 0)));
            draft.plugins[bKey] = { ...(draft.plugins[bKey] || {}), boardPity: safe };
          },
        },
      ],
    };
  },
  resetScope({ pool, state, options }) {
    delete state.plugins[nteBoardBucketKey(pool, options)];
  },
});

/* -------------------------------------------------------------------------- */
/* 异环（NTE）—— 弧盘研募计划：60 抽保 S + 80 抽必出当期 UP（跨期继承）         */
/* -------------------------------------------------------------------------- */

interface NteArcScopeState {
  sinceS: number;
  sinceUp: number;
  _forceUp?: boolean;
}

function nteArcBucketKey(pool: { id: string; carryGroup?: string }, options: Record<string, unknown>): string {
  const group = str(options.carryGroup) || pool.carryGroup || pool.id;
  return `nte-arc::${group}`;
}

registerMechanicPlugin({
  id: 'nte-arc-research',
  name: '异环·弧盘研募 60/80 双保底',
  description:
    '《异环》弧盘研募计划（限定特刊）机制：基础 S 级弧盘 3%（当期限定占 25%）；至多 60 抽（6 次十连）保底任意 S 级弧盘，至多 80 抽（8 次十连）必得当期限定 S 级弧盘；中途歪常驻 S 弧盘不重置 80 抽大保底，进度跨限定特刊永久继承。',
  optionsDescription: '{ rarity?: 5, sHardLimit?: 60, upHardLimit?: 80, upChance?: 0.25 }',
  beforeRarityRoll(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const sHard = Math.max(2, num(ctx.options.sHardLimit, 60));
    const upHard = Math.max(sHard, num(ctx.options.upHardLimit, 80));
    const bKey = nteArcBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as NteArcScopeState;
    ss.sinceS = num(ss.sinceS, 0);
    ss.sinceUp = num(ss.sinceUp, 0);

    if (ss.sinceUp + 1 >= upHard) {
      ss._forceUp = true;
      return { forceRarity: rarity, reason: `${upHard} 抽当期限定弧盘硬保底` };
    }
    ss._forceUp = false;
    if (ss.sinceS + 1 >= sHard) {
      return { forceRarity: rarity, reason: `${sHard} 抽 S 级弧盘保底` };
    }
    return undefined;
  },
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return;
    const bKey = nteArcBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as NteArcScopeState;
    if (ss._forceUp) {
      ss._forceUp = false;
      return { forceUp: true, reason: `${num(ctx.options.upHardLimit, 80)} 抽限定弧盘必得` };
    }
    return { chanceOverride: num(ctx.options.upChance, 0.25) };
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const bKey = nteArcBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as NteArcScopeState;
    if (ctx.rarity === rarity) {
      ss.sinceS = 0;
      if (ctx.isUp) {
        ss.sinceUp = 0;
        ss._forceUp = false;
      } else {
        ss.sinceUp = num(ss.sinceUp, 0) + 1;
        ctx.tags.push('常驻 S 弧盘不重置 80 抽 UP 保底');
      }
    } else {
      ss.sinceS = num(ss.sinceS, 0) + 1;
      ss.sinceUp = num(ss.sinceUp, 0) + 1;
    }
  },
  computeTierCurve(ctx): TierCurveResult | undefined {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return undefined;
    const sHard = Math.max(2, num(ctx.options.sHardLimit, 60));
    const upHard = Math.max(sHard, num(ctx.options.upHardLimit, 80));
    const baseRate = ctx.pool.baseRates[String(rarity)] ?? 0.03;
    const bKey = nteArcBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<NteArcScopeState>;
    const startS = ctx.fromCurrent ? Math.min(sHard - 1, Math.max(0, num(ss.sinceS, 0))) : 0;
    const startUp = ctx.fromCurrent ? Math.min(upHard - 1, Math.max(0, num(ss.sinceUp, 0))) : 0;
    const maxFuture = Math.max(1, Math.min(sHard - startS, upHard - startUp));
    return buildTierCurveFromRates({
      rarity,
      label: '任意 S 级弧盘',
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter: startS,
      maxSteps: maxFuture,
      rateAt: (k) => (k >= maxFuture ? 1 : baseRate),
      note: `弧盘研募计划：基础 S 级 ${(baseRate * 100).toFixed(1)}%，至多 ${sHard} 抽（6 次十连）必出任意 S 级弧盘；至多 ${upHard} 抽（8 次十连）必得当期限定 S 级弧盘，跨期永久继承。`,
    });
  },
  inspectState(ctx) {
    const sHard = Math.max(2, num(ctx.options.sHardLimit, 60));
    const upHard = Math.max(sHard, num(ctx.options.upHardLimit, 80));
    const bKey = nteArcBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<NteArcScopeState>;
    const sinceS = Math.min(sHard - 1, Math.max(0, num(ss.sinceS, 0)));
    const sinceUp = Math.min(upHard - 1, Math.max(0, num(ss.sinceUp, 0)));
    return {
      pityChipOverrides: {
        5: '60 抽保 S · 80 抽必出 UP',
      },
      metrics: [
        {
          id: 'nte-arc-up-pity',
          title: '限定弧盘大保底',
          shortLabel: '限定弧盘',
          value: `${sinceUp}`,
          unit: `/${upHard}`,
          subtitle: `S 小保底 ${sinceS}/${sHard} · 跨期继承`,
          detail: `至多再研募 ${Math.max(1, upHard - sinceUp)} 抽必得当期限定 S 弧盘`,
          footnote: '单件基础 S 级 3%（25% 当期 UP）；中途歪常驻 S 不清空 80 抽大保底',
          progress: Math.min(100, (sinceUp / upHard) * 100),
          accent: '#c084fc',
          badge: { label: '60保S · 80必UP', tone: 'gold' },
        },
        {
          id: 'nte-arc-s-pity',
          title: 'S 级弧盘小保底',
          shortLabel: 'S 级保底',
          value: `${sinceS}`,
          unit: `/${sHard}`,
          subtitle: `至多再研募 ${Math.max(1, sHard - sinceS)} 抽必出 S 级弧盘`,
          progress: Math.min(100, (sinceS / sHard) * 100),
          accent: '#63d8ff',
          badge: { label: '仅限十连', tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'nte-arc-up-edit',
          label: `限定 S 弧盘未出抽数（0–${upHard - 1}）`,
          hint: '抽到常驻 S 弧盘不清零；仅抽到当期限定 S 弧盘归零',
          type: 'number',
          min: 0,
          max: upHard - 1,
          value: sinceUp,
          apply: (draft, nextVal) => {
            const safe = Math.min(upHard - 1, Math.max(0, Math.floor(Number(nextVal) || 0)));
            draft.plugins[bKey] = { ...(draft.plugins[bKey] || {}), sinceUp: safe };
          },
        },
        {
          id: 'nte-arc-s-edit',
          label: `任意 S 弧盘未出抽数（0–${sHard - 1}）`,
          type: 'number',
          min: 0,
          max: sHard - 1,
          value: sinceS,
          apply: (draft, nextVal) => {
            const safe = Math.min(sHard - 1, Math.max(0, Math.floor(Number(nextVal) || 0)));
            draft.plugins[bKey] = { ...(draft.plugins[bKey] || {}), sinceS: safe };
          },
        },
      ],
    };
  },
  resetScope({ pool, state, options }) {
    delete state.plugins[nteArcBucketKey(pool, options)];
  },
});
