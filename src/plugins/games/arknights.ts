import { pluginStateKey, registerMechanicPlugin } from '../../engine/plugins';
import { num, str, strArr } from './shared';

/* -------------------------------------------------------------------------- */
/* 明日方舟 —— 定向选调 / 选调 150                                              */
/* -------------------------------------------------------------------------- */

registerMechanicPlugin({
  id: 'ak-selector-pity',
  name: '明日方舟 150 选调 / 定向选调',
  description:
    'mode=consecutive：连续 150 次寻访未获得该 UP 6★ 后，下一次 6★ 必为该 UP（定向选调，当期一次）；mode=cumulative：累计 150 次寻访后，下一 6★ 必为选调 UP。均不跨池继承，只改判 6★ 归属而不强改非 6★ 抽的档位概率。',
  optionsDescription: '{ mode: "consecutive" | "cumulative", atCount?: 150, rarity?: 6 }',
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    if (ctx.rarity !== rarity) return;
    const pd = ctx.pluginData;
    if (pd.used === true) return;
    const atCount = num(ctx.options.atCount, 150);
    const mode = str(ctx.options.mode, 'consecutive');
    if (mode === 'consecutive') {
      if (num(pd.consecutiveSinceUp, 0) >= atCount) {
        pd.used = true;
        return { forceUp: true, reason: '定向选调触发：下一次 6★ 必为当期 UP' };
      }
    } else if (ctx.pullsInPool >= atCount) {
      pd.used = true;
      return { forceUp: true, reason: '选调保底触发：累计达标后下一 6★ 必为选调 UP' };
    }
    return undefined;
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    const mode = str(ctx.options.mode, 'consecutive');
    if (mode === 'consecutive') {
      // 官方规则按“连续未获得当期 UP 6★ 的寻访次数”累计，而非按 6★ 出现次数累计。
      if (ctx.rarity === rarity && ctx.isUp) {
        ctx.pluginData.consecutiveSinceUp = 0;
      } else {
        ctx.pluginData.consecutiveSinceUp = num(ctx.pluginData.consecutiveSinceUp, 0) + 1;
      }
    } else {
      ctx.pluginData.cumulativeCount = ctx.pullsInPool;
    }
  },
  inspectState(ctx) {
    const atCount = num(ctx.options.atCount, 150);
    const mode = str(ctx.options.mode, 'consecutive');
    const used = ctx.pluginData.used === true;
    const current =
      mode === 'consecutive'
        ? num(ctx.pluginData.consecutiveSinceUp, 0)
        : ctx.state.poolPulls[ctx.pool.id] || 0;
    const ready = !used && current >= atCount;
    const key = pluginStateKey(ctx.pool, ctx.entry);
    return {
      metrics: [
        {
          id: 'ak-selector-pity-metric',
          title: mode === 'consecutive' ? '150 定向选调' : '150 累计选调',
          shortLabel: `${atCount} 选调`,
          consumedWarning: used
            ? `当前卡池的一次性「${atCount} 抽定向选调」已消耗，后续每次 6★ 均为常规概率。`
            : undefined,
          value: used ? '已用' : `${current}`,
          unit: used ? '' : `/${atCount}`,
          subtitle: used ? '当期一次已消耗' : ready ? '下次 6★ 必为 UP' : `还差 ${Math.max(0, atCount - current)} 抽激活`,
          detail: '仅改判下一次 6★ 归属，不强改档位率',
          footnote: '不跨池继承；当期寻访仅生效一次',
          progress: used ? 100 : Math.min(100, (current / atCount) * 100),
          accent: '#67e3ad',
          badge: used
            ? { label: '当期已用', tone: 'neutral' }
            : ready
              ? { label: '下次 6★ 必 UP', tone: 'gold' }
              : { label: '累计中', tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'ak-selector-count',
          label: `定向选调：连续未出 UP 抽数（上限 ${atCount}）`,
          type: 'number',
          min: 0,
          max: atCount * 2,
          value: current,
          apply: (draft, nextVal) => {
            draft.plugins[key] = {
              ...(draft.plugins[key] || {}),
              consecutiveSinceUp: Math.max(0, Number(nextVal) || 0),
            };
          },
        },
        {
          id: 'ak-selector-used',
          label: '定向选调已消耗（当期不再触发）',
          type: 'boolean',
          value: used,
          apply: (draft, nextVal) => {
            draft.plugins[key] = { ...(draft.plugins[key] || {}), used: Boolean(nextVal) };
          },
        },
      ],
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 明日方舟 —— 跨年欢庆寻访：首次 6★ 必为未拥有 6★                               */
/* -------------------------------------------------------------------------- */

registerMechanicPlugin({
  id: 'ak-unowned-first-six',
  name: '跨年欢庆首次 6★ 未拥有保护',
  description:
    '本池首次获得的 6★ 从「卡池可出范围内你尚未拥有的 6★」里均等抽取；若均已拥有则从全部范围内 6★ 抽取。获得首个 6★ 后不再触发。',
  optionsDescription: '{ rarity?: 6, candidateIds?: string[] }',
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    if (ctx.rarity !== rarity || ctx.pluginData.firstSixDone) return;
    const specified = strArr(ctx.options.candidateIds);
    const poolIds = specified.length ? specified : ctx.pool.itemIds;
    const allSix = poolIds
      .map((id) => ctx.itemCatalog.get(id))
      .filter((i): i is NonNullable<typeof i> => i !== undefined && i.rarity === rarity);
    const unowned = allSix.filter((i) => !(ctx.state.owned[i.id] > 0));
    ctx.pluginData.firstSixDone = true;
    if (unowned.length) {
      return {
        customCandidateIds: unowned.map((i) => i.id),
        reason: '跨年选调：首次 6★ 从未拥有干员中获得',
      };
    }
    return {
      customCandidateIds: allSix.map((i) => i.id),
      reason: '跨年选调：范围内 6★ 已全拥有，均等抽取',
    };
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    if (ctx.rarity === num(ctx.options.rarity, 6)) ctx.pluginData.firstSixDone = true;
  },
  inspectState(ctx) {
    const done = Boolean(ctx.pluginData.firstSixDone);
    const key = pluginStateKey(ctx.pool, ctx.entry);
    return {
      metrics: [
        {
          id: 'ak-unowned-first-six-metric',
          title: '首次 6★ 未拥有保护',
          shortLabel: '首金未拥有',
          value: done ? '已用' : '生效中',
          subtitle: done ? '后续 6★ 按常规概率分配' : '首个 6★ 必从未拥有干员中出',
          progress: done ? 100 : 0,
          accent: '#67e3ad',
          badge: done ? { label: '已触发', tone: 'neutral' } : { label: '首金保护', tone: 'success' },
        },
      ],
      editableFields: [
        {
          id: 'ak-unowned-done',
          label: '首次 6★ 未拥有保护已消耗',
          type: 'boolean',
          value: done,
          apply: (draft, nextVal) => {
            draft.plugins[key] = { ...(draft.plugins[key] || {}), firstSixDone: Boolean(nextVal) };
          },
        },
      ],
    };
  },
});
