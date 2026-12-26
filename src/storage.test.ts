import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createInitialState } from './engine/engine';
import { gamePacks } from './presets/games';

const genshinPack = gamePacks.find((p) => p.id === 'game-genshin')!;
const silverPalacePack = gamePacks.find((p) => p.id === 'game-silverpalace')!;
import {
  clearAllSessions,
  isStoredBannerPackShape,
  loadCustomPacks,
  loadPrefs,
  loadSession,
  normalizeEngineState,
  saveCustomPacks,
  savePrefs,
  saveSession,
} from './storage';

function createMemoryStorage(throwOnSet = false): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      if (throwOnSet) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
  };
}

describe('storage & defensive state normalization', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: originalLocalStorage,
      configurable: true,
      writable: true,
    });
  });

  it('recovers cleanly from malformed or wrong-version session snapshots', () => {
    const fallback = createInitialState(genshinPack);
    expect(normalizeEngineState(null, genshinPack)).toEqual(fallback);
    expect(normalizeEngineState([], genshinPack)).toEqual(fallback);
    expect(normalizeEngineState({ version: 2, totalPulls: 99 }, genshinPack)).toEqual(fallback);
  });

  it('sanitizes dirty fields, preserves valid plugin buckets, and caps history at 3000 rows', () => {
    const oversizedHistory = Array.from({ length: 3200 }, (_, i) => ({ seq: i + 1 }));
    const raw = {
      version: 1,
      pity: { ok: 42, negative: -5, nan: Number.NaN, bad: '70' },
      guarantee: { char: true, bad: 'yes' },
      wallet: { primo: 3200 },
      plugins: {
        'sp-non-reset::sp-limited-char': { limitedPity: 66 },
        invalidArray: [1, 2, 3],
      },
      distanceStats: {
        valid: { count: 2.9, total: 140, min: 65, max: 75 },
        broken: { count: Number.NaN, total: 10 },
      },
      history: oversizedHistory,
      totalPulls: 123.8,
      bonusPullsTotal: -10,
    };

    const normalized = normalizeEngineState(raw, silverPalacePack);
    expect(normalized.pity).toEqual({ ok: 42, negative: 0 });
    expect(normalized.guarantee).toEqual({ char: true });
    expect(normalized.wallet.primo).toBe(3200);
    // Retains pack default wallet keys alongside saved overrides
    for (const key of Object.keys(silverPalacePack.initialWallet)) {
      expect(typeof normalized.wallet[key]).toBe('number');
    }
    expect(normalized.plugins).toEqual({ 'sp-non-reset::sp-limited-char': { limitedPity: 66 } });
    expect(normalized.distanceStats).toEqual({ valid: { count: 2, total: 140, min: 65, max: 75 } });
    expect(normalized.history).toHaveLength(3000);
    expect((normalized.history[0] as unknown as { seq: number }).seq).toBe(201);
    expect(normalized.totalPulls).toBe(123);
    expect(normalized.bonusPullsTotal).toBe(0);
  });

  it('validates custom pack structural shape and handles storage quota errors gracefully', () => {
    expect(isStoredBannerPackShape(genshinPack)).toBe(true);
    expect(isStoredBannerPackShape({ ...genshinPack, defaultPoolId: 'missing-pool' })).toBe(false);
    expect(isStoredBannerPackShape({ ...genshinPack, items: [] })).toBe(false);
    expect(isStoredBannerPackShape(null)).toBe(false);

    localStorage.setItem(
      'gacha-lab:v1:custom-packs',
      JSON.stringify([genshinPack, { id: 'broken' }, null]),
    );
    const loaded = loadCustomPacks();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe(genshinPack.id);

    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(true),
      configurable: true,
      writable: true,
    });
    expect(saveCustomPacks([genshinPack])).toBe(false);
  });

  it('round-trips sessions and prefs and clears targeted packs cleanly', () => {
    const state = createInitialState(genshinPack);
    state.totalPulls = 55;
    expect(saveSession(genshinPack.id, state)).toBe(true);
    expect(loadSession(genshinPack).totalPulls).toBe(55);

    clearAllSessions([genshinPack.id]);
    expect(loadSession(genshinPack).totalPulls).toBe(0);

    savePrefs({
      freeMode: false,
      autoConvert: true,
      autoOpenResults: false,
      skipAnimations: true,
      blindMode: true,
      showCardRates: true,
      simplifiedRadianceFit: false,
      lastPackId: 'game-nte',
      lastPoolByPack: { 'game-nte': 'nte-limited-nanally' },
    });
    const prefs = loadPrefs();
    expect(prefs.freeMode).toBe(false);
    expect(prefs.lastPackId).toBe('game-nte');
    expect(prefs.lastPoolByPack['game-nte']).toBe('nte-limited-nanally');
  });
});
