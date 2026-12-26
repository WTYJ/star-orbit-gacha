import { registerMechanicPlugin } from '../../engine/plugins';
import type { EngineState } from '../../engine/types';
import { num, str, strArr } from './shared';

/* -------------------------------------------------------------------------- */
/* 崩坏：星穹铁道 —— 「星缘相邀」7 槽自定义角色                                */
/* -------------------------------------------------------------------------- */

export function starLinkSlotSelectionKey(groupKey: string, slotIndex: number): string {
  return `hsr-starlink::${groupKey}::${slotIndex}`;
}

function getStarLinkSlots(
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
