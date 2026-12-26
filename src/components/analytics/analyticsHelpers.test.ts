import { describe, expect, it } from 'vitest';
import { createInitialState } from '../../engine/engine';
import { gamePacks } from '../../presets/games';

const packById = (id: string) => gamePacks.find((p) => p.id === id)!;
const arknightsPack = packById('game-arknights');
const genshinPack = packById('game-genshin');
const hsrPack = packById('game-hsr');
const wuwaPack = packById('game-wuwa');
const zzzPack = packById('game-zzz');
const endfieldPack = packById('game-endfield');
const ntePack = packById('game-nte');
const silverPalacePack = packById('game-silverpalace');
import {
  buildTargetOptions,
  defaultBudgetForPool,
  detectComboPools,
  getPityCurveRarities,
  getPluginHardCap,
  getPluginSoftStart,
  getQuickBudgetChips,
  isGuaranteedUpCurve,
  safeMaxPullsForPool,
  summarizePoolState,
} from './analyticsHelpers';

describe('analyticsHelpers across all 8 official game packs', () => {
  it('detects character + weapon combo pools only on compatible limited/weapon pools', () => {
    // Compatible games: Genshin, HSR, WuWa, ZZZ, Silver Palace, NTE
    for (const pack of [genshinPack, hsrPack, wuwaPack, zzzPack, silverPalacePack, ntePack]) {
      const defPool = pack.pools.find((p) => p.id === pack.defaultPoolId)!;
      const combo = detectComboPools(pack, defPool);
      expect(combo, `${pack.id} default pool should detect combo`).not.toBeNull();
      expect(combo!.charPool.id).not.toBe(combo!.weaponPool.id);
    }

    // Standard & newbie pools must never hijack to limited combo pools
    const genshinStd = genshinPack.pools.find((p) => p.poolCategory === 'standard')!;
    expect(detectComboPools(genshinPack, genshinStd)).toBeNull();

    const zzzBangboo = zzzPack.pools.find((p) => p.id.includes('bangboo'))!;
    expect(detectComboPools(zzzPack, zzzBangboo)).toBeNull();

    // Endfield weapon pools use bundle unit (itemsPerUnit=10) and different currency -> no direct combo
    const efChar = endfieldPack.pools.find((p) => p.id === endfieldPack.defaultPoolId)!;
    expect(detectComboPools(endfieldPack, efChar)).toBeNull();
  });

  it('extracts plugin hard caps, soft starts, and guaranteed-UP flags accurately', () => {
    const spChar = silverPalacePack.pools.find((p) => p.id === silverPalacePack.defaultPoolId)!;
    const spWeapon = silverPalacePack.pools.find((p) => p.poolCategory === 'weapon')!;
    expect(getPluginHardCap(spChar)).toBe(100);
    expect(getPluginSoftStart(spChar)).toBe(66);
    expect(isGuaranteedUpCurve(spChar)).toBe(true);
    expect(defaultBudgetForPool(spChar)).toBe(100);

    expect(getPluginHardCap(spWeapon)).toBe(80);
    expect(getPluginSoftStart(spWeapon)).toBe(66);
    expect(isGuaranteedUpCurve(spWeapon)).toBe(true);
    expect(defaultBudgetForPool(spWeapon)).toBe(80);

    const nteChar = ntePack.pools.find((p) => p.id === ntePack.defaultPoolId)!;
    const nteStd = ntePack.pools.find((p) => p.poolCategory === 'standard')!;
    const nteArc = ntePack.pools.find((p) => p.poolCategory === 'weapon')!;
    expect(getPluginHardCap(nteChar)).toBe(90);
    expect(getPluginSoftStart(nteChar)).toBe(71);
    expect(isGuaranteedUpCurve(nteChar)).toBe(true);
    expect(defaultBudgetForPool(nteChar)).toBe(90);

    expect(getPluginHardCap(nteStd)).toBe(90);
    expect(isGuaranteedUpCurve(nteStd)).toBe(false);

    expect(getPluginHardCap(nteArc)).toBe(80);
    expect(getPluginSoftStart(nteArc)).toBeUndefined();
    expect(isGuaranteedUpCurve(nteArc)).toBe(false);
    expect(defaultBudgetForPool(nteArc)).toBe(80);
  });

  it('includes top rarity in pity curve rarities for plugin-managed pools', () => {
    const spChar = silverPalacePack.pools.find((p) => p.id === silverPalacePack.defaultPoolId)!;
    const nteChar = ntePack.pools.find((p) => p.id === ntePack.defaultPoolId)!;
    const efArsenal = endfieldPack.pools.find((p) => (p.itemsPerUnit || 1) > 1)!;

    expect(getPityCurveRarities(spChar)[0]).toBe(5);
    expect(getPityCurveRarities(nteChar)[0]).toBe(5);
    expect(getPityCurveRarities(efArsenal)[0]).toBe(6);
    expect(defaultBudgetForPool(efArsenal)).toBe(8);
  });

  it('gives generous maxPulls when one-time caps are consumed or absent', () => {
    const efChar = endfieldPack.pools.find((p) => p.id === endfieldPack.defaultPoolId)!;
    const freshMax = safeMaxPullsForPool(efChar, 1, false);
    const consumedMax = safeMaxPullsForPool(efChar, 1, true);
    expect(consumedMax).toBeGreaterThanOrEqual(560);
    expect(consumedMax).toBeGreaterThan(freshMax);

    const akDual = arknightsPack.pools.find((p) => p.featuredRules[0]?.upItemIds.length === 2)!;
    expect(safeMaxPullsForPool(akDual, 1, false)).toBeGreaterThanOrEqual(600);
  });

  it('produces aligned quick budget chips, target options, and state summaries', () => {
    expect(getQuickBudgetChips(false, false, 80)).toEqual([30, 50, 70, 80]);
    expect(getQuickBudgetChips(false, false, 100)).toEqual([40, 66, 80, 100]);
    expect(getQuickBudgetChips(true, false, 8)).toEqual([4, 6, 8, 10]);
    expect(getQuickBudgetChips(false, true, 300)).toEqual([160, 240, 320, 420]);

    const nteChar = ntePack.pools.find((p) => p.id === 'nte-limited-nanally')!;
    const opts = buildTargetOptions(ntePack, nteChar);
    expect(opts.some((o) => o.value.startsWith('item:'))).toBe(true);
    expect(opts.some((o) => o.value === 'rarity:5')).toBe(true);

    const state = createInitialState(ntePack);
    const itemMap = new Map(ntePack.items.map((i) => [i.id, i]));
    const summary = summarizePoolState(ntePack, nteChar, state, itemMap);
    expect(summary).toContain('棋盘保底 0/90');
  });
});
