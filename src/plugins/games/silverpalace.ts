import { buildTierCurveFromRates, registerMechanicPlugin } from '../../engine/plugins';
import type { TierCurveResult } from '../../engine/types';
import { getSharedPluginBucket, num, redistributeLowerTiers, str } from './shared';

/* -------------------------------------------------------------------------- */
/* 白银之城 —— 限时剧目 / 限时独白：常驻 5★ 不重置限定保底 + 66 抽起递增曲线    */
/* -------------------------------------------------------------------------- */

interface SilverPalaceScopeState {
  limitedPity: number;
  _forceLimited?: boolean;
  _limShare?: number;
}

function silverPalaceBucketKey(pool: { id: string; carryGroup?: string }, options: Record<string, unknown>): string {
  const group = str(options.carryGroup) || pool.carryGroup || pool.id;
  return `sp-non-reset::${group}`;
}

function evalSilverPalaceRates(
  drawNumber: number,
  options: Record<string, unknown>,
): { limProb: number; stdProb: number; total5: number; isHard: boolean; isSoft: boolean } {
  const hardLimit = Math.max(2, num(options.hardLimit, 100));
  const softStartAt = Math.max(1, Math.min(hardLimit - 1, num(options.softStartAt, 66)));
  const limBase = Math.max(0, Math.min(1, num(options.limitedBaseRate, 0.004)));
  const stdBase = Math.max(0, Math.min(1, num(options.standardBaseRate, 0.004)));
  const penult = Math.max(limBase, Math.min(1, num(options.penultimateRate, hardLimit >= 100 ? 0.3 : 0.144)));
  const exponent = Math.max(0.2, Math.min(10, num(options.exponent, hardLimit >= 100 ? 2.0 : 1.8)));

  if (drawNumber >= hardLimit) {
    return { limProb: 1, stdProb: 0, total5: 1, isHard: true, isSoft: false };
  }
  if (drawNumber >= softStartAt) {
    const steps = Math.max(1, hardLimit - softStartAt);
    const t = Math.min(1, (drawNumber - softStartAt + 1) / steps);
    const limProb = Math.min(1, limBase + (penult - limBase) * Math.pow(t, exponent));
    const stdProb = Math.min(Math.max(0, 1 - limProb), stdBase);
    return { limProb, stdProb, total5: Math.min(1, limProb + stdProb), isHard: false, isSoft: true };
  }
  return {
    limProb: limBase,
    stdProb: stdBase,
    total5: Math.min(1, limBase + stdBase),
    isHard: false,
    isSoft: false,
  };
}

