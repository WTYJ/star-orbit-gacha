import { pluginStateKey, registerMechanicPlugin } from '../engine/plugins';
import type { EngineState, TierCurvePoint, TierCurveResult } from '../engine/types';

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
  inspectState(ctx) {
    const rarity = num(ctx.options.rarity, 5);
    const groupKey = str(ctx.options.groupKey, 'hsr-starlink-main');
    const defaults = strArr(ctx.options.selectedIds);
    const slots = getStarLinkSlots(ctx.state, groupKey, defaults);
    const featured = ctx.pool.featuredRules.find((f) => f.rarity === rarity);
    const upId = str(ctx.options.upItemId) || featured?.upItemIds[0] || '';
    const candIds = ctx.pool.itemIds.filter((id) => ctx.itemCatalog.get(id)?.rarity === rarity);
    const upInSlots = slots.filter((id) => id === upId).length;
    const upSlotCount = Math.min(8, 1 + upInSlots);
    const q = 0.5 + 0.5 * (upSlotCount / 8);
    const consUp = 0.016 / (2 - q);
    const options = candIds.map((cid) => ({
      value: cid,
      label: ctx.itemCatalog.get(cid)?.name || cid,
    }));
    return {
      pityChipOverrides: {
        [rarity]: `50% 触发 · 非必得综合 ${(q * 100).toFixed(2)}%`,
      },
      controls: [
        {
          id: 'hsr-star-link-slots',
          title: '「星缘相邀」7 个自定义角色槽',
          description:
            '抽中 5★ 且未处于大保底时：50% 直接获得当期 UP，50% 从“下方 7 槽 + 当期 UP 槽”共 8 个等权槽位抽取。若把当期 UP 选入 7 槽，其在 8 槽内占比提升；无论哪个分支出 UP 均重置保底。',
          stats: [
            `非必得综合 UP：${(q * 100).toFixed(2)}%`,
            `单 UP 综合率约：${(consUp * 100).toFixed(3)}%（默认公示 1.113%）`,
          ],
          layout: 'grid',
          slots: slots.map((sid, idx) => ({
            key: starLinkSlotSelectionKey(groupKey, idx),
            label: `自定义槽 #${idx + 1}${sid === upId ? '（当期 UP）' : ''}`,
            value: sid,
            options,
          })),
        },
      ],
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
    const maxFutureBundles = Math.max(1, 4 - startCounter);
    const points: TierCurvePoint[] = [];
    let survival = 1;
    let cumulative = 0;
    let expected = 0;
    const quantiles: TierCurveResult['quantiles'] = {};

    for (let k = 1; k <= maxFutureBundles; k += 1) {
      const totalPityCount = startCounter + k;
      const targetRate = totalPityCount >= 4 ? 1 : bundleNaturalSix;
      expected += survival;
      const marginalProbability = survival * targetRate;
      cumulative += marginalProbability;
      survival *= 1 - targetRate;
      points.push({
        futurePull: k,
        totalPityCount,
        targetRate,
        marginalProbability,
        cumulativeProbability: Math.min(1, cumulative),
        survivalAfter: survival,
      });
      if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
      if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
      if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
      if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
      if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    }

    return {
      rarity: 6,
      label: ctx.pool.rarityLabels['6'] || '6★',
      unitLabel: ctx.pool.unitLabel || '次申领',
      startCounter,
      points,
      expectedFuturePulls: expected,
      quantiles,
      guaranteedWithinCap: true,
      note: `按“1 次申领 = ${itemsPerUnit} 件武器”精确建模：单次申领自然出 6★ 概率 ${(bundleNaturalSix * 100).toFixed(2)}%，连续 3 次未出则第 4 次申领必出 6★。`,
    };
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
    const startCounter = ctx.fromCurrent ? Math.min(hardAt - 1, Math.max(0, ctx.state.pity[`${group}::rarity:${rarity}`] || 0)) : 0;
    const baseRate = ctx.pool.baseRates[String(rarity)] ?? 0.006;
    const maxFuture = Math.max(1, hardAt - startCounter);
    const points: TierCurvePoint[] = [];
    let survival = 1;
    let cumulative = 0;
    let expected = 0;
    const quantiles: TierCurveResult['quantiles'] = {};
    for (let k = 1; k <= maxFuture; k += 1) {
      const totalPityCount = startCounter + k;
      const targetRate = totalPityCount >= hardAt ? 1 : baseRate;
      expected += survival;
      const marginalProbability = survival * targetRate;
      cumulative += marginalProbability;
      survival *= 1 - targetRate;
      points.push({
        futurePull: k,
        totalPityCount,
        targetRate,
        marginalProbability,
        cumulativeProbability: Math.min(1, cumulative),
        survivalAfter: survival,
      });
      if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
      if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
      if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
      if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
      if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    }
    return {
      rarity,
      label: ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      points,
      expectedFuturePulls: expected,
      quantiles,
      guaranteedWithinCap: true,
      note: `常驻频段新人保护生效中：至多 ${hardAt} 抽必出首个 S 级代理人（出首个 S 后自动恢复常规 90 抽规则）。`,
    };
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

    const remaining = Math.max(0, 1 - total5);
    const rule4 = ctx.pool.pityRules.find((r) => r.rarity === 4);
    const is4Hard = Boolean(rule4?.hardLimit && (ctx.pityCounters[4] ?? 0) + 1 >= rule4.hardLimit);
    const base4 = ctx.marginalProbabilities[4] ?? ctx.pool.baseRates['4'] ?? 0.06;
    const p4 = is4Hard ? remaining : Math.min(remaining, base4);
    const p3 = Math.max(0, remaining - p4);
    return {
      probabilities: { [rarity]: total5, 4: p4, 3: p3 },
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
    const maxFuture = Math.max(1, hardLimit - startCounter);
    const points: TierCurvePoint[] = [];
    let survival = 1;
    let cumulative = 0;
    let expected = 0;
    const quantiles: TierCurveResult['quantiles'] = {};

    for (let k = 1; k <= maxFuture; k += 1) {
      const totalPityCount = startCounter + k;
      const { limProb } = evalSilverPalaceRates(totalPityCount, ctx.options);
      expected += survival;
      const marginalProbability = survival * limProb;
      cumulative += marginalProbability;
      survival *= 1 - limProb;
      points.push({
        futurePull: k,
        totalPityCount,
        targetRate: limProb,
        marginalProbability,
        cumulativeProbability: Math.min(1, cumulative),
        survivalAfter: survival,
      });
      if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
      if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
      if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
      if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
      if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    }

    const softStartAt = num(ctx.options.softStartAt, 66);
    const penult = num(ctx.options.penultimateRate, hardLimit >= 100 ? 0.3 : 0.144);
    return {
      rarity,
      label: `当期限定 ${ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`}`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      points,
      expectedFuturePulls: expected,
      quantiles,
      guaranteedWithinCap: true,
      note: `《白银之城》限定保底曲线：中途抽到常驻 5★ 不清空保底计数；第 ${softStartAt} 抽起限定概率递增至第 ${hardLimit - 1} 抽 ${(penult * 100).toFixed(1)}%，第 ${hardLimit} 抽 100% 必得当期限定。`,
    };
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
          title: `限定 5★ 保底（常驻不重置）`,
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

    const remaining = Math.max(0, 1 - sProb);
    const rule4 = ctx.pool.pityRules.find((r) => r.rarity === 4);
    const is4Hard = Boolean(rule4?.hardLimit && (ctx.pityCounters[4] ?? 0) + 1 >= rule4.hardLimit);
    const base4 = ctx.marginalProbabilities[4] ?? ctx.pool.baseRates['4'] ?? 0.06;
    const p4 = is4Hard ? remaining : Math.min(remaining, base4);
    const p3 = Math.max(0, remaining - p4);
    return {
      probabilities: { [rarity]: sProb, 4: p4, 3: p3 },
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
    const maxFuture = Math.max(1, hardLimit - startCounter);
    const points: TierCurvePoint[] = [];
    let survival = 1;
    let cumulative = 0;
    let expected = 0;
    const quantiles: TierCurveResult['quantiles'] = {};

    for (let k = 1; k <= maxFuture; k += 1) {
      const totalPityCount = startCounter + k;
      const { sProb } = evalNteBoardRate(totalPityCount, ctx.options);
      expected += survival;
      const marginalProbability = survival * sProb;
      cumulative += marginalProbability;
      survival *= 1 - sProb;
      points.push({
        futurePull: k,
        totalPityCount,
        targetRate: sProb,
        marginalProbability,
        cumulativeProbability: Math.min(1, cumulative),
        survivalAfter: survival,
      });
      if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
      if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
      if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
      if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
      if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    }

    const guaranteedUp = Boolean(ctx.options.guaranteedUp);
    return {
      rarity,
      label: guaranteedUp ? '当期限定 S 级（不歪）' : ctx.pool.rarityLabels[String(rarity)] || `${rarity}★`,
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter,
      points,
      expectedFuturePulls: expected,
      quantiles,
      guaranteedWithinCap: true,
      note: `《异环》斯卡布罗集市两段式变格曲线：第 1–${transformAt - 1} 抽基准棋盘 ${(num(ctx.options.baseRate, 0.0099) * 100).toFixed(2)}%，第 ${transformAt} 抽起触发变格棋盘跃升至 ${(transformRate * 100).toFixed(2)}%，第 ${hardLimit} 抽 100% 硬保底${guaranteedUp ? '（限定池绝对不歪）' : ''}。`,
    };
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
        5: guaranteedUp ? `70 抽变格 · 90 抽必出 UP（不歪）` : `70 抽变格 · 90 抽必出 S`,
      },
      metrics: [
        {
          id: 'nte-board-pity',
          title: guaranteedUp ? '棋盘保底（100% 不歪）' : '常驻棋盘保底',
          shortLabel: '棋盘保底',
          value: `${current}`,
          unit: `/${hardLimit}`,
          subtitle: next.isHard
            ? `下抽硬保底 100%`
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
    const points: TierCurvePoint[] = [];
    let survival = 1;
    let cumulative = 0;
    let expected = 0;
    const quantiles: TierCurveResult['quantiles'] = {};

    for (let k = 1; k <= maxFuture; k += 1) {
      const targetRate = k >= maxFuture ? 1 : baseRate;
      expected += survival;
      const marginalProbability = survival * targetRate;
      cumulative += marginalProbability;
      survival *= 1 - targetRate;
      points.push({
        futurePull: k,
        totalPityCount: startS + k,
        targetRate,
        marginalProbability,
        cumulativeProbability: Math.min(1, cumulative),
        survivalAfter: survival,
      });
      if (quantiles.p50 === undefined && cumulative >= 0.5) quantiles.p50 = k;
      if (quantiles.p75 === undefined && cumulative >= 0.75) quantiles.p75 = k;
      if (quantiles.p90 === undefined && cumulative >= 0.9) quantiles.p90 = k;
      if (quantiles.p95 === undefined && cumulative >= 0.95) quantiles.p95 = k;
      if (quantiles.p99 === undefined && cumulative >= 0.99) quantiles.p99 = k;
    }

    return {
      rarity,
      label: '任意 S 级弧盘',
      unitLabel: ctx.pool.unitLabel || '抽',
      startCounter: startS,
      points,
      expectedFuturePulls: expected,
      quantiles,
      guaranteedWithinCap: true,
      note: `弧盘研募计划：基础 S 级 ${(baseRate * 100).toFixed(1)}%，至多 ${sHard} 抽（6 次十连）必出任意 S 级弧盘；至多 ${upHard} 抽（8 次十连）必得当期限定 S 级弧盘，跨期永久继承。`,
    };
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
        5: `60 抽保 S · 80 抽必出 UP`,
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
          footnote: `单件基础 S 级 3%（25% 当期 UP）；中途歪常驻 S 不清空 80 抽大保底`,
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
