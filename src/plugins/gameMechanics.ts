import { registerMechanicPlugin } from '../engine/plugins';
import type { EngineState } from '../engine/types';

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}
function strArr(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function getSharedPluginBucket(state: EngineState, key: string): Record<string, unknown> {
  if (!state.plugins[key]) state.plugins[key] = {};
  return state.plugins[key];
}

/* -------------------------------------------------------------------------- */
/* 崩坏：星穹铁道 —— 「星缘相邀」7 槽自定义角色                                */
/* -------------------------------------------------------------------------- */

export function starLinkSlotSelectionKey(groupKey: string, slotIndex: number): string {
  return `hsr-starlink::${groupKey}::${slotIndex}`;
}

export function getStarLinkSlots(
  state: EngineState,
  groupKey: string,
  defaultIds: string[],
): string[] {
  const out: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const saved = state.selections[starLinkSlotSelectionKey(groupKey, i)];
    out.push(saved || defaultIds[i] || defaultIds[0] || '');
  }
  return out;
}

registerMechanicPlugin({
  id: 'hsr-star-link',
  name: '星铁「星缘相邀」自定义槽位',
  description:
    '抽中 5★ 后先按 50% 判定当期 UP；未触发分支在 7 个自定义槽 + UP 槽共 8 个等权槽位中抽取（若 7 槽包含当期 UP，UP 占 2/8=25%，否则 1/8=12.5%）。无论哪个分支获得 UP，保底均重置。',
  optionsDescription:
    '{ rarity?: 5, groupKey?: string, selectedIds: string[]（7个默认槽）, candidateIds?: string[] }',
  beforeFeatured(ctx) {
    const rarity = num(ctx.options.rarity, 5);
    if (ctx.rarity !== rarity || ctx.isFreeBonus) return;
    const featured = ctx.pool.featuredRules.find((f) => f.rarity === rarity);
    const mainUpId = str(ctx.options.upItemId) || featured?.upItemIds[0] || '';
    const groupKey = str(ctx.options.groupKey, 'hsr-starlink-default');
    const defaultIds = strArr(ctx.options.selectedIds);
    const selected = getStarLinkSlots(ctx.state, groupKey, defaultIds);
    const cleanSelected = selected.filter(Boolean).slice(0, 7);
    while (cleanSelected.length < 7) cleanSelected.push(defaultIds[0] || mainUpId);

    const roll = ctx.rng.next();
    if (roll < ctx.baseChance) {
      return { forceUp: true, reason: '星缘相邀 UP 分支命中' };
    }
    const slots = [...cleanSelected, mainUpId];
    return {
      customCandidateIds: slots,
      reason: '星缘相邀 8 槽均等抽取',
    };
  },
});

/* -------------------------------------------------------------------------- */
/* 明日方舟 —— 定向选调 / 选调 150                                              */
/* -------------------------------------------------------------------------- */

registerMechanicPlugin({
  id: 'ak-selector-pity',
  name: '明日方舟 150 选调 / 定向选调',
  description:
    'mode=consecutive：连续 150 次未获得该 UP 后，下一次 6★ 必为该 UP（定向选调，当期一次）；mode=cumulative：累计 150 次寻访后，下一 6★ 必为选调 UP。均不跨池继承，只改判 6★ 归属而不强改非 6★ 抽的档位概率。',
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
    if (ctx.rarity !== rarity) return;
    if (str(ctx.options.mode, 'consecutive') === 'consecutive') {
      const count = num(ctx.pluginData.consecutiveSinceUp, 0) + 1;
      ctx.pluginData.consecutiveSinceUp = ctx.isUp ? 0 : count;
    } else {
      ctx.pluginData.cumulativeCount = ctx.pullsInPool;
    }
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
});

/* -------------------------------------------------------------------------- */
/* 终末地 —— 角色寻访 120 井 + 加急招募 + 情报书 + 240 信物                       */
/* -------------------------------------------------------------------------- */

interface HeadhuntScopeState {
  normalPulls: number;
  up120Done: boolean;
  grantedFreeAt: number[];
  nextTokenAt: number;
  grantedInfoBook: boolean;
  _forceUp120?: boolean;
}

