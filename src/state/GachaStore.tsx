import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  claimMilestone,
  clearPoolHistory,
  cloneState,
  createInitialState,
  exchangeCurrency,
  exchangeSpark,
  fateKey,
  freeBonusCurrencyId,
  freeBonusMinRarity,
  guaranteeKey,
  pityKey,
  pullFreeBonus,
  pullMany,
  pullUntil,
  resetPoolCounters,
  setPoolSelection,
  settleSparkExpiry,
} from '../engine/engine';
import { SeededRng } from '../engine/rng';
import type { BannerConfig, BannerPack, EngineState, PullBatchOutcome } from '../engine/types';
import { validateBannerPack } from '../engine/validation';
import {
  BUILTIN_IDS,
  BUILTIN_MANIFEST,
  loadPackById,
  summarizePack,
  type PackSummary,
} from '../presets/registry';
import {
  clearAllSessions,
  loadCustomPacks,
  loadPrefs,
  loadSession,
  normalizeEngineState,
  saveCustomPacks,
  savePrefs,
  saveSession,
  type UserPrefs,
} from '../storage';

export type AppTab = 'simulator' | 'analytics' | 'workshop' | 'research' | 'about';

const VALID_TABS: ReadonlySet<string> = new Set(['simulator', 'analytics', 'workshop', 'research', 'about']);
const CR_SIMPLIFIED_RANDOM_CHANCE = 0.04212200316174691;

interface UndoEntry {
  state: EngineState;
  rngState: number;
}

interface ParsedHash {
  tab?: AppTab;
  packId?: string;
  poolId?: string;
}

function parseLocationHash(): ParsedHash {
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return {};
  const [tabSeg, packSeg, poolSeg] = raw.split('/').map((s) => decodeURIComponent(s || ''));
  return {
    tab: VALID_TABS.has(tabSeg) ? (tabSeg as AppTab) : undefined,
    packId: packSeg || undefined,
    poolId: poolSeg || undefined,
  };
}

function formatLocationHash(tab: AppTab, packId: string, poolId?: string): string {
  if (tab === 'research' || tab === 'about') return `#/${tab}`;
  const base = `#/${tab}/${encodeURIComponent(packId)}`;
  return poolId ? `${base}/${encodeURIComponent(poolId)}` : base;
}

export interface GachaStoreValue {
  tab: AppTab;
  setTab: (next: AppTab) => void;
  packManifest: PackSummary[];
  customPacks: BannerPack[];
  activePackId: string;
  activePack: BannerPack | null;
  currentPool: BannerConfig | null;
  selectedPoolId: string;
  isPackLoading: boolean;
  loadError: string | null;
  state: EngineState | null;
  prefs: UserPrefs;
  canUndo: boolean;
  undoCount: number;
  toast: string | null;
  notify: (message: string) => void;
  switchPack: (packId: string, preferredPoolId?: string) => void;
  selectPool: (poolId: string) => void;
  updatePrefs: (patch: Partial<UserPrefs>) => void;
  pull: (count: number, mode: 'single' | 'ten' | 'smart') => PullBatchOutcome | null;
  pullUntilTarget: (goal: 'topRarity' | 'up') => (PullBatchOutcome & { targetHit: boolean }) | null;
  pullFree: (count: number) => PullBatchOutcome | null;
  undo: () => void;
  editStateSave: (next: EngineState) => void;
  quickSetPity: (rarity: number, value: number) => void;
  toggleGuarantee: (rarity: number) => void;
  quickSetFatePoints: (rarity: number, points: number) => void;
  topUpWallet: (currencyId: string, delta: number) => void;
  setWalletAmount: (currencyId: string, amount: number) => void;
  clearCurrentPoolHistory: (alsoResetCounters: boolean) => void;
  resetSession: () => void;
  resetCurrentCounters: () => void;
  exchange: (ruleId: string, times: number) => { ok: boolean; message: string };
  sparkExchange: (itemId: string) => { ok: boolean; message: string };
  claimPoolMilestone: (milestoneId: string) => { ok: boolean; message: string };
  settleSpark: () => { ok: boolean; message: string };
  setSelection: (rarity: number, itemId: string) => void;
  setPoolSelectionFor: (poolId: string, rarity: number, itemId: string) => void;
  setRawSelection: (key: string, value: string) => void;
  setSeed: (seed: string) => void;
  replaceState: (next: EngineState) => void;
  saveCustomPack: (
    draft: BannerPack,
    targetTab?: AppTab,
  ) => { ok: boolean; message: string; packId?: string };
  deleteCustomPack: (packId: string) => void;
}

