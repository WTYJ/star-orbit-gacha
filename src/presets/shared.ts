import type { ItemDef, RewardRule } from '../engine/types';

export const UPDATED_AT = '2026-12-24';

export function item(
  id: string,
  name: string,
  rarity: number,
  category = 'character',
  categoryLabel = '角色',
  extra: Partial<ItemDef> = {},
): ItemDef {
  return { id, name, rarity, category, categoryLabel, weight: 1, ...extra };
}

export function makeSimpleItems(prefix: string, rarities: Record<number, number>, label = '角色'): ItemDef[] {
  const list: ItemDef[] = [];
  for (const [rarityText, count] of Object.entries(rarities)) {
    const rarity = Number(rarityText);
    for (let i = 1; i <= count; i += 1) {
      list.push(item(`${prefix}-${rarity}-${i}`, `${label} ${rarity}★-${String(i).padStart(2, '0')}`, rarity));
    }
  }
  return list;
}

export function starRewardRules(): RewardRule[] {
  return [
    { id: 'r3-dust', label: '低星副产物', rarity: 3, give: { stardust: 15 } },
    { id: 'r4-dup', label: '重复 4 星副产物', rarity: 4, ownedBeforeMin: 1, give: { stardust: 2 } },
    { id: 'r5-dup', label: '重复 5 星副产物', rarity: 5, ownedBeforeMin: 1, give: { stardust: 10 } },
  ];
}

export function deepClone<T>(value: T): T {
  return structuredClone(value);
}