registerMechanicPlugin({
  id: 'sp-non-reset-pity',
  name: '白银之城·常驻不重置限定保底',
  description:
    '《白银之城》限时剧目（100 抽）与限时独白（80 抽）专属机制：常驻 5★（0.4%）与当期限定 5★（0.4%）双轨独立；中途抽到常驻 5★ 不重置限定保底计数；第 66 抽起仅提升当期限定 5★ 概率（第 99 抽 30% / 第 79 抽 14.4%），满保底必得当期限定，跨同类型卡池继承。',
  optionsDescription:
    '{ rarity?: 5, hardLimit: 100|80, softStartAt?: 66, limitedBaseRate?: 0.004, standardBaseRate?: 0.004, penultimateRate?: 0.30|0.144, exponent?: 2.0|1.8 }',
  beforeRarityRoll(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const bKey = silverPalaceBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as SilverPalaceScopeState;
    ss.limitedPity = num(ss.limitedPity, 0);
    const drawNumber = ss.limitedPity + 1;
    const { limProb, total5, isHard, isSoft } = evalSilverPalaceRates(drawNumber, ctx.options);

    if (isHard) {
      ss._forceLimited = true;
      ss._limShare = 1;
      return { forceRarity: rarity, reason: `${num(ctx.options.hardLimit, 100)} 抽限定硬保底` };
    }

    ss._forceLimited = false;
    ss._limShare = total5 > 0 ? limProb / total5 : 1;

    return {
      probabilities: redistributeLowerTiers(ctx, rarity, total5),
      reason: isSoft ? '66 抽限定递增' : undefined,
    };
  },
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return;
    const bKey = silverPalaceBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as SilverPalaceScopeState;
    if (ss._forceLimited) {
      ss._forceLimited = false;
      return { forceUp: true, reason: `${num(ctx.options.hardLimit, 100)} 抽限定必得` };
    }
    const share = typeof ss._limShare === 'number' ? ss._limShare : 0.5;
    return { chanceOverride: share };
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 5);
    const bKey = silverPalaceBucketKey(ctx.pool, ctx.options);
    const ss = getSharedPluginBucket(ctx.state, bKey) as unknown as SilverPalaceScopeState;
    if (ctx.rarity === rarity && ctx.isUp) {
      ss.limitedPity = 0;
      ss._forceLimited = false;
    } else {
      ss.limitedPity = num(ss.limitedPity, 0) + 1;
      if (ctx.rarity === rarity && !ctx.isUp) {
        ctx.tags.push('常驻 5★ 不重置限定保底');
      }
    }
  },
  computeTierCurve(ctx): TierCurveResult | undefined {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity) return undefined;
    const hardLimit = Math.max(2, num(ctx.options.hardLimit, 100));
    const bKey = silverPalaceBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<SilverPalaceScopeState>;
    const startCounter = ctx.fromCurrent ? Math.min(hardLimit - 1, Math.max(0, num(ss.limitedPity, 0))) : 0;
    const softStartAt = num(ctx.options.softStartAt, 66);
    const penult = num(ctx.options.penultimateRate, hardLimit >= 100 ? 0.3 : 0.144);
    return buildTierCurveFromRates({
      rarity,
      label: `当期限定 ${ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`}`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      maxSteps: Math.max(1, hardLimit - startCounter),
      rateAt: (_k, totalPityCount) => evalSilverPalaceRates(totalPityCount, ctx.options).limProb,
      note: `《白银之城》限定保底曲线：中途抽到常驻 5★ 不清空保底计数；第 ${softStartAt} 抽起限定概率递增至第 ${hardLimit - 1} 抽 ${(penult * 100).toFixed(1)}%，第 ${hardLimit} 抽 100% 必得当期限定。`,
    });
  },
  inspectState(ctx) {
    const hardLimit = Math.max(2, num(ctx.options.hardLimit, 100));
    const softStartAt = num(ctx.options.softStartAt, 66);
    const bKey = silverPalaceBucketKey(ctx.pool, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<SilverPalaceScopeState>;
    const current = Math.min(hardLimit - 1, Math.max(0, num(ss.limitedPity, 0)));
    const next = evalSilverPalaceRates(current + 1, ctx.options);
    return {
      pityChipOverrides: {
        5: `常驻不重置 · ${hardLimit} 抽必中 UP`,
      },
      metrics: [
        {
          id: 'sp-limited-pity',
          title: '限定 5★ 保底（常驻不重置）',
          shortLabel: '限定保底',
          value: `${current}`,
          unit: `/${hardLimit}`,
          subtitle: `下抽限定 ${(next.limProb * 100).toFixed(next.limProb < 0.1 ? 2 : 1)}%`,
          detail: `至多再抽 ${Math.max(1, hardLimit - current)} 抽必得当期限定`,
          footnote: `第 ${softStartAt} 抽起递增；中途出常驻 5★ 不清空计数；跨同类型限定池继承`,
          progress: Math.min(100, (current / hardLimit) * 100),
          accent: '#c0d6ff',
          badge: next.isSoft || next.isHard ? { label: '递增生效中', tone: 'gold' } : { label: '常驻不重置', tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'sp-limited-pity-edit',
          label: `限定 5★ 保底已垫抽数（0–${hardLimit - 1}）`,
          hint: '仅获得当期限定 5★ 时归零；抽到常驻 5★ 不清零',
          type: 'number',
          min: 0,
          max: hardLimit - 1,
          value: current,
          apply: (draft, nextVal) => {
            const safe = Math.min(hardLimit - 1, Math.max(0, Math.floor(Number(nextVal) || 0)));
            draft.plugins[bKey] = { ...(draft.plugins[bKey] || {}), limitedPity: safe };
          },
        },
      ],
    };
  },
  resetScope({ pool, state, options }) {
    delete state.plugins[silverPalaceBucketKey(pool, options)];
  },
});