const GachaStoreContext = createContext<GachaStoreValue | null>(null);

export function GachaStoreProvider({ children }: { children: ReactNode }) {
  const initialHash = useMemo(() => parseLocationHash(), []);
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [customPacks, setCustomPacks] = useState<BannerPack[]>(() => loadCustomPacks());

  const packManifest = useMemo<PackSummary[]>(
    () => [...BUILTIN_MANIFEST, ...customPacks.map(summarizePack)],
    [customPacks],
  );

  const [tab, setTabState] = useState<AppTab>(() => initialHash.tab ?? 'simulator');
  const [prefs, setPrefs] = useState<UserPrefs>(initialPrefs);
  const [activePackId, setActivePackId] = useState<string>(() => {
    const fromHash = initialHash.packId;
    if (fromHash && (BUILTIN_IDS.has(fromHash) || customPacks.some((p) => p.id === fromHash))) {
      return fromHash;
    }
    const fromPrefs = initialPrefs.lastPackId;
    if (fromPrefs && (BUILTIN_IDS.has(fromPrefs) || customPacks.some((p) => p.id === fromPrefs))) {
      return fromPrefs;
    }
    return BUILTIN_MANIFEST[0].id;
  });

  const [poolMap, setPoolMap] = useState<Record<string, string>>(() => {
    const map = { ...initialPrefs.lastPoolByPack };
    if (initialHash.packId && initialHash.poolId) {
      map[initialHash.packId] = initialHash.poolId;
    }
    return map;
  });

  const [rawPack, setRawPack] = useState<BannerPack | null>(null);
  const [isPackLoading, setIsPackLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessionMap, setSessionMap] = useState<Record<string, EngineState>>({});
  const [undoDepthMap, setUndoDepthMap] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<string | null>(null);

  const undoStacks = useRef<Record<string, UndoEntry[]>>({});
  const rngMap = useRef<Record<string, SeededRng>>({});
  const toastTimerRef = useRef<number | null>(null);
  const latestSessionRef = useRef<{ packId: string; state: EngineState } | null>(null);

  const notify = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsPackLoading(true);
    setLoadError(null);
    loadPackById(activePackId, customPacks)
      .then((loaded) => {
        if (cancelled) return;
        setRawPack(loaded);
        setSessionMap((prev) => (prev[loaded.id] ? prev : { ...prev, [loaded.id]: loadSession(loaded) }));
        setIsPackLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setIsPackLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePackId, customPacks]);

  const activePack = useMemo<BannerPack | null>(() => {
    if (!rawPack) return null;
    if (!rawPack.supportsRadianceFitToggle || rawPack.kind === 'custom') return rawPack;
    const copy = structuredClone(rawPack);
    for (const pool of copy.pools) {
      for (const plugin of pool.plugins || []) {
        if (plugin.id === 'capturing-radiance') {
          plugin.options = {
            ...(plugin.options || {}),
            randomChance: prefs.simplifiedRadianceFit ? CR_SIMPLIFIED_RANDOM_CHANCE : 0,
          };
        }
      }
    }
    return copy;
  }, [rawPack, prefs.simplifiedRadianceFit]);

  const selectedPoolId = useMemo(() => {
    if (!activePack) return '';
    const candidate = poolMap[activePack.id];
    return activePack.pools.some((p) => p.id === candidate) ? candidate : activePack.defaultPoolId;
  }, [poolMap, activePack]);

  const currentPool = useMemo(() => {
    if (!activePack) return null;
    return activePack.pools.find((p) => p.id === selectedPoolId) || activePack.pools[0] || null;
  }, [activePack, selectedPoolId]);

  const activeState = useMemo(() => {
    if (!activePack) return null;
    return sessionMap[activePack.id] || createInitialState(activePack);
  }, [activePack, sessionMap]);

  useEffect(() => {
    if (!activePack || !sessionMap[activePack.id]) return;
    latestSessionRef.current = { packId: activePack.id, state: sessionMap[activePack.id] };
    const timer = window.setTimeout(() => {
      saveSession(activePack.id, sessionMap[activePack.id]);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [activePack, sessionMap]);

  useEffect(() => {
    const flush = () => {
      if (latestSessionRef.current) {
        saveSession(latestSessionRef.current.packId, latestSessionRef.current.state);
      }
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      flush();
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  useEffect(() => {
    savePrefs({
      ...prefs,
      lastPackId: activePackId,
      lastPoolByPack: poolMap,
    });
  }, [prefs, activePackId, poolMap]);

  useEffect(() => {
    if (!activePackId) return;
    const nextHash = formatLocationHash(tab, activePackId, selectedPoolId || undefined);
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
  }, [tab, activePackId, selectedPoolId]);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseLocationHash();
      if (parsed.tab) setTabState(parsed.tab);
      if (parsed.packId && (BUILTIN_IDS.has(parsed.packId) || customPacks.some((p) => p.id === parsed.packId))) {
        setActivePackId(parsed.packId);
        if (parsed.poolId) {
          setPoolMap((prev) => ({ ...prev, [parsed.packId!]: parsed.poolId! }));
        }
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [customPacks]);

  const getRng = useCallback((packId: string): SeededRng => {
    if (!rngMap.current[packId]) {
      rngMap.current[packId] = new SeededRng(`${packId}-${Date.now()}-${Math.random()}`);
    }
    return rngMap.current[packId];
  }, []);

  const pushUndoEntry = useCallback((packId: string, entry: UndoEntry) => {
    const stack = undoStacks.current[packId] || [];
    stack.push(entry);
    if (stack.length > 30) stack.shift();
    undoStacks.current[packId] = stack;
    setUndoDepthMap((prev) => ({ ...prev, [packId]: stack.length }));
  }, []);

  const runStateAction = useCallback(
    (fn: (draft: EngineState) => void, recordUndo = true) => {
      if (!activePack) return;
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      fn(next);
      if (recordUndo) {
        pushUndoEntry(activePack.id, { state: cloneState(current), rngState: getRng(activePack.id).getState() });
      }
      setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
    },
    [activePack, sessionMap, pushUndoEntry, getRng],
  );

  const switchPack = useCallback(
    (packId: string, preferredPoolId?: string) => {
      if (!BUILTIN_IDS.has(packId) && !customPacks.some((p) => p.id === packId)) return;
      if (latestSessionRef.current) {
        saveSession(latestSessionRef.current.packId, latestSessionRef.current.state);
      }
      setActivePackId(packId);
      if (preferredPoolId) {
        setPoolMap((prev) => ({ ...prev, [packId]: preferredPoolId }));
      }
    },
    [customPacks],
  );

  const selectPool = useCallback(
    (poolId: string) => {
      if (!activePack) return;
      setPoolMap((prev) => ({ ...prev, [activePack.id]: poolId }));
    },
    [activePack],
  );

  const updatePrefs = useCallback((patch: Partial<UserPrefs>) => {
    setPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const pull = useCallback(
    (count: number, mode: 'single' | 'ten' | 'smart'): PullBatchOutcome | null => {
      if (!activePack || !currentPool) return null;
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const rng = getRng(activePack.id);
      const rngBefore = rng.getState();
      const outcome = pullMany(activePack, currentPool, next, count, rng, {
        mode,
        free: prefs.freeMode,
        autoConvert: prefs.autoConvert,
      });
      if (outcome.completed > 0 || Object.keys(outcome.spent).length > 0) {
        pushUndoEntry(activePack.id, { state: cloneState(current), rngState: rngBefore });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return outcome;
    },
    [activePack, currentPool, sessionMap, getRng, prefs.freeMode, prefs.autoConvert, pushUndoEntry],
  );

  const pullUntilTarget = useCallback(
    (goal: 'topRarity' | 'up'): (PullBatchOutcome & { targetHit: boolean }) | null => {
      if (!activePack || !currentPool) return null;
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const rng = getRng(activePack.id);
      const rngBefore = rng.getState();
      const outcome = pullUntil(activePack, currentPool, next, rng, goal, {
        free: prefs.freeMode,
        autoConvert: prefs.autoConvert,
        maxUnits: (currentPool.itemsPerUnit || 1) > 1 ? 40 : 360,
      });
      if (outcome.completed > 0) {
        pushUndoEntry(activePack.id, { state: cloneState(current), rngState: rngBefore });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return outcome;
    },
    [activePack, currentPool, sessionMap, getRng, prefs.freeMode, prefs.autoConvert, pushUndoEntry],
  );

  const pullFree = useCallback(
    (count: number): PullBatchOutcome | null => {
      if (!activePack || !currentPool) return null;
      const cid = freeBonusCurrencyId(currentPool);
      const minRarity = freeBonusMinRarity(currentPool);
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const rng = getRng(activePack.id);
      const rngBefore = rng.getState();
      const bonusResults = pullFreeBonus(activePack, currentPool, next, count, cid, rng, {
        minRarityPerTen: minRarity,
      });
      if (bonusResults.length > 0) {
        pushUndoEntry(activePack.id, { state: cloneState(current), rngState: rngBefore });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return {
        requested: count,
        completed: bonusResults.length,
        completedUnits: bonusResults.length,
        results: bonusResults,
        spent: {},
        converted: {},
        partial: bonusResults.length < count,
        closedDuringBatch: false,
        maxPullsReached: false,
      };
    },
    [activePack, currentPool, sessionMap, getRng, pushUndoEntry],
  );

  const undo = useCallback(() => {
    if (!activePack) return;
    const stack = undoStacks.current[activePack.id] || [];
    const last = stack.pop();
    if (!last) return;
    getRng(activePack.id).setState(last.rngState);
    setSessionMap((prev) => ({ ...prev, [activePack.id]: cloneState(last.state) }));
    setUndoDepthMap((prev) => ({ ...prev, [activePack.id]: stack.length }));
    notify('已撤销上一步操作');
  }, [activePack, getRng, notify]);

  const editStateSave = useCallback(
    (next: EngineState) => runStateAction((draft) => Object.assign(draft, structuredClone(next))),
    [runStateAction],
  );

  const quickSetPity = useCallback(
    (rarity: number, value: number) => {
      if (!currentPool) return;
      const rule = currentPool.pityRules.find((r) => r.rarity === rarity);
      if (!rule) return;
      const max = rule.hardLimit ? rule.hardLimit - 1 : 9999;
      const safe = Math.max(0, Math.min(max, Math.floor(value) || 0));
      runStateAction((draft) => {
        draft.pity[pityKey(currentPool, rule)] = safe;
      });
    },
    [currentPool, runStateAction],
  );

  const toggleGuarantee = useCallback(
    (rarity: number) => {
      if (!currentPool) return;
      const rule = currentPool.featuredRules.find((r) => r.rarity === rarity && r.guaranteeEnabled);
      if (!rule) return;
      const key = guaranteeKey(currentPool, rule);
      runStateAction((draft) => {
        draft.guarantee[key] = !draft.guarantee[key];
      });
    },
    [currentPool, runStateAction],
  );

  const quickSetFatePoints = useCallback(
    (rarity: number, points: number) => {
      if (!currentPool || currentPool.fate?.rarity !== rarity) return;
      const safe = Math.max(0, Math.min(currentPool.fate.maxPoints, Math.floor(points) || 0));
      runStateAction((draft) => {
        draft.fatePoints[fateKey(currentPool, rarity)] = safe;
      });
    },
    [currentPool, runStateAction],
  );

  const topUpWallet = useCallback(
    (currencyId: string, delta: number) => {
      runStateAction((draft) => {
        draft.wallet[currencyId] = Math.max(0, (draft.wallet[currencyId] || 0) + delta);
      });
    },
    [runStateAction],
  );

  const setWalletAmount = useCallback(
    (currencyId: string, amount: number) => {
      runStateAction((draft) => {
        draft.wallet[currencyId] = Math.max(0, Math.floor(amount) || 0);
      });
    },
    [runStateAction],
  );

  const clearCurrentPoolHistory = useCallback(
    (alsoResetCounters: boolean) => {
      if (!currentPool) return;
      let removedCount = 0;
      runStateAction((draft) => {
        removedCount = clearPoolHistory(currentPool, draft, { resetCounters: alsoResetCounters });
      });
      notify(
        alsoResetCounters
          ? `已清空「${currentPool.name}」的 ${removedCount} 条记录并重置保底`
          : `已清空「${currentPool.name}」的 ${removedCount} 条记录（保底已保留）`,
      );
    },
    [currentPool, runStateAction, notify],
  );

  const resetSession = useCallback(() => {
    if (!activePack) return;
    runStateAction((draft) => Object.assign(draft, createInitialState(activePack)), false);
    undoStacks.current[activePack.id] = [];
    setUndoDepthMap((prev) => ({ ...prev, [activePack.id]: 0 }));
    notify(`已重置「${activePack.gameShortName || activePack.shortTitle}」全部记录与进度`);
  }, [activePack, runStateAction, notify]);

  const resetCurrentCounters = useCallback(() => {
    if (!currentPool) return;
    runStateAction((draft) => resetPoolCounters(currentPool, draft));
    notify(`已归零「${currentPool.name}」的垫刀与保底状态`);
  }, [currentPool, runStateAction, notify]);

  const exchange = useCallback(
    (ruleId: string, times: number) => {
      if (!activePack) return { ok: false, message: '卡包加载中' };
      const rule = activePack.exchangeRules.find((r) => r.id === ruleId);
      if (!rule) return { ok: false, message: '兑换规则不存在' };
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const result = exchangeCurrency(next, rule, times);
      if (result.ok) {
        pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return result;
    },
    [activePack, sessionMap, pushUndoEntry, getRng],
  );

  const sparkExchange = useCallback(
    (itemId: string) => {
      if (!activePack || !currentPool) return { ok: false, message: '卡池未就绪' };
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const result = exchangeSpark(activePack, currentPool, next, itemId);
      if (result.ok) {
        pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return result;
    },
    [activePack, currentPool, sessionMap, pushUndoEntry, getRng],
  );

  const claimPoolMilestone = useCallback(
    (milestoneId: string) => {
      if (!activePack || !currentPool) return { ok: false, message: '卡池未就绪' };
      const current = sessionMap[activePack.id] || createInitialState(activePack);
      const next = cloneState(current);
      const result = claimMilestone(activePack, currentPool, milestoneId, next);
      if (result.ok) {
        pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
        setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
      }
      return result;
    },
    [activePack, currentPool, sessionMap, pushUndoEntry, getRng],
  );

  const settleSpark = useCallback(() => {
    if (!activePack || !currentPool) return { ok: false, message: '卡池未就绪' };
    const current = sessionMap[activePack.id] || createInitialState(activePack);
    const next = cloneState(current);
    const result = settleSparkExpiry(activePack, currentPool, next);
    if (result.ok) {
      pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
      setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
    }
    return result;
  }, [activePack, currentPool, sessionMap, pushUndoEntry, getRng]);

  const setSelection = useCallback(
    (rarity: number, itemId: string) => {
      if (!currentPool) return;
      try {
        runStateAction((draft) => setPoolSelection(currentPool, draft, rarity, itemId));
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
      }
    },
    [currentPool, runStateAction, notify],
  );

  const setPoolSelectionFor = useCallback(
    (poolId: string, rarity: number, itemId: string) => {
      if (!activePack) return;
      const targetPool = activePack.pools.find((p) => p.id === poolId);
      if (!targetPool) return;
      try {
        runStateAction((draft) => setPoolSelection(targetPool, draft, rarity, itemId));
      } catch (error) {
        notify(error instanceof Error ? error.message : String(error));
      }
    },
    [activePack, runStateAction, notify],
  );

  const setRawSelection = useCallback(
    (key: string, value: string) => {
      runStateAction((draft) => {
        draft.selections[key] = value;
      }, false);
    },
    [runStateAction],
  );

  const setSeed = useCallback(
    (seed: string) => {
      rngMap.current[activePackId] = new SeededRng(seed);
    },
    [activePackId],
  );

  const replaceState = useCallback(
    (next: EngineState) => runStateAction((draft) => Object.assign(draft, cloneState(next))),
    [runStateAction],
  );

  const saveCustomPack = useCallback(
    (draft: BannerPack, targetTab: AppTab = 'simulator'): { ok: boolean; message: string; packId?: string } => {
      const validation = validateBannerPack({ ...draft, kind: 'custom' });
      if (!validation.success || !validation.data) {
        return { ok: false, message: `配置未通过校验（${validation.issues.length} 处问题），未保存` };
      }
      const existsCustom = customPacks.some((p) => p.id === draft.id);
      const collidesBuiltin = BUILTIN_IDS.has(draft.id);
      const id =
        existsCustom && !collidesBuiltin
          ? draft.id
          : `${draft.id.replace(/-custom-[a-z0-9]+$/i, '')}-custom-${Date.now().toString(36)}`;
      const saved: BannerPack = { ...validation.data, id, kind: 'custom' };
      const nextCustom =
        existsCustom && !collidesBuiltin
          ? customPacks.map((p) => (p.id === id ? saved : p))
          : [...customPacks.filter((p) => p.id !== id), saved];
      if (!saveCustomPacks(nextCustom)) {
        return { ok: false, message: '本地存储空间不足，未能保存自定义规则（可先导出 JSON）' };
      }
      setCustomPacks(nextCustom);
      // 保留用户当前的垫刀、大保底与库存进度，不因另存自定义规则而清零！
      setSessionMap((prev) => {
        const inherited = prev[id] || (activePack ? prev[activePack.id] : undefined);
        return {
          ...prev,
          [id]: inherited ? normalizeEngineState(inherited, saved) : createInitialState(saved),
        };
      });
      setActivePackId(id);
      setPoolMap((prev) => ({ ...prev, [id]: selectedPoolId && saved.pools.some((p) => p.id === selectedPoolId) ? selectedPoolId : saved.defaultPoolId }));
      setTabState(targetTab);
      return { ok: true, message: `已保存「${saved.shortTitle}」（当前垫刀与库存已保留）`, packId: id };
    },
    [customPacks, activePack, selectedPoolId],
  );

  const deleteCustomPack = useCallback(
    (packId: string) => {
      if (!window.confirm('确认删除这个自定义卡包？内置游戏不会受影响。')) return;
      const next = customPacks.filter((p) => p.id !== packId);
      saveCustomPacks(next);
      clearAllSessions([packId]);
      setCustomPacks(next);
      if (activePackId === packId) setActivePackId(BUILTIN_MANIFEST[0].id);
      notify('已删除自定义卡包');
    },
    [customPacks, activePackId, notify],
  );

  const undoCount = undoDepthMap[activePackId] || 0;

  const value = useMemo<GachaStoreValue>(
    () => ({
      tab,
      setTab: setTabState,
      packManifest,
      customPacks,
      activePackId,
      activePack,
      currentPool,
      selectedPoolId,
      isPackLoading,
      loadError,
      state: activeState,
      prefs,
      canUndo: undoCount > 0,
      undoCount,
      toast,
      notify,
      switchPack,
      selectPool,
      updatePrefs,
      pull,
      pullUntilTarget,
      pullFree,
      undo,
      editStateSave,
      quickSetPity,
      toggleGuarantee,
      quickSetFatePoints,
      topUpWallet,
      setWalletAmount,
      clearCurrentPoolHistory,
      resetSession,
      resetCurrentCounters,
      exchange,
      sparkExchange,
      claimPoolMilestone,
      settleSpark,
      setSelection,
      setPoolSelectionFor,
      setRawSelection,
      setSeed,
      replaceState,
      saveCustomPack,
      deleteCustomPack,
    }),
    [
      tab,
      packManifest,
      customPacks,
      activePackId,
      activePack,
      currentPool,
      selectedPoolId,
      isPackLoading,
      loadError,
      activeState,
      prefs,
      undoCount,
      toast,
      notify,
      switchPack,
      selectPool,
      updatePrefs,
      pull,
      pullUntilTarget,
      pullFree,
      undo,
      editStateSave,
      quickSetPity,
      toggleGuarantee,
      quickSetFatePoints,
      topUpWallet,
      setWalletAmount,
      clearCurrentPoolHistory,
      resetSession,
      resetCurrentCounters,
      exchange,
      sparkExchange,
      claimPoolMilestone,
      settleSpark,
      setSelection,
      setPoolSelectionFor,
      setRawSelection,
      setSeed,
      replaceState,
      saveCustomPack,
      deleteCustomPack,
    ],
  );

  return <GachaStoreContext.Provider value={value}>{children}</GachaStoreContext.Provider>;
}

export function useGachaStore(): GachaStoreValue {
  const ctx = useContext(GachaStoreContext);
  if (!ctx) throw new Error('useGachaStore must be used inside GachaStoreProvider');
  return ctx;
}
