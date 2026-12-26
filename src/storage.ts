import { createInitialState } from './engine/engine';
import type { BannerPack, DistanceStat, EngineState } from './engine/types';

const PREFIX = 'gacha-lab:v1:';
const CUSTOM_KEY = `${PREFIX}custom-packs`;
const SESSION_PREFIX = `${PREFIX}session:`;
const PREF_KEY = `${PREFIX}prefs`;

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function sanitizeNumberMap(raw: unknown, allowZero = true): Record<string, number> {
  const out: Record<string, number> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      const safe = Math.max(0, v);
      if (allowZero || safe > 0) out[k] = safe;
    }
  }
  return out;
}

function sanitizeBoolMap(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'boolean') out[k] = v;
  }
  return out;
}

function sanitizeStringMap(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (typeof v === 'string') out[k] = v;
  }
  return out;
}

function sanitizeDistanceStats(raw: unknown): Record<string, DistanceStat> {
  const out: Record<string, DistanceStat> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!v || typeof v !== 'object') continue;
    const d = v as Partial<DistanceStat>;
    if (
      typeof d.count === 'number' &&
      Number.isFinite(d.count) &&
      typeof d.total === 'number' &&
      Number.isFinite(d.total) &&
      typeof d.min === 'number' &&
      Number.isFinite(d.min) &&
      typeof d.max === 'number' &&
      Number.isFinite(d.max)
    ) {
      out[k] = {
        count: Math.max(0, Math.floor(d.count)),
        total: Math.max(0, d.total),
        min: Math.max(0, d.min),
        max: Math.max(0, d.max),
      };
    }
  }
  return out;
}

function sanitizePluginsMap(raw: unknown): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = structuredClone(v as Record<string, unknown>);
    }
  }
  return out;
}

/**
 * 轻量结构守卫：用于本地缓存自定义卡包读取与快速校验，避免将 Zod 校验库打进首屏主包。
 * 规则工坊编辑保存前仍会执行完整 Zod + 跨表业务校验（validateBannerPack）。
 */
export function isStoredBannerPackShape(raw: unknown): raw is BannerPack {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const p = raw as Partial<BannerPack>;
  return (
    typeof p.id === 'string' &&
    p.id.length > 0 &&
    typeof p.title === 'string' &&
    typeof p.shortTitle === 'string' &&
    typeof p.defaultPoolId === 'string' &&
    Array.isArray(p.currencies) &&
    p.currencies.length > 0 &&
    Array.isArray(p.items) &&
    p.items.length > 0 &&
    Array.isArray(p.pools) &&
    p.pools.length > 0 &&
    p.pools.some((pool) => pool && typeof pool.id === 'string' && pool.id === p.defaultPoolId)
  );
}

export function loadCustomPacks(): BannerPack[] {
  const raw = readJson(CUSTOM_KEY);
  if (!Array.isArray(raw)) return [];
  return raw.filter(isStoredBannerPackShape);
}

export function saveCustomPacks(packs: BannerPack[]): boolean {
  return writeJson(CUSTOM_KEY, packs);
}

export function normalizeEngineState(raw: unknown, pack: BannerPack): EngineState {
  const base = createInitialState(pack);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  const candidate = raw as Partial<EngineState>;
  if (candidate.version !== 1) return base;

  const wallet = { ...base.wallet };
  for (const [key, value] of Object.entries(sanitizeNumberMap(candidate.wallet))) {
    wallet[key] = value;
  }

  const selections = { ...base.selections, ...sanitizeStringMap(candidate.selections) };
  const safeInt = (val: unknown, fallback = 0) =>
    typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : fallback;

  return {
    version: 1,
    pity: sanitizeNumberMap(candidate.pity),
    guarantee: sanitizeBoolMap(candidate.guarantee),
    sparkPoints: sanitizeNumberMap(candidate.sparkPoints),
    scopePulls: sanitizeNumberMap(candidate.scopePulls),
    poolPulls: sanitizeNumberMap(candidate.poolPulls),
    scopeDrawSeq: sanitizeNumberMap(candidate.scopeDrawSeq),
    lastTierHitSeq: sanitizeNumberMap(candidate.lastTierHitSeq),
    distanceStats: sanitizeDistanceStats(candidate.distanceStats),
    fatePoints: sanitizeNumberMap(candidate.fatePoints),
    selections,
    tenPullsCompleted: sanitizeNumberMap(candidate.tenPullsCompleted),
    claimedMilestones: sanitizeBoolMap(candidate.claimedMilestones),
    closedPools: sanitizeBoolMap(candidate.closedPools),
    owned: sanitizeNumberMap(candidate.owned),
    wallet,
    plugins: sanitizePluginsMap(candidate.plugins),
    history: Array.isArray(candidate.history) ? candidate.history.slice(-3000) : [],
    totalPulls: safeInt(candidate.totalPulls),
    rarityCounts: sanitizeNumberMap(candidate.rarityCounts),
    upCounts: sanitizeNumberMap(candidate.upCounts),
    offBannerCounts: sanitizeNumberMap(candidate.offBannerCounts),
    bonusPullsTotal: safeInt(candidate.bonusPullsTotal),
    floorMet: sanitizeBoolMap(candidate.floorMet),
    sparkExchanges: safeInt(candidate.sparkExchanges),
    totalSpent: sanitizeNumberMap(candidate.totalSpent),
  };
}

export function loadSession(pack: BannerPack): EngineState {
  return normalizeEngineState(readJson(`${SESSION_PREFIX}${pack.id}`), pack);
}

export function saveSession(packId: string, state: EngineState): boolean {
  return writeJson(`${SESSION_PREFIX}${packId}`, state);
}

export function clearAllSessions(packIds: string[]): void {
  try {
    for (const id of packIds) localStorage.removeItem(`${SESSION_PREFIX}${id}`);
  } catch {
    // 忽略存储权限异常
  }
}

export interface UserPrefs {
  freeMode: boolean;
  autoConvert: boolean;
  autoOpenResults: boolean;
  skipAnimations: boolean;
  blindMode: boolean;
  showCardRates: boolean;
  simplifiedRadianceFit: boolean;
  lastPackId: string;
  lastPoolByPack: Record<string, string>;
}

const DEFAULT_PREFS: UserPrefs = {
  freeMode: true,
  autoConvert: true,
  autoOpenResults: true,
  skipAnimations: false,
  blindMode: false,
  showCardRates: false,
  simplifiedRadianceFit: true,
  lastPackId: 'game-genshin',
  lastPoolByPack: {},
};

export function loadPrefs(): UserPrefs {
  const raw = readJson(PREF_KEY);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...DEFAULT_PREFS };
  const parsed = raw as Partial<UserPrefs>;
  return {
    ...DEFAULT_PREFS,
    ...parsed,
    lastPoolByPack: sanitizeStringMap(parsed.lastPoolByPack),
  };
}

export function savePrefs(prefs: UserPrefs): void {
  writeJson(PREF_KEY, prefs);
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