registerMechanicPlugin({
  id: 'ef-headhunt-guarantees',
  name: '终末地角色寻访 120 井 / 加急招募 / 信物',
  description:
    '特许/重构角色寻访：80/10 抽保底按 pityScope 共享；120 首次 UP 大保底按池或同名系列继承（第 120 抽若仍未获得 UP 则强制出 UP 6★）；免费加急招募按基础概率且不吃也不改保底；240 抽循环赠送 UP 信物（计为 +1 持有）。',
  optionsDescription:
    '{ mode: "chartered" | "reforge", rarity?: 6, seriesKey?: string, freeCurrencyId?: string, infoBookCurrencyId?: string, freePullsAt?: number[] }',
  beforeRarityRoll(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    const seriesKey = str(ctx.options.seriesKey, `pool:${ctx.pool.id}`);
    const ss = getSharedPluginBucket(
      ctx.state,
      `ef-headhunt::${str(ctx.options.mode, 'chartered')}::${seriesKey}`,
    ) as unknown as HeadhuntScopeState;
    ss.normalPulls = num(ss.normalPulls, 0);
    ss.up120Done = Boolean(ss.up120Done);
    if (!ss.up120Done && ss.normalPulls + 1 >= 120) {
      ss._forceUp120 = true;
      return { forceRarity: rarity, reason: '120 大保底：必出 6★' };
    }
    return undefined;
  },
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    if (ctx.rarity !== rarity) return;
    const seriesKey = str(ctx.options.seriesKey, `pool:${ctx.pool.id}`);
    const ss = getSharedPluginBucket(
      ctx.state,
      `ef-headhunt::${str(ctx.options.mode, 'chartered')}::${seriesKey}`,
    ) as unknown as HeadhuntScopeState;
    if (ss._forceUp120) {
      ss._forceUp120 = false;
      return { forceUp: true, reason: '120 大保底：必得当期 UP' };
    }
    return undefined;
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    const mode = str(ctx.options.mode, 'chartered');
    const seriesKey = str(ctx.options.seriesKey, `pool:${ctx.pool.id}`);
    const ss = getSharedPluginBucket(
      ctx.state,
      `ef-headhunt::${mode}::${seriesKey}`,
    ) as unknown as HeadhuntScopeState;
    ss.normalPulls = num(ss.normalPulls, 0) + 1;
    ss.grantedFreeAt = Array.isArray(ss.grantedFreeAt) ? ss.grantedFreeAt : [];
    ss.nextTokenAt = num(ss.nextTokenAt, 240) || 240;

    if (ctx.rarity === rarity && ctx.isUp) {
      ss.up120Done = true;
      ss._forceUp120 = false;
    }

    const defaultFreeAt = mode === 'reforge' ? [30, 60, 90] : [30];
    const freeAt = Array.isArray(ctx.options.freePullsAt)
      ? ctx.options.freePullsAt.map((x) => num(x, 0)).filter((x) => x > 0)
      : defaultFreeAt;
    const freeCurrencyId = str(ctx.options.freeCurrencyId, 'freePull');
    for (const threshold of freeAt) {
      if (ss.normalPulls >= threshold && !ss.grantedFreeAt.includes(threshold)) {
        ss.grantedFreeAt.push(threshold);
        ctx.state.wallet[freeCurrencyId] = (ctx.state.wallet[freeCurrencyId] || 0) + 10;
        ctx.tags.push('加急招募赠礼达成：+10 次免费招募（不占保底）');
      }
    }

    if (mode === 'chartered' && !ss.grantedInfoBook && ss.normalPulls >= 60) {
      ss.grantedInfoBook = true;
      const infoCurrency = str(ctx.options.infoBookCurrencyId, '');
      if (infoCurrency) {
        ctx.state.wallet[infoCurrency] = (ctx.state.wallet[infoCurrency] || 0) + 10;
        ctx.tags.push('寻访情报书 ×1（折算为 10 张通用特许寻访凭证）');
      } else {
        ctx.tags.push('获得寻访情报书 ×1');
      }
    }

    while (ss.normalPulls >= ss.nextTokenAt) {
      ss.nextTokenAt += 240;
      const targetUpId =
        str(ctx.options.upItemId, '') ||
        ctx.pool.featuredRules.find((f) => f.rarity === rarity)?.upItemIds[0] ||
        ctx.item.id;
      ctx.state.owned[targetUpId] = (ctx.state.owned[targetUpId] || 0) + 1;
      ctx.tags.push('240 抽信物赠礼：+1 当期 UP 信物');
    }
  },
});

