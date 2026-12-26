import { buildTierCurveFromRates, pluginStateKey, registerMechanicPlugin } from '../../engine/plugins';
import type { TierCurveResult } from '../../engine/types';
import { num, strArr } from './shared';

/* -------------------------------------------------------------------------- */
/* 绝区零 —— 常驻频段新人保底：首个 S 信号必为代理人（至多 50 抽，仅限一次）      */
/* -------------------------------------------------------------------------- */

registerMechanicPlugin({
  id: 'zzz-standard-newcomer',
  name: '绝区零常驻首个 S 必为代理人',
  description:
    '在常驻频段尚未获得过 S 级信号时，S 级结果只会从常驻 6 名 S 级代理人中分配（不会出 S 音擎），且最多 50 抽必出首个 S；获得首个 S 后自动切换为常规常驻规则。',
  optionsDescription: '{ agentItemIds: string[], rarity?: 5, hardAt?: 50 }',
  beforeRarityRoll(ctx) {
    if (ctx.isFreeBonus || ctx.pluginData.firstSDone) return;
    const hardAt = num(ctx.options.hardAt, 50);
    const rarity = num(ctx.options.rarity, 5);
    const counter = num(ctx.pityCounters[rarity], 0);
    if (counter + 1 >= hardAt) {
      return { forceRarity: rarity, reason: '常驻新人保底：50 抽内必出 S 代理人' };
    }
    return undefined;
  },
  beforeFeatured(ctx) {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity || ctx.isFreeBonus || ctx.pluginData.firstSDone) return;
    const ids = strArr(ctx.options.agentItemIds);
    if (ids.length) return { customCandidateIds: ids, reason: '常驻新人首个 S 限定为代理人' };
    return undefined;
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    if (ctx.rarity === num(ctx.options.rarity, 5)) ctx.pluginData.firstSDone = true;
  },
  computeTierCurve(ctx): TierCurveResult | undefined {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity || ctx.pluginData.firstSDone) return undefined;
    const hardAt = num(ctx.options.hardAt, 50);
    const pRule = ctx.pool.pityRules.find((r) => r.rarity === rarity);
    const group = pRule?.carryGroup || ctx.pool.carryGroup || ctx.pool.id;
    const startCounter = ctx.fromCurrent
      ? Math.min(hardAt - 1, Math.max(0, ctx.state.pity[`${group}::rarity:${rarity}`] || 0))
      : 0;
    const baseRate = ctx.pool.baseRates[String(rarity)] ?? 0.006;
    return buildTierCurveFromRates({
      rarity,
      label: ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      maxSteps: Math.max(1, hardAt - startCounter),
      rateAt: (_k, totalPityCount) => (totalPityCount >= hardAt ? 1 : baseRate),
      note: `常驻频段新人保护生效中：至多 ${hardAt} 抽必出首个 S 级代理人（出首个 S 后自动恢复常规 90 抽规则）。`,
    });
  },
  inspectState(ctx) {
    const done = Boolean(ctx.pluginData.firstSDone);
    const hardAt = num(ctx.options.hardAt, 50);
    const rarity = num(ctx.options.rarity, 5);
    const pRule = ctx.pool.pityRules.find((r) => r.rarity === rarity);
    const group = pRule?.carryGroup || ctx.pool.carryGroup || ctx.pool.id;
    const counter = ctx.state.pity[`${group}::rarity:${rarity}`] || 0;
    const key = pluginStateKey(ctx.pool, ctx.entry);
    return {
      metrics: [
        {
          id: 'zzz-std-newcomer-metric',
          title: '常驻新人首 S 代理人',
          shortLabel: '首S代理人',
          consumedWarning: done ? '常驻频段 50 抽新人保底已消耗，当前按常规 90 抽保底计算。' : undefined,
          value: done ? '已用' : `${Math.min(counter, hardAt)}`,
          unit: done ? '' : `/${hardAt}`,
          subtitle: done ? '已切回常规常驻 90 抽规则' : `至多再抽 ${Math.max(1, hardAt - counter)} 抽必出常驻 S 代理人`,
          footnote: '永久生效仅限一次，首个 S 不会歪常驻 S 音擎',
          progress: done ? 100 : Math.min(100, (counter / hardAt) * 100),
          accent: '#c4f178',
          badge: done ? { label: '已毕业', tone: 'neutral' } : { label: '首 S 必代理人', tone: 'success' },
        },
      ],
      editableFields: [
        {
          id: 'zzz-first-s-done',
          label: '常驻新人首 S 代理人保底已触发',
          type: 'boolean',
          value: done,
          apply: (draft, nextVal) => {
            draft.plugins[key] = { ...(draft.plugins[key] || {}), firstSDone: Boolean(nextVal) };
          },
        },
      ],
    };
  },
});
