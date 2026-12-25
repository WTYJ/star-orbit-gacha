import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, BookOpen, Download, SlidersHorizontal, Sparkles } from 'lucide-react';
import {
  claimMilestone,
  cloneState,
  createInitialState,
  exchangeCurrency,
  exchangeSpark,
  fateKey,
  guaranteeKey,
  pityKey,
  pullMany,
  pullFreeBonus,
  freeBonusCurrencyId,
  setPoolSelection,
  setSparkPoints,
  settleSparkExpiry,
} from './engine/engine';
import { SeededRng } from './engine/rng';
import type { BannerPack, EngineState } from './engine/types';
import { validateBannerPack } from './engine/validation';
import { builtinPacks, deepClone } from './presets';
import {
  clearAllSessions,
  downloadJson,
  loadCustomPacks,
  loadPrefs,
  loadSession,
  normalizeEngineState,
  saveCustomPacks,
  savePrefs,
  saveSession,
  type UserPrefs,
} from './storage';
import { SimulatorView } from './components/SimulatorView';
import { AnalyticsView } from './components/AnalyticsView';
import { WorkshopView } from './components/WorkshopView';
import { ResearchView } from './components/ResearchView';

type AppTab = 'simulator' | 'analytics' | 'workshop' | 'research';

interface UndoEntry {
  state: EngineState;
  rngState: number;
}