/* -------------------------------------------------------------------------- */
/* 终末地 —— 武库申领 / 重构申领（一次 10 件武器）                               */
/* -------------------------------------------------------------------------- */

interface ArsenalInstanceState {
  bundlesDone: number;
  miss6Bundles: number;
  curHas6: boolean;
  curHas5Plus: boolean;
  curHasUp: boolean;
  _forceUpNow?: boolean;
}

interface ArsenalSeriesState {
  up8Miss: number;
  up8Done: boolean;
}

registerMechanicPlugin({
  id: 'ef-arsenal',
  name: '终末地武库/重构申领（一次 10 件武器）',
  description:
    '一次“申领”产出 10 件武器（保底含 5★+），单件基础率 6★ 4%（UP 占 25%）/ 5★ 15% / 4★ 81%；4 次申领 6★ 保底仅当期实例，8 次申领 UP 保底按系列继承且仅一次；第 10/18/26/34… 次交替送补充武库箱（非 UP 6★）与 UP 武器，均不耗保底计数。',
  optionsDescription:
    '{ mode: "normal" | "reforge", seriesKey?: string, upItemId?: string, boxTargetId?: string }',
  beforeRarityRoll(ctx) {
    const itemsPerUnit = Math.max(1, ctx.pool.itemsPerUnit || 10);
    const indexInBundle = ctx.itemIndexInBundle ?? itemsPerUnit;
    const pd = ctx.pluginData as unknown as ArsenalInstanceState;
    pd.curHas6 = Boolean(pd.curHas6);
    pd.curHas5Plus = Boolean(pd.curHas5Plus);
    pd.curHasUp = Boolean(pd.curHasUp);
    pd.miss6Bundles = num(pd.miss6Bundles, 0);

    const mode = str(ctx.options.mode, 'normal');
    const seriesKey = str(ctx.options.seriesKey, `pool:${ctx.pool.id}`);
    const ssKey =
      mode === 'reforge'
        ? `ef-arsenal-series::${seriesKey}`
        : `ef-arsenal-series::pool:${ctx.pool.id}`;
    const ss = getSharedPluginBucket(ctx.state, ssKey) as unknown as ArsenalSeriesState;
    ss.up8Miss = num(ss.up8Miss, 0);
    ss.up8Done = Boolean(ss.up8Done);

    const baseProb: Record<number, number> = { 6: 0.04, 5: 0.15, 4: 0.81 };

    if (indexInBundle === itemsPerUnit) {
      if (!ss.up8Done && ss.up8Miss >= 7 && !pd.curHasUp) {
        pd._forceUpNow = true;
        return { forceRarity: 6, reason: '第 8 次申领 UP 保底' };
      }
      if (pd.miss6Bundles >= 3 && !pd.curHas6) {
        return { forceRarity: 6, reason: '第 4 次申领 6★ 保底' };
      }
      if (!pd.curHas5Plus) {
        return { probabilities: { 6: 0.04, 5: 0.96, 4: 0 }, reason: '本次申领 5★+ 保底' };
      }
    }
    return { probabilities: baseProb };
  },
  beforeFeatured(ctx) {
    const pd = ctx.pluginData as unknown as ArsenalInstanceState;
    if (pd._forceUpNow) {
      pd._forceUpNow = false;
      return { forceUp: true, reason: '第 8 次申领必得 UP 武器' };
    }
    return undefined;
  },
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const pd = ctx.pluginData as unknown as ArsenalInstanceState;
    const rarity = ctx.rarity;
    if (rarity >= 5) pd.curHas5Plus = true;
    if (rarity === 6) pd.curHas6 = true;
    if (rarity === 6 && ctx.isUp) pd.curHasUp = true;

    const itemsPerUnit = Math.max(1, ctx.pool.itemsPerUnit || 10);
    if (ctx.pullsInPool % itemsPerUnit !== 0) return;

    pd.bundlesDone = num(pd.bundlesDone, 0) + 1;
    pd.miss6Bundles = pd.curHas6 ? 0 : num(pd.miss6Bundles, 0) + 1;

    const mode = str(ctx.options.mode, 'normal');
    const seriesKey = str(ctx.options.seriesKey, `pool:${ctx.pool.id}`);
    const ssKey =
      mode === 'reforge'
        ? `ef-arsenal-series::${seriesKey}`
        : `ef-arsenal-series::pool:${ctx.pool.id}`;
    const ss = getSharedPluginBucket(ctx.state, ssKey) as unknown as ArsenalSeriesState;
    ss.up8Miss = pd.curHasUp ? 0 : num(ss.up8Miss, 0) + 1;
    if (pd.curHasUp) ss.up8Done = true;

    const n = pd.bundlesDone;
    const upItemId =
      str(ctx.options.upItemId, '') ||
      ctx.pool.featuredRules.find((f) => f.rarity === 6)?.upItemIds[0] ||
      '';
    const boxChoice =
      ctx.state.selections[`ef-box::${ctx.pool.id}`] || str(ctx.options.boxTargetId, '');
    if (n === 10 || (n >= 18 && (n - 18) % 8 === 0)) {
      const isUpSlot = n >= 18 && ((n - 18) / 8) % 2 === 0;
      if (isUpSlot && upItemId) {
        ctx.state.owned[upItemId] = (ctx.state.owned[upItemId] || 0) + 1;
        ctx.tags.push(`第 ${n} 次申领赠礼：额外 +1 当期 UP 6★ 武器（不影响保底）`);
      } else {
        const offSix = ctx.pool.itemIds
          .map((id) => ctx.itemCatalog.get(id))
          .filter((it): it is NonNullable<typeof it> => it !== undefined && it.rarity === 6 && it.id !== upItemId);
        const boxItem = (boxChoice && offSix.find((i) => i.id === boxChoice)) || offSix[0];
        if (boxItem) {
          ctx.state.owned[boxItem.id] = (ctx.state.owned[boxItem.id] || 0) + 1;
          ctx.tags.push(`第 ${n} 次申领赠礼：补充武库箱自选 6★（${boxItem.name}）`);
        }
      }
    }

    pd.curHas6 = false;
    pd.curHas5Plus = false;
    pd.curHasUp = false;
    pd._forceUpNow = false;
  },
});

