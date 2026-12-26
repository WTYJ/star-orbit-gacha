import { buildTierCurveFromRates, pluginStateKey, registerMechanicPlugin } from '../../engine/plugins';
import type { TierCurveResult } from '../../engine/types';
import { getSharedPluginBucket, num, str, strArr } from './shared';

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

function headhuntBucketKey(poolId: string, options: Record<string, unknown>): string {
  const mode = str(options.mode, 'chartered');
  const seriesKey = str(options.seriesKey, `pool:${poolId}`);
  return `ef-headhunt::${mode}::${seriesKey}`;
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
    const upLimit = Math.max(1, num(ctx.options.upLimit, 120));
    const ss = getSharedPluginBucket(
      ctx.state,
      headhuntBucketKey(ctx.pool.id, ctx.options),
    ) as unknown as HeadhuntScopeState;
    ss.normalPulls = num(ss.normalPulls, 0);
    ss.up120Done = Boolean(ss.up120Done);
    if (!ss.up120Done && ss.normalPulls + 1 >= upLimit) {
      ss._forceUp120 = true;
      return { forceRarity: rarity, reason: `${upLimit} 大保底：必出 6★` };
    }
    return undefined;
  },
  beforeFeatured(ctx) {
    if (ctx.isFreeBonus) return;
    const rarity = num(ctx.options.rarity, 6);
    if (ctx.rarity !== rarity) return;
    const ss = getSharedPluginBucket(
      ctx.state,
      headhuntBucketKey(ctx.pool.id, ctx.options),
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
    const ss = getSharedPluginBucket(
      ctx.state,
      headhuntBucketKey(ctx.pool.id, ctx.options),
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
  inspectState(ctx) {
    const mode = str(ctx.options.mode, 'chartered');
    const upLimit = Math.max(1, num(ctx.options.upLimit, 120));
    const bKey = headhuntBucketKey(ctx.pool.id, ctx.options);
    const ss = (ctx.state.plugins[bKey] || {}) as Partial<HeadhuntScopeState>;
    const normalPulls = num(ss.normalPulls, 0);
    const up120Done = Boolean(ss.up120Done);
    const defaultFreeAt = mode === 'reforge' ? [30, 60, 90] : [30];
    const freeAt = Array.isArray(ctx.options.freePullsAt)
      ? ctx.options.freePullsAt.map((x) => num(x, 0)).filter((x) => x > 0)
      : defaultFreeAt;
    const grantedFreeAt = Array.isArray(ss.grantedFreeAt) ? ss.grantedFreeAt : [];
    const nextFree = freeAt.find((t) => !grantedFreeAt.includes(t));
    const nextTokenAt = num(ss.nextTokenAt, 240) || 240;
    const scopeHint = mode === 'reforge' ? '同名重构系列继承' : '仅当期特许池独立';

    return {
      metrics: [
        {
          id: 'ef-120-up-pity',
          title: `${upLimit} 抽当期 UP 大保底`,
          shortLabel: `${upLimit} 大保`,
          consumedWarning: up120Done
            ? `当前抽卡台已抽到过当期 UP，一次性「${upLimit} 抽大保底」已消耗；后续每次 6★ 均为独立 50% UP（无连锁大保底）。`
            : undefined,
          value: up120Done ? '已用' : `${normalPulls}`,
          unit: up120Done ? '' : `/${upLimit}`,
          subtitle: up120Done ? '首次 UP 大保底已消耗' : `至多再抽 ${Math.max(0, upLimit - normalPulls)} 抽必得 UP`,
          detail: scopeHint,
          footnote: `加急招募免费十连不计入也不消耗 ${upLimit} 大保底`,
          progress: up120Done ? 100 : Math.min(100, (normalPulls / upLimit) * 100),
          accent: '#f59e0b',
          badge: up120Done
            ? { label: '单次大保已用', tone: 'warning' }
            : { label: scopeHint, tone: 'gold' },
        },
        {
          id: 'ef-gifts-progress',
          title: '累计寻访赠礼',
          shortLabel: nextFree ? '加急赠礼' : '240 信物',
          value: nextFree ? `${normalPulls}` : `${normalPulls % 240}`,
          unit: nextFree ? `/${nextFree}` : '/240',
          subtitle: nextFree
            ? `距下档加急免费十连还差 ${Math.max(0, nextFree - normalPulls)} 抽`
            : '本轮加急十连已领齐',
          detail: `距下次 240 信物赠礼还差 ${Math.max(0, nextTokenAt - normalPulls)} 抽`,
          footnote:
            mode === 'chartered'
              ? `30 抽加急十连 · 60 抽情报书（${ss.grantedInfoBook ? '已领' : '未领'}）· 每 240 抽循环送 UP 信物`
              : `30 / 60 / 90 抽各送加急十连 · 每 240 抽循环送 UP 信物（${scopeHint}）`,
          progress: Math.min(100, ((normalPulls % 240) / 240) * 100),
          accent: '#4ade80',
          badge: nextFree ? { label: `下档 ${nextFree} 抽加急`, tone: 'success' } : { label: `下档 ${nextTokenAt} 信物`, tone: 'info' },
        },
      ],
      editableFields: [
        {
          id: 'ef-normal-pulls',
          label: `120 井 / 赠礼累计正常抽数（${scopeHint}）`,
          type: 'number',
          min: 0,
          max: 9999,
          value: normalPulls,
          apply: (draft, nextVal) => {
            const safe = Math.max(0, Math.floor(Number(nextVal) || 0));
            const cur = (draft.plugins[bKey] || {}) as Partial<HeadhuntScopeState>;
            draft.plugins[bKey] = {
              ...cur,
              normalPulls: safe,
              nextTokenAt: Math.max(240, (Math.floor(safe / 240) + 1) * 240),
            };
          },
        },
        {
          id: 'ef-up120-done',
          label: '120 首次 UP 大保底已消耗',
          type: 'boolean',
          value: up120Done,
          apply: (draft, nextVal) => {
            draft.plugins[bKey] = { ...(draft.plugins[bKey] || {}), up120Done: Boolean(nextVal) };
          },
        },
      ],
    };
  },
  resetScope({ pool, state, options }) {
    delete state.plugins[headhuntBucketKey(pool.id, options)];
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

function arsenalSeriesKey(poolId: string, options: Record<string, unknown>): string {
  const mode = str(options.mode, 'normal');
  const seriesKey = str(options.seriesKey, `pool:${poolId}`);
  return mode === 'reforge'
    ? `ef-arsenal-series::${seriesKey}`
    : `ef-arsenal-series::pool:${poolId}`;
}

function nextArsenalGiftAt(bundlesDone: number): { at: number; kind: 'box' | 'up' } {
  if (bundlesDone < 10) return { at: 10, kind: 'box' };
  if (bundlesDone < 18) return { at: 18, kind: 'up' };
  const step = Math.floor((bundlesDone - 18) / 8) + 1;
  const at = 18 + step * 8;
  const isUp = step % 2 === 0;
  return { at, kind: isUp ? 'up' : 'box' };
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

    const ssKey = arsenalSeriesKey(ctx.pool.id, ctx.options);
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

    const ssKey = arsenalSeriesKey(ctx.pool.id, ctx.options);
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
  computeTierCurve(ctx): TierCurveResult | undefined {
    const itemsPerUnit = Math.max(1, ctx.pool.itemsPerUnit || 10);
    if (ctx.rarity === 5) {
      return {
        rarity: 5,
        label: ctx.pool.rarityLabels['5'] || '5★',
        unitLabel: ctx.pool.unitLabel || '次申领',
        startCounter: 0,
        points: [
          {
            futurePull: 1,
            totalPityCount: 1,
            targetRate: 1,
            marginalProbability: 1,
            cumulativeProbability: 1,
            survivalAfter: 0,
          },
        ],
        expectedFuturePulls: 1,
        quantiles: { p50: 1, p75: 1, p90: 1, p95: 1, p99: 1 },
        guaranteedWithinCap: true,
        note: `每次申领（${itemsPerUnit} 件武器）必定包含至少 1 件 5★ 或以上武器。`,
      };
    }
    if (ctx.rarity !== 6) return undefined;
    const singleSixRate = ctx.pool.baseRates['6'] ?? 0.04;
    const bundleNaturalSix = 1 - Math.pow(1 - singleSixRate, itemsPerUnit);
    const pd = ctx.pluginData as Partial<ArsenalInstanceState>;
    const startCounter = ctx.fromCurrent ? Math.min(3, Math.max(0, num(pd.miss6Bundles, 0))) : 0;
    return buildTierCurveFromRates({
      rarity: 6,
      label: ctx.pool.rarityLabels['6'] || '6★',
      unitLabel: ctx.pool.unitLabel || '次申领',
      startCounter,
      maxSteps: Math.max(1, 4 - startCounter),
      rateAt: (_k, totalPityCount) => (totalPityCount >= 4 ? 1 : bundleNaturalSix),
      note: `按“1 次申领 = ${itemsPerUnit} 件武器”精确建模：单次申领自然出 6★ 概率 ${(bundleNaturalSix * 100).toFixed(2)}%，连续 3 次未出则第 4 次申领必出 6★。`,
    });
  },
  inspectState(ctx) {
    const mode = str(ctx.options.mode, 'normal');
    const pd = ctx.pluginData as Partial<ArsenalInstanceState>;
    const bundlesDone = num(pd.bundlesDone, 0);
    const miss6 = num(pd.miss6Bundles, 0);
    const ssKey = arsenalSeriesKey(ctx.pool.id, ctx.options);
    const ss = (ctx.state.plugins[ssKey] || {}) as Partial<ArsenalSeriesState>;
    const up8Miss = num(ss.up8Miss, 0);
    const up8Done = Boolean(ss.up8Done);
    const nextGift = nextArsenalGiftAt(bundlesDone);

    const upId =
      str(ctx.options.upItemId, '') ||
      ctx.pool.featuredRules.find((f) => f.rarity === 6)?.upItemIds[0] ||
      '';
    const offSix = ctx.pool.itemIds.filter((id) => ctx.itemCatalog.get(id)?.rarity === 6 && id !== upId);
    const boxKey = `ef-box::${ctx.pool.id}`;
    const currentBox = ctx.state.selections[boxKey] || offSix[0] || '';
    const instKey = pluginStateKey(ctx.pool, ctx.entry);

    return {
      metrics: [
        {
          id: 'ef-arsenal-4-pity',
          title: '6★ 申领小保底',
          shortLabel: '6★ 申领',
          value: `${miss6}`,
          unit: '/4',
          subtitle: miss6 >= 3 ? '下次申领必出 6★（100%）' : '单次申领自然 6★ 约 33.52%',
          detail: `至多再申领 ${Math.max(1, 4 - miss6)} 次必出 6★`,
          footnote: '单件 6★ 4%（UP 占 25%）；4 次 6★ 保底仅当期池有效',
          progress: Math.min(100, (miss6 / 4) * 100),
          accent: '#ff986b',
          badge: miss6 >= 3 ? { label: '下次必 6★', tone: 'gold' } : { label: '每申领必 5★+', tone: 'info' },
        },
        {
          id: 'ef-arsenal-8-up',
          title: '8 次申领 UP 保底',
          shortLabel: '8次 UP 保',
          consumedWarning: up8Done
            ? '当前武库的一次性「8 次申领必得 UP」已消耗；后续每次 6★ 武器均为 25% UP。'
            : undefined,
          value: up8Done ? '已用' : `${up8Miss}`,
          unit: up8Done ? '' : '/8',
          subtitle: up8Done ? '首次 UP 保底已消耗' : `至多再申领 ${Math.max(1, 8 - up8Miss)} 次必得 UP`,
          detail: mode === 'reforge' ? '同名重构申领系列继承' : '普通申领仅本池独立',
          footnote: `累计已申领 ${bundlesDone} 次 · 下档第 ${nextGift.at} 次送${nextGift.kind === 'up' ? '当期 UP 武器' : '补充武库箱'}（还差 ${Math.max(0, nextGift.at - bundlesDone)} 次）`,
          progress: up8Done ? 100 : Math.min(100, (up8Miss / 8) * 100),
          accent: '#f59e0b',
          badge: up8Done
            ? { label: `下档 ${nextGift.at} 次赠礼`, tone: 'success' }
            : { label: mode === 'reforge' ? '同名继承' : '仅本池', tone: 'gold' },
        },
      ],
      controls: offSix.length
        ? [
            {
              id: 'ef-arsenal-box',
              title: '补充武库箱自选目标（非 UP 6★ 武器）',
              description: '第 10 次申领送 1 箱，之后在 26 / 42 次等交替赠礼时发放此自选 6★ 武器；不影响保底计数。',
              layout: 'inline',
              slots: [
                {
                  key: boxKey,
                  label: '武库箱目标',
                  value: currentBox,
                  options: offSix.map((id) => ({
                    value: id,
                    label: ctx.itemCatalog.get(id)?.name || id,
                  })),
                },
              ],
            },
          ]
        : [],
      editableFields: [
        {
          id: 'ef-arsenal-miss6',
          label: '武库申领：已连续未出 6★ 申领次数（0–3）',
          type: 'number',
          min: 0,
          max: 3,
          value: miss6,
          apply: (draft, nextVal) => {
            draft.plugins[instKey] = {
              ...(draft.plugins[instKey] || {}),
              miss6Bundles: Math.min(3, Math.max(0, Math.floor(Number(nextVal) || 0))),
            };
          },
        },
        {
          id: 'ef-arsenal-up8miss',
          label: '武库申领：未出 UP 申领次数（0–7）',
          type: 'number',
          min: 0,
          max: 7,
          value: up8Miss,
          apply: (draft, nextVal) => {
            draft.plugins[ssKey] = {
              ...(draft.plugins[ssKey] || {}),
              up8Miss: Math.min(7, Math.max(0, Math.floor(Number(nextVal) || 0))),
            };
          },
        },
        {
          id: 'ef-arsenal-up8done',
          label: '8 次申领首次 UP 保底已消耗',
          type: 'boolean',
          value: up8Done,
          apply: (draft, nextVal) => {
            draft.plugins[ssKey] = { ...(draft.plugins[ssKey] || {}), up8Done: Boolean(nextVal) };
          },
        },
      ],
    };
  },
  resetScope({ pool, state, options }) {
    delete state.plugins[arsenalSeriesKey(pool.id, options)];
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
  inspectState(ctx) {
    const at = num(ctx.options.atPulls, 40);
    const claimed = Boolean(ctx.pluginData[`ef-journey-claimed::${ctx.pool.id}`]);
    const pulls = ctx.state.poolPulls[ctx.pool.id] || 0;
    const ids = strArr(ctx.options.weaponItemIds);
    const selKey = `ef-journey::${ctx.pool.id}`;
    const cur = ctx.state.selections[selKey] || ids[0] || '';
    return {
      metrics: [
        {
          id: 'ef-journey-progress',
          title: '启程武器补给',
          shortLabel: '武器补给',
          value: claimed ? '已领' : `${Math.min(pulls, at)}`,
          unit: claimed ? '' : `/${at}`,
          subtitle: claimed ? '自选 6★ 武器已入库' : `还差 ${Math.max(0, at - pulls)} 抽自动发放自选 6★ 武器`,
          progress: claimed ? 100 : Math.min(100, (pulls / at) * 100),
          accent: '#facc15',
          badge: claimed ? { label: '已完成', tone: 'success' } : { label: '40 抽毕业礼', tone: 'gold' },
        },
      ],
      controls: ids.length
        ? [
            {
              id: 'ef-journey-weapon-select',
              title: `启程武器补给自选（满 ${at} 抽赠送一把 6★ 武器）`,
              description: `累计正常寻访满 ${at} 次时自动发放所选武器到图鉴（免费赠送不计额外抽数）。`,
              layout: 'inline',
              slots: [
                {
                  key: selKey,
                  label: '补给武器',
                  value: cur,
                  options: ids.map((id) => ({
                    value: id,
                    label: ctx.itemCatalog.get(id)?.name || id,
                  })),
                },
              ],
            },
          ]
        : [],
    };
  },
});