export function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const [customPacks, setCustomPacks] = useState<BannerPack[]>(() => loadCustomPacks());
  const allPacks = useMemo(() => [...builtinPacks, ...customPacks], [customPacks]);
  const [activePackId, setActivePackId] = useState<string>(() => {
    const wanted = initialPrefs.lastPackId;
    return allPacks.some((p) => p.id === wanted) ? wanted : builtinPacks[0].id;
  });
  const [prefs, setPrefs] = useState<UserPrefs>(initialPrefs);
  const [tab, setTab] = useState<AppTab>('simulator');
  const [poolMap, setPoolMap] = useState<Record<string, string>>({});
  const [sessionMap, setSessionMap] = useState<Record<string, EngineState>>(() => {
    const out: Record<string, EngineState> = {};
    for (const p of allPacks) out[p.id] = loadSession(p);
    return out;
  });
  const [, setUndoTick] = useState(0);
  const undoStacks = useRef<Record<string, UndoEntry[]>>({});
  const rngMap = useRef<Record<string, SeededRng>>({});
  const [toast, setToast] = useState<string | null>(null);

  const rawPack = useMemo(
    () => allPacks.find((p) => p.id === activePackId) || builtinPacks[0],
    [allPacks, activePackId],
  );

  // 只针对内置参考包提供一个明显的 55% 简化拟合开关；自定义包完全尊重用户在 JSON 中写的参数。
  const activePack = useMemo(() => {
    if (rawPack.id !== 'ref-mihoyo-character') return rawPack;
    const copy = deepClone(rawPack);
    for (const pool of copy.pools) {
      for (const plugin of pool.plugins || []) {
        if (plugin.id === 'capturing-radiance') {
          plugin.options = {
            ...(plugin.options || {}),
            randomChance: prefs.simplifiedRadianceFit ? 0.04212200316174691 : 0,
          };
        }
      }
    }
    return copy;
  }, [rawPack, prefs.simplifiedRadianceFit]);

  const selectedPoolId = useMemo(() => {
    const candidate = poolMap[activePack.id];
    return activePack.pools.some((p) => p.id === candidate) ? candidate : activePack.defaultPoolId;
  }, [poolMap, activePack]);

  const currentPool = useMemo(
    () => activePack.pools.find((p) => p.id === selectedPoolId) || activePack.pools[0],
    [activePack, selectedPoolId],
  );

  const activeState = sessionMap[activePack.id] || createInitialState(activePack);

  useEffect(() => {
    // 新导入的自定义包确保有会话对象
    setSessionMap((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const pack of allPacks) {
        if (!next[pack.id]) {
          next[pack.id] = loadSession(pack);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [allPacks]);

  useEffect(() => {
    const packId = activePack.id;
    const state = sessionMap[packId];
    if (!state) return;
    const timer = window.setTimeout(() => saveSession(packId, state), 250);
    return () => window.clearTimeout(timer);
  }, [activePack.id, sessionMap]);

  useEffect(() => {
    savePrefs({ ...prefs, lastPackId: activePack.id });
  }, [prefs, activePack.id]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const notify = useCallback((message: string) => {
    setToast(null);
    window.setTimeout(() => setToast(message), 10);
  }, []);

  const updatePrefs = (patch: Partial<UserPrefs>) => setPrefs((prev) => ({ ...prev, ...patch }));

  const getRng = (packId: string): SeededRng => {
    if (!rngMap.current[packId]) {
      rngMap.current[packId] = new SeededRng(`${packId}-${Date.now()}-${Math.random()}`);
    }
    return rngMap.current[packId];
  };

  const pushUndoEntry = (packId: string, entry: UndoEntry) => {
    const stack = undoStacks.current[packId] || [];
    stack.push(entry);
    if (stack.length > 20) stack.shift();
    undoStacks.current[packId] = stack;
    setUndoTick((n) => n + 1);
  };

  const runStateAction = (fn: (draft: EngineState) => void, recordUndo = true): void => {
    const current = sessionMap[activePack.id] || createInitialState(activePack);
    const next = cloneState(current);
    fn(next);
    if (recordUndo) {
      pushUndoEntry(activePack.id, { state: cloneState(current), rngState: getRng(activePack.id).getState() });
    }
    setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
  };

  const handlePull = (count: number, mode: 'single' | 'ten' | 'smart') => {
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
  };

  const handleUndo = () => {
    const stack = undoStacks.current[activePack.id] || [];
    const last = stack.pop();
    if (!last) return;
    getRng(activePack.id).setState(last.rngState);
    setSessionMap((prev) => ({ ...prev, [activePack.id]: cloneState(last.state) }));
    setUndoTick((n) => n + 1);
    notify('已撤销上一步操作');
  };

  const switchPack = (packId: string) => {
    const target = allPacks.find((p) => p.id === packId);
    if (!target) return;
    // 切换前立即持久化当前会话
    const currentState = sessionMap[activePack.id];
    if (currentState) saveSession(activePack.id, currentState);
    setActivePackId(packId);
  };

  const handleSaveCustomPack = (draft: BannerPack): { ok: boolean; message: string; packId?: string } => {
    const validation = validateBannerPack({ ...draft, kind: 'custom' });
    if (!validation.success || !validation.data) {
      return { ok: false, message: `配置未通过校验（${validation.issues.length} 处问题），未保存` };
    }
    const existsCustom = customPacks.some((p) => p.id === draft.id);
    const collidesBuiltin = builtinPacks.some((p) => p.id === draft.id);
    const id = existsCustom && !collidesBuiltin
      ? draft.id
      : `${draft.id.replace(/-custom-[a-z0-9]+$/i, '')}-custom-${Date.now().toString(36)}`;
    const saved: BannerPack = { ...validation.data, id, kind: 'custom' };
    const nextCustom = existsCustom && !collidesBuiltin
      ? customPacks.map((p) => (p.id === id ? saved : p))
      : [...customPacks.filter((p) => p.id !== id), saved];
    if (!saveCustomPacks(nextCustom)) {
      return { ok: false, message: '本地存储空间不足或不可用，未能保存自定义卡包（可先导出 JSON）' };
    }
    setCustomPacks(nextCustom);
    setSessionMap((prev) => ({
      ...prev,
      [id]: prev[id] ? normalizeEngineState(prev[id], saved) : createInitialState(saved),
    }));
    setActivePackId(id);
    setPoolMap((prev) => ({ ...prev, [id]: saved.defaultPoolId }));
    setTab('simulator');
    return { ok: true, message: `已保存并切换到自定义卡包「${saved.shortTitle}」`, packId: id };
  };

  const handleDeleteCustomPack = (packId: string) => {
    if (!window.confirm('确认删除这个自定义卡包？内置模板不会受影响。')) return;
    const next = customPacks.filter((p) => p.id !== packId);
    saveCustomPacks(next);
    clearAllSessions([packId]);
    setCustomPacks(next);
    if (activePackId === packId) setActivePackId(builtinPacks[0].id);
    notify('已删除自定义卡包');
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand-block" onClick={() => setTab('simulator')} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setTab('simulator')}>
          <div className="brand-mark">
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <circle cx="20" cy="20" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
              <ellipse cx="20" cy="20" rx="18" ry="6" fill="none" stroke="currentColor" strokeWidth="1.6" transform="rotate(-28 20 20)" />
              <circle cx="33" cy="12" r="2.5" fill="#f6c453" />
            </svg>
          </div>
          <div><strong>星轨工坊</strong><span>GACHA LAB · 抽卡机制框架</span></div>
        </div>
        <nav className="main-nav" aria-label="主导航">
          <button className={tab === 'simulator' ? 'active' : ''} onClick={() => setTab('simulator')}><Sparkles size={17} />模拟抽卡</button>
          <button className={tab === 'analytics' ? 'active' : ''} onClick={() => setTab('analytics')}><BarChart3 size={17} />概率与统计</button>
          <button className={tab === 'workshop' ? 'active' : ''} onClick={() => setTab('workshop')}><SlidersHorizontal size={17} />规则工作台</button>
          <button className={tab === 'research' ? 'active' : ''} onClick={() => setTab('research')}><BookOpen size={17} />调研与架构</button>
        </nav>
        <div className="header-actions">
          <button className="button ghost small" onClick={() => downloadJson(`${activePack.shortTitle}-pack.json`, activePack)} title="导出当前生效的完整规则配置">
            <Download size={15} /> 导出规则
          </button>
        </div>
      </header>

      {activePack.id === 'ref-mihoyo-character' && (
        <div className="fit-mode-bar">
          <span>内置「捕获明光」参数口径：</span>
          <label className="checkbox-inline compact-label">
            <input type="checkbox" checked={prefs.simplifiedRadianceFit} onChange={(e) => updatePrefs({ simplifiedRadianceFit: e.target.checked })} />
            开启简化拟合（randomChance≈4.2122%，与 3 连败保护合并后使非必得综合 UP≈55%，非官方中间公式）
          </label>
          <button className="link-button" onClick={() => setTab('research')}>为什么这样处理？</button>
        </div>
      )}

      <div className="page-container">
        {tab === 'simulator' && (
          <SimulatorView
            pack={activePack}
            pool={currentPool}
            selectedPoolId={selectedPoolId}
            state={activeState}
            prefs={prefs}
            canUndo={(undoStacks.current[activePack.id]?.length || 0) > 0}
            onUndo={handleUndo}
            onSelectPool={(poolId) => setPoolMap((prev) => ({ ...prev, [activePack.id]: poolId }))}
            onChangePack={switchPack}
            allPacks={allPacks}
            onPrefsChange={updatePrefs}
            onPull={handlePull}
            onEditStateSave={(next) => runStateAction((draft) => Object.assign(draft, structuredClone(next)))}
            onResetSession={() => {
              runStateAction((draft) => Object.assign(draft, createInitialState(activePack)), false);
              notify('已重置当前卡包存档');
            }}
            onResetCurrentCounters={() =>
              runStateAction((draft) => {
                for (const rule of currentPool.pityRules) draft.pity[pityKey(currentPool, rule)] = 0;
                for (const rule of currentPool.featuredRules) draft.guarantee[guaranteeKey(currentPool, rule)] = false;
                delete draft.fatePoints[fateKey(currentPool, currentPool.fate?.rarity || 0)];
                if (draft.floorMet) delete draft.floorMet[currentPool.id];
                if (currentPool.spark) setSparkPoints(draft, currentPool, 0);
                draft.closedPools[currentPool.id] = false;
                for (const entry of currentPool.plugins || []) {
                  const scopeVal = entry.scope === 'banner' ? currentPool.id : entry.scope === 'carryGroup' ? (currentPool.carryGroup || currentPool.id) : (entry.scope || currentPool.id);
                  delete draft.plugins[`${scopeVal}::plugin:${entry.id}`];
                }
                for (const k of Object.keys(draft.plugins)) {
                  if (k.startsWith('ef-headhunt::') || k.startsWith('ef-arsenal-series::')) delete draft.plugins[k];
                }
              })
            }
            onExchangeCurrency={(ruleId, times) => {
              const rule = activePack.exchangeRules.find((r) => r.id === ruleId);
              if (!rule) return { ok: false, message: '兑换规则不存在' };
              let result = { ok: false, message: '' };
              const current = sessionMap[activePack.id] || createInitialState(activePack);
              const next = cloneState(current);
              result = exchangeCurrency(next, rule, times);
              if (result.ok) {
                pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
                setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
              }
              return result;
            }}
            onExchangeSpark={(itemId) => {
              const current = sessionMap[activePack.id] || createInitialState(activePack);
              const next = cloneState(current);
              const result = exchangeSpark(activePack, currentPool, next, itemId);
              if (result.ok) {
                pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
                setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
              }
              return result;
            }}
            onClaimMilestone={(milestoneId) => {
              const current = sessionMap[activePack.id] || createInitialState(activePack);
              const next = cloneState(current);
              const result = claimMilestone(activePack, currentPool, milestoneId, next);
              if (result.ok) {
                pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
                setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
              }
              return result;
            }}
            onSettleSpark={() => {
              const current = sessionMap[activePack.id] || createInitialState(activePack);
              const next = cloneState(current);
              const result = settleSparkExpiry(activePack, currentPool, next);
              if (result.ok) {
                pushUndoEntry(activePack.id, { state: current, rngState: getRng(activePack.id).getState() });
                setSessionMap((prev) => ({ ...prev, [activePack.id]: next }));
              }
              return result;
            }}
            onSetSelection={(rarity, itemId) => {
              try {
                runStateAction((draft) => setPoolSelection(currentPool, draft, rarity, itemId));
              } catch (error) {
                notify(error instanceof Error ? error.message : String(error));
              }
            }}
            onSetRawSelection={(key, value) => {
              runStateAction((draft) => { draft.selections[key] = value; }, false);
            }}
            onPullFreeBonus={(count) => {
              const cid = freeBonusCurrencyId(currentPool);
              const current = sessionMap[activePack.id] || createInitialState(activePack);
              const next = cloneState(current);
              const rng = getRng(activePack.id);
              const rngBefore = rng.getState();
              const bonusResults = pullFreeBonus(activePack, currentPool, next, count, cid, rng, { minRarityPerTen: 5 });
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
            }}
            onSetSeed={(seed) => {
              rngMap.current[activePack.id] = new SeededRng(seed);
            }}
            onReplaceState={(next) =>
              runStateAction((draft) => Object.assign(draft, cloneState(next)))
            }
            notify={notify}
            onNavigate={(nextTab) => setTab(nextTab)}
          />
        )}
        {tab === 'analytics' && <AnalyticsView pack={activePack} pool={currentPool} state={activeState} packs={allPacks} onChangePack={switchPack} />}
        {tab === 'workshop' && (
          <WorkshopView
            pack={activePack}
            customPacks={customPacks}
            onSaveCustomPack={handleSaveCustomPack}
            onDeleteCustomPack={handleDeleteCustomPack}
          />
        )}
        {tab === 'research' && <ResearchView />}
      </div>

      <footer className="app-footer">
        <span>星轨工坊 · 与具体游戏解耦的二游抽卡模拟框架</span>
        <span>数据仅保存在当前浏览器 localStorage · 非官方模拟工具 · 请理性消费</span>
      </footer>
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