/* -------------------------------------------------------------------------- */
/* 终末地 —— 启程寻访里程碑武器补给                                              */
/* -------------------------------------------------------------------------- */

registerMechanicPlugin({
  id: 'ef-beginner-journey',
  name: '终末地启程寻访武器补给里程碑',
  description:
    '累计寻访达到指定次数（默认 40）后，从启程武器补给中自选一把 6★ 武器（通过选择项 ef-journey::{poolId} 配置，默认第一把候选），仅发放一次且不影响保底。',
  optionsDescription: '{ atPulls?: 40, weaponItemIds?: string[] }',
  afterPull(ctx) {
    if (ctx.isFreeBonus) return;
    const at = num(ctx.options.atPulls, 40);
    const key = `ef-journey-claimed::${ctx.pool.id}`;
    if (ctx.pluginData[key]) return;
    if (ctx.pullsInPool < at) return;
    ctx.pluginData[key] = true;
    const candidateId =
      ctx.state.selections[`ef-journey::${ctx.pool.id}`] || strArr(ctx.options.weaponItemIds)[0] || '';
    const item = candidateId ? ctx.itemCatalog.get(candidateId) : undefined;
    if (item) {
      ctx.state.owned[item.id] = (ctx.state.owned[item.id] || 0) + 1;
      ctx.tags.push(`启程寻访完成 ${at} 抽：自选补给获得「${item.name}」`);
    }
  },
});

/* -------------------------------------------------------------------------- */
/* 绝区零 —— 常驻频段新人保底：首个 S 信号必为代理人（至多 50 抽，仅限一次）      */
/* 官方公示：首个 S 必为代理人，至多 50 抽；获得首个 S 后按常驻普通保底规则执行。  */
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
});
