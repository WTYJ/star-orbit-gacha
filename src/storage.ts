import { createInitialState } from './engine';
import type { BannerPack, EngineState } from './engine/types';
import { validateBannerPack } from './engine/validation';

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

export function loadCustomPacks(): BannerPack[] {
  const raw = readJson(CUSTOM_KEY);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => validateBannerPack(entry))
    .filter((result): result is { success: true; data: BannerPack; issues: [] } => result.success && Boolean(result.data))
    .map((result) => result.data);
}

export function saveCustomPacks(packs: BannerPack[]): boolean {
  return writeJson(CUSTOM_KEY, packs);
}

export function normalizeEngineState(raw: unknown, pack: BannerPack): EngineState {
  const base = createInitialState(pack);
  if (!raw || typeof raw !== 'object') return base;
  const candidate = raw as Partial<EngineState>;
  if (candidate.version !== 1) return base;
  const merged: EngineState = { ...base, ...candidate };
  // 当用户在工作台增删货币或修改卡池时，补齐新货币并丢弃非数值污染。
  merged.wallet = { ...base.wallet };
  for (const [key, value] of Object.entries(candidate.wallet || {})) {
    if (typeof value === 'number' && Number.isFinite(value)) merged.wallet[key] = Math.max(0, value);
  }
  merged.history = Array.isArray(candidate.history) ? candidate.history.slice(-3000) : [];
  merged.floorMet = { ...(candidate.floorMet || {}) };
  merged.bonusPullsTotal = candidate.bonusPullsTotal || 0;
  return merged;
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
  simplifiedRadianceFit: boolean;
  lastPackId: string;
}

export const DEFAULT_PREFS: UserPrefs = {
  freeMode: true,
  autoConvert: true,
  autoOpenResults: true,
  simplifiedRadianceFit: true,
  lastPackId: 'game-genshin',
};

export function loadPrefs(): UserPrefs {
  const raw = readJson(PREF_KEY);
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFS };
  return { ...DEFAULT_PREFS, ...(raw as Partial<UserPrefs>) };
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
