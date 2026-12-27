import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, BarChart3, CheckCircle2, Pencil, TrendingUp } from 'lucide-react';
import {
  computeTierCurve,
  type ComboStageSpec,
  type MonteCarloTarget,
} from '../engine/analytics';
import { estimateWalletUnits, selectionKey } from '../engine/engine';
import { inspectPoolPlugins } from '../engine/plugins';
import type { BannerConfig } from '../engine/types';
import { useMonteCarlo } from '../hooks/useMonteCarlo';
import { useGachaStore } from '../state/GachaStore';
import { integer, percent } from '../utils/format';
import { AnalyticsDrawers } from './analytics/AnalyticsDrawers';
import {
  buildTargetOptions,
  defaultBudgetForPool,
  detectComboPools,
  getPityCurveRarities,
  getPluginSoftStart,
  getQuickBudgetChips,
  getTopFeaturedItemId,
  isGuaranteedUpCurve,
  safeMaxPullsForPool,
  summarizePoolState,
  type GoalPreset,
} from './analytics/analyticsHelpers';
import { StateEditorModal } from './Modals';
import { MonteCarloHistogram } from './MonteCarloHistogram';
import { TierCurveChart } from './TierCurveChart';

export function AnalyticsView() {
  const store = useGachaStore();
  const { activePack: pack, currentPool: pool, state, prefs, selectPool } = store;

  const [subView, setSubView] = useState<'planner' | 'curve'>('planner');
  const [showStateEditor, setShowStateEditor] = useState(false);

  const comboPools = useMemo(() => (pack && pool ? detectComboPools(pack, pool) : null), [pack, pool]);
  const isOnWeaponPool = Boolean(comboPools && pool && pool.id === comboPools.weaponPool.id);

  const defaultPreset: GoalPreset = useMemo(() => {
    if (!pool) return 'custom';
    if (comboPools) return isOnWeaponPool ? 'weapon1' : '0+0';
    if (getTopFeaturedItemId(pool)) return 'up1';
    return 'custom';
  }, [pool, comboPools, isOnWeaponPool]);

  const [preset, setPreset] = useState<GoalPreset>(defaultPreset);

  const defaultCustomTarget = useMemo(() => {
    if (!pack || !pool) return '';
    const featured = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
    if (featured?.upItemIds[0]) return `item:${featured.upItemIds[0]}`;
    const topRarity = Math.max(...Object.keys(pool.baseRates).map(Number));
    return `rarity:${topRarity}`;
  }, [pool, pack]);

  const [customTargetValue, setCustomTargetValue] = useState(defaultCustomTarget);
  const [customCopies, setCustomCopies] = useState(1);

  // 默认「从零开始（标准新池）」，避免抽卡台的随手试抽（如消耗了终末地一次性 120 大保底）暗中污染概率测算！
  const [useCurrentState, setUseCurrentState] = useState(false);
  const [trials, setTrials] = useState(10000);
  const [seed, setSeed] = useState('planner-2026');
  const [autoSpark, setAutoSpark] = useState(true);
  const [autoMilestones, setAutoMilestones] = useState(true);
  const [autoUseFreePulls, setAutoUseFreePulls] = useState(true);

  const walletEst = useMemo(() => {
    if (!pack || !pool || !state) return null;
    return estimateWalletUnits(pack, pool, state);
  }, [pack, pool, state]);

  const [budgetQuery, setBudgetQuery] = useState(120);

  useEffect(() => {
    if (!pool) return;
    setPreset(defaultPreset);
    setCustomTargetValue(defaultCustomTarget);
    setCustomCopies(1);
    const fromWallet = !prefs.freeMode && walletEst && walletEst.totalUnits > 0 ? walletEst.totalUnits : null;
    setBudgetQuery(fromWallet ?? defaultBudgetForPool(pool));
  }, [pack?.id, pool?.id, defaultPreset, defaultCustomTarget]);

  const pityRarities = useMemo(() => (pool ? getPityCurveRarities(pool) : []), [pool]);
  const [curveRarity, setCurveRarity] = useState(pityRarities[0] ?? 5);
  useEffect(() => {
    setCurveRarity(pityRarities[0] ?? 5);
  }, [pool?.id, pityRarities]);

  const curve = useMemo(() => {
    if (!pool || !state) return null;
    return computeTierCurve(pool, state, curveRarity, useCurrentState);
  }, [pool, state, curveRarity, useCurrentState]);

  const itemMap = useMemo(() => new Map((pack?.items || []).map((i) => [i.id, i])), [pack]);

  const activePoolInspection = useMemo(() => {
    if (!pack || !pool || !state) return { metrics: [], controls: [], editableFields: [], pityChipOverrides: {} };
    return inspectPoolPlugins(pack, pool, state, itemMap);
  }, [pack, pool, state, itemMap]);

  const hasConsumedOneTimeCap = useMemo(
    () => useCurrentState && activePoolInspection.metrics.some((m) => Boolean(m.consumedWarning)),
    [useCurrentState, activePoolInspection.metrics],
  );

  const activePlan = useMemo<
    | { kind: 'single'; poolId: string; target: MonteCarloTarget; maxPulls: number }
    | { kind: 'combo'; stages: ComboStageSpec[]; maxPulls: number }
    | null
  >(() => {
    if (!pack || !pool || !state) return null;

    const getWeaponItemId = (wp: BannerConfig) => {
      if (wp.fate) {
        const chosen = state.selections[selectionKey(wp, wp.fate.rarity)];
        if (chosen) return chosen;
      }
      return getTopFeaturedItemId(wp) || wp.itemIds[0];
    };

    if (comboPools && ['0+1', '1+1', '2+1', '6+1'].includes(preset)) {
      const charCopies = preset === '0+1' ? 1 : preset === '1+1' ? 2 : preset === '2+1' ? 3 : 7;
      const charItemId = getTopFeaturedItemId(comboPools.charPool)!;
      const weaponItemId = getWeaponItemId(comboPools.weaponPool);
      const stages: ComboStageSpec[] = [
        { poolId: comboPools.charPool.id, target: { kind: 'item', itemId: charItemId, copies: charCopies } },
        { poolId: comboPools.weaponPool.id, target: { kind: 'item', itemId: weaponItemId, copies: 1 } },
      ];
      const maxPulls = Math.min(
        3600,
        safeMaxPullsForPool(comboPools.charPool, charCopies) + safeMaxPullsForPool(comboPools.weaponPool, 1),
      );
      return { kind: 'combo', stages, maxPulls };
    }

    if (comboPools && preset === '0+0') {
      const charItemId = getTopFeaturedItemId(comboPools.charPool)!;
      return {
        kind: 'single',
        poolId: comboPools.charPool.id,
        target: { kind: 'item', itemId: charItemId, copies: 1 },
        maxPulls: safeMaxPullsForPool(comboPools.charPool, 1, hasConsumedOneTimeCap),
      };
    }

    if (comboPools && preset === 'weapon1') {
      const weaponItemId = getWeaponItemId(comboPools.weaponPool);
      return {
        kind: 'single',
        poolId: comboPools.weaponPool.id,
        target: { kind: 'item', itemId: weaponItemId, copies: 1 },
        maxPulls: safeMaxPullsForPool(comboPools.weaponPool, 1, hasConsumedOneTimeCap),
      };
    }

    if (preset === 'up1' || preset === 'up2' || preset === 'up6') {
      const topItem = getTopFeaturedItemId(pool) ? itemMap.get(getTopFeaturedItemId(pool)!) : undefined;
      const isWeaponItem = topItem && ['weapon', 'lightcone', 'wengine'].includes(topItem.category);
      const copies = preset === 'up1' ? 1 : preset === 'up2' ? 2 : isWeaponItem ? 5 : 6;
      const itemId = getTopFeaturedItemId(pool);
      if (itemId) {
        return {
          kind: 'single',
          poolId: pool.id,
          target: { kind: 'item', itemId, copies },
          maxPulls: safeMaxPullsForPool(pool, copies, hasConsumedOneTimeCap),
        };
      }
    }

    const [kind, value] = customTargetValue.split(':');
    let target: MonteCarloTarget;
    if (kind === 'item') target = { kind: 'item', itemId: value, copies: customCopies };
    else if (kind === 'up') target = { kind: 'up', rarity: Number(value) };
    else target = { kind: 'rarity', rarity: Number(value) || pityRarities[0] || 5 };
    const copies = target.kind === 'item' ? target.copies || 1 : 1;
    return {
      kind: 'single',
      poolId: pool.id,
      target,
      maxPulls: safeMaxPullsForPool(pool, copies, hasConsumedOneTimeCap),
    };
  }, [pack, pool, state, comboPools, preset, customTargetValue, customCopies, pityRarities, hasConsumedOneTimeCap, itemMap]);

  const { running, progress, result, error, run, runCombo } = useMonteCarlo();

  const latestStateRef = useRef(state);
  latestStateRef.current = state;

  const stateFingerprint = useMemo(() => {
    if (!state || !useCurrentState) return 'fresh';
    return JSON.stringify({
      p: state.pity,
      g: state.guarantee,
      f: state.fatePoints,
      s: state.selections,
      sp: state.sparkPoints,
      pl: state.plugins,
      pp: state.poolPulls,
      c: state.closedPools,
    });
  }, [state, useCurrentState]);

  useEffect(() => {
    if (!pack || !activePlan) return;
    const timer = window.setTimeout(() => {
      const snapshot = useCurrentState && latestStateRef.current ? structuredClone(latestStateRef.current) : undefined;
      if (activePlan.kind === 'combo') {
        runCombo(
          pack,
          {
            stages: activePlan.stages,
            trials,
            maxPulls: activePlan.maxPulls,
            seed: seed || 'planner-2026',
            initialState: snapshot,
            autoSpark,
            autoMilestones,
            autoUseFreePulls,
          },
          true,
        );
      } else {
        run(
          pack,
          activePlan.poolId,
          {
            target: activePlan.target,
            trials,
            maxPulls: activePlan.maxPulls,
            seed: seed || 'planner-2026',
            initialState: snapshot,
            autoSpark,
            autoMilestones,
            autoUseFreePulls,
            includeLongRun: false,
          },
          true,
        );
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    pack,
    activePlan,
    trials,
    seed,
    useCurrentState,
    stateFingerprint,
    autoSpark,
    autoMilestones,
    autoUseFreePulls,
    run,
    runCombo,
  ]);

  const runDeepLongRunCheck = () => {
    if (!pack || !activePlan || activePlan.kind !== 'single') return;
    run(
      pack,
      activePlan.poolId,
      {
        target: activePlan.target,
        trials,
        maxPulls: activePlan.maxPulls,
        seed: seed || 'planner-2026',
        initialState: useCurrentState && state ? structuredClone(state) : undefined,
        autoSpark,
        autoMilestones,
        autoUseFreePulls,
        includeLongRun: true,
      },
      true,
    );
  };

  const budgetSuccessRate = useMemo(() => {
    if (!result?.cdf.length) return 0;
    let rate = 0;
    for (const pt of result.cdf) {
      if (pt.units <= budgetQuery) rate = pt.rate;
      else break;
    }
    return rate;
  }, [result, budgetQuery]);

  const targetOptions = useMemo(() => (pack && pool ? buildTargetOptions(pack, pool) : []), [pool, pack]);

  if (!pack || !pool || !state || !curve) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <span>正在加载概率测算…</span>
      </div>
    );
  }

  const unitLabel = result?.unitLabel || pool.unitLabel || '抽';
  const isBundle = (pool.itemsPerUnit || 1) > 1;
  const maxObserved = result?.histogram.at(-1)?.end;
  const sliderMax = Math.max(maxObserved ?? (isBundle ? 16 : 180), budgetQuery, isBundle ? 12 : 80);
  const effectivePricingCid =
    result?.currency.currencyId || pool.pricingEquivalent?.currencyId || pack.pricing.currencyId;
  const pricingCurrency = pack.currencies.find((c) => c.id === effectivePricingCid);
  const perUnitCost = result?.currency.perPull ?? pool.pricingEquivalent?.perUnit ?? pack.pricing.perPull;

  const p25 = result?.quantiles.p25;
  const p50 = result?.quantiles.p50;
  const p90 = result?.quantiles.p90;
  const verdictTone =
    budgetSuccessRate >= 0.8 ? 'tone-safe' : budgetSuccessRate >= 0.5 ? 'tone-mid' : 'tone-risk';

  const isComboActive = activePlan?.kind === 'combo';
  const startStateSummary = !useCurrentState
    ? '标准新池（0 垫刀 · 全部保底与首次大保底均完整生效）'
    : isComboActive && comboPools
      ? `${summarizePoolState(pack, comboPools.charPool, state, itemMap, '角色')} ｜ ${summarizePoolState(pack, comboPools.weaponPool, state, itemMap, '武器')}`
      : summarizePoolState(pack, pool, state, itemMap);

  const consumedWarnings = useCurrentState
    ? (isComboActive && comboPools
        ? [
            ...inspectPoolPlugins(pack, comboPools.charPool, state, itemMap).metrics,
            ...inspectPoolPlugins(pack, comboPools.weaponPool, state, itemMap).metrics,
          ]
        : activePoolInspection.metrics
      )
        .map((m) => m.consumedWarning)
        .filter((w): w is string => Boolean(w))
    : [];

  const showWeaponFatePicker = Boolean(
    comboPools?.weaponPool.fate && (isComboActive || preset === 'weapon1' || pool.id === comboPools.weaponPool.id),
  );
  const weaponFatePool = showWeaponFatePicker ? comboPools!.weaponPool : null;
  const weaponFateRule = weaponFatePool?.featuredRules.find((r) => r.rarity === weaponFatePool.fate?.rarity);

  const quickBudgetChips = getQuickBudgetChips(isBundle, isComboActive, maxObserved);
  const topUpItem = getTopFeaturedItemId(pool) ? itemMap.get(getTopFeaturedItemId(pool)!) : undefined;
  const isWeaponSinglePool = Boolean(topUpItem && ['weapon', 'lightcone', 'wengine'].includes(topUpItem.category));
  const itemUnitNoun = isWeaponSinglePool ? '把' : '只';
  const nextRate = curve.points[0]?.targetRate ?? 0;

  return (
    <div className="analytics-view">
      <div className="planner-top-bar">
        <div>
          <h1>我有多少抽，能稳出想要的角色吗？</h1>
          <p className="muted small-text">
            默认按「标准新池（0 垫刀、完整首金保底）」自动测算；也可一键同步你抽卡台的当前进度。
          </p>
        </div>
        <div className="planner-pool-select">
          <span className="ctx-dot" style={{ background: pool.accent }} />
          <select aria-label="切换测算卡池" value={pool.id} onChange={(e) => selectPool(e.target.value)}>
            {pack.pools.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* L1 决策主卡 */}
      <section className={`panel-card planner-hero-card ${running ? 'is-updating' : ''}`}>
        <div className="planner-goal-row">
          <span className="planner-row-label">抽取目标</span>
          <div className="preset-chip-group" role="group" aria-label="快捷目标预设">
            {comboPools ? (
              <>
                {isOnWeaponPool && (
                  <button
                    type="button"
                    className={`preset-chip ${preset === 'weapon1' ? 'active' : ''}`}
                    onClick={() => setPreset('weapon1')}
                  >
                    专武 1 把
                  </button>
                )}
                <button
                  type="button"
                  className={`preset-chip ${preset === '0+0' ? 'active' : ''}`}
                  onClick={() => setPreset('0+0')}
                >
                  0+0（1 只角色）
                </button>
                <button
                  type="button"
                  className={`preset-chip ${preset === '0+1' ? 'active' : ''}`}
                  onClick={() => setPreset('0+1')}
                >
                  0+1（角色 + 专武）
                </button>
                <button
                  type="button"
                  className={`preset-chip ${preset === '1+1' ? 'active' : ''}`}
                  onClick={() => setPreset('1+1')}
                >
                  1+1
                </button>
                <button
                  type="button"
                  className={`preset-chip ${preset === '2+1' ? 'active' : ''}`}
                  onClick={() => setPreset('2+1')}
                >
                  2+1
                </button>
                <button
                  type="button"
                  className={`preset-chip ${preset === '6+1' ? 'active' : ''}`}
                  onClick={() => setPreset('6+1')}
                >
                  6+1 满命
                </button>
                <button
                  type="button"
                  className={`preset-chip ${preset === 'custom' ? 'active' : ''}`}
                  onClick={() => setPreset('custom')}
                >
                  自定义
                </button>
              </>
            ) : (
              <>
                {getTopFeaturedItemId(pool) && (
                  <>
                    <button
                      type="button"
                      className={`preset-chip ${preset === 'up1' ? 'active' : ''}`}
                      onClick={() => setPreset('up1')}
                    >
                      1 {itemUnitNoun} UP
                    </button>
                    <button
                      type="button"
                      className={`preset-chip ${preset === 'up2' ? 'active' : ''}`}
                      onClick={() => setPreset('up2')}
                    >
                      2 {itemUnitNoun} UP
                    </button>
                    <button
                      type="button"
                      className={`preset-chip ${preset === 'up6' ? 'active' : ''}`}
                      onClick={() => setPreset('up6')}
                    >
                      {isWeaponSinglePool ? '满精（5 把）' : '满潜（6 只）'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className={`preset-chip ${preset === 'custom' ? 'active' : ''}`}
                  onClick={() => setPreset('custom')}
                >
                  自定义目标
                </button>
              </>
            )}
          </div>
        </div>

        {preset === 'custom' && (
          <div className="custom-target-inline">
            <select
              aria-label="选择自定义目标"
              value={customTargetValue}
              onChange={(e) => setCustomTargetValue(e.target.value)}
            >
              {targetOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            {customTargetValue.startsWith('item:') && (
              <label className="copies-inline">
                <span>数量</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={customCopies}
                  onChange={(e) => setCustomCopies(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
                />
              </label>
            )}
          </div>
        )}

        <div className="planner-start-strip">
          <div className="planner-start-left">
            <span className="planner-start-badge">测算起点</span>
            <strong>{startStateSummary}</strong>
          </div>
          <div className="planner-start-right">
            {weaponFatePool && weaponFateRule && (
              <label className="fate-inline-pick">
                <span>专武定轨</span>
                <select
                  value={
                    state.selections[selectionKey(weaponFatePool, weaponFatePool.fate!.rarity)] ||
                    weaponFateRule.upItemIds[0]
                  }
                  onChange={(e) =>
                    store.setPoolSelectionFor(weaponFatePool.id, weaponFatePool.fate!.rarity, e.target.value)
                  }
                >
                  {weaponFateRule.upItemIds.map((id) => (
                    <option key={id} value={id}>
                      {pack.items.find((i) => i.id === id)?.name || id}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="segmented compact">
              <button
                type="button"
                className={!useCurrentState ? 'active' : ''}
                onClick={() => setUseCurrentState(false)}
              >
                从零开始
              </button>
              <button
                type="button"
                className={useCurrentState ? 'active' : ''}
                onClick={() => setUseCurrentState(true)}
              >
                同步抽卡台进度
              </button>
            </div>
            <button type="button" className="button ghost tiny" onClick={() => setShowStateEditor(true)}>
              <Pencil size={12} /> 自定义起点
            </button>
          </div>
        </div>

        {consumedWarnings.length > 0 && (
          <div className="planner-state-warning" role="alert">
            <AlertTriangle size={16} />
            <div className="planner-warning-text">
              <strong>注意：正在按你抽卡台的「已出金后」状态测算</strong>
              <span>{consumedWarnings.join(' ')}</span>
            </div>
            <button type="button" className="button secondary tiny" onClick={() => setUseCurrentState(false)}>
              切回从零开始
            </button>
          </div>
        )}

        <div className={`planner-verdict-box ${verdictTone}`}>
          <div className="verdict-main-row">
            <div className="verdict-left">
              <span className="verdict-target-label">
                {result?.targetLabel || '正在计算…'}
                {running && <em className="updating-pill">更新中 {Math.round(progress * 100)}%</em>}
              </span>
              <div className="verdict-big-line">
                手头 <strong>{budgetQuery}</strong> {unitLabel}，达成概率
                <span className="verdict-prob">{result ? percent(budgetSuccessRate, 1) : '…'}</span>
              </div>
              <p className="verdict-advice">
                {!result ? (
                  '正在按真实卡池保底规则计算 10,000 次抽卡分布…'
                ) : budgetSuccessRate >= 0.9999 ? (
                  <>
                    <CheckCircle2 size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    已触达本池保底上限，必得目标！
                  </>
                ) : p90 && budgetQuery < p90 ? (
                  <>
                    距离 90% 稳妥线还差约 <strong>{p90 - budgetQuery}</strong> {unitLabel}
                    （约 {integer((p90 - budgetQuery) * perUnitCost)} {pricingCurrency?.name || ''}）
                  </>
                ) : p90 ? (
                  <>
                    <CheckCircle2 size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
                    已达到或超过 90% 稳妥线，预算非常充裕！
                  </>
                ) : (
                  <>当前上限（{result.maxPulls} {unitLabel}）内有 {percent(result.achievedRate, 1)} 达成目标</>
                )}
              </p>
            </div>

            <div className="verdict-budget-input">
              <label>
                <span>我的预算 ({unitLabel})</span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(sliderMax, 4000)}
                  aria-label="我的预算抽数"
                  value={budgetQuery}
                  onChange={(e) =>
                    setBudgetQuery(Math.max(1, Math.min(4000, Number(e.target.value) || 1)))
                  }
                />
              </label>
              <small className="muted">
                ≈ {integer(budgetQuery * perUnitCost)} {pricingCurrency?.name || ''}
              </small>
            </div>
          </div>

          <div className="verdict-slider-row">
            <input
              type="range"
              min={1}
              max={sliderMax}
              value={Math.min(sliderMax, budgetQuery)}
              aria-label="拖动调整手头抽数"
              onChange={(e) => setBudgetQuery(Number(e.target.value))}
            />
          </div>

          <div className="verdict-quick-chips">
            {walletEst && walletEst.totalUnits > 0 && (
              <button
                type="button"
                className={`chip ${budgetQuery === walletEst.totalUnits ? 'active-chip' : ''}`}
                onClick={() => setBudgetQuery(walletEst.totalUnits)}
              >
                我的库存（{walletEst.totalUnits} {unitLabel}）
              </button>
            )}
            {quickBudgetChips.map((n) => (
              <button
                type="button"
                key={n}
                className={`chip ${budgetQuery === n ? 'active-chip' : ''}`}
                onClick={() => setBudgetQuery(n)}
              >
                {n} {unitLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="human-quantile-grid">
          <div className="quantile-card">
            <span className="q-label">欧皇线（25% 玩家）</span>
            <strong>
              {p25 ?? '—'} <small>{p25 ? unitLabel : ''}</small>
            </strong>
            <small className="muted">运气较好时的参考抽数</small>
          </div>
          <div className="quantile-card">
            <span className="q-label">常见线（一半玩家）</span>
            <strong>
              {p50 ?? '—'} <small>{p50 ? unitLabel : ''}</small>
            </strong>
            <small className="muted">
              {p50 ? `约 ${integer(p50 * perUnitCost)} ${pricingCurrency?.name || ''}` : '—'}
            </small>
          </div>
          <div className="quantile-card highlight">
            <span className="q-label">稳妥线（90% 玩家）</span>
            <strong>
              {p90 ?? `>${result?.maxPulls ?? '—'}`} <small>{unitLabel}</small>
            </strong>
            <small className="muted">
              {p90 ? `建议备好 ${integer(p90 * perUnitCost)} ${pricingCurrency?.name || ''}` : '无硬大保底，尾部较长'}
            </small>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}
      </section>

      {/* L2 图表区 */}
      <section className="panel-card planner-chart-card">
        <div className="panel-title-row">
          <div className="segmented">
            <button
              type="button"
              className={subView === 'planner' ? 'active' : ''}
              onClick={() => setSubView('planner')}
            >
              <BarChart3 size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              目标抽数分布
            </button>
            <button
              type="button"
              className={subView === 'curve' ? 'active' : ''}
              onClick={() => setSubView('curve')}
            >
              <TrendingUp size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              {isGuaranteedUpCurve(pool) ? '下个限定出货曲线' : '下一金出货曲线（含歪）'}
            </button>
          </div>

          {subView === 'curve' && pityRarities.length > 1 && (
            <select value={curveRarity} onChange={(e) => setCurveRarity(Number(e.target.value))}>
              {pityRarities.map((r) => (
                <option key={r} value={r}>
                  {pool.rarityLabels[String(r)] || `${r}★`} 或以上
                </option>
              ))}
            </select>
          )}
        </div>

        {subView === 'planner' ? (
          result ? (
            <>
              <MonteCarloHistogram
                result={result}
                budgetUnits={budgetQuery}
                currencyName={pricingCurrency?.name || ''}
                onSelectBudget={(u) => setBudgetQuery(u)}
              />
              <div className="route-breakdown" style={{ marginTop: 10 }}>
                <span>
                  直接抽出 <strong>{percent(result.directFinishRate, 1)}</strong>
                </span>
                {result.freeFinishRate > 0 && (
                  <span>
                    靠加急免费十连 <strong>{percent(result.freeFinishRate, 1)}</strong>
                  </span>
                )}
                {result.sparkFinishRate > 0 && (
                  <span>
                    靠井兑换 <strong>{percent(result.sparkFinishRate, 1)}</strong>
                  </span>
                )}
                {result.milestoneFinishRate > 0 && (
                  <span>
                    靠里程碑赠送 <strong>{percent(result.milestoneFinishRate, 1)}</strong>
                  </span>
                )}
                <span className="muted">
                  样本 {integer(result.trials)} 次 · 均值 {result.meanAchievedPulls.toFixed(1)} {result.unitLabel} ·{' '}
                  {result.durationMs.toFixed(0)} ms
                </span>
              </div>
            </>
          ) : (
            <div className="loading-shell" style={{ minHeight: 220 }}>
              <div className="loading-spinner" />
              <span>正在生成抽数分布直方图…</span>
            </div>
          )
        ) : (
          <>
            <p className="muted small-text" style={{ marginBottom: 10 }}>
              精确计算距离下一次出「{curve.label}」{isGuaranteedUpCurve(pool) ? '' : '（不论是否歪）'}还需多少
              {curve.unitLabel || unitLabel}。
            </p>
            <div className="curve-kpi-grid">
              <div className="kpi-box">
                <span>下一{curve.unitLabel || unitLabel}出金率</span>
                <strong>{percent(nextRate, 2)}</strong>
                <small>当前垫刀 {curve.startCounter}</small>
              </div>
              <div className="kpi-box">
                <span>平均还需</span>
                <strong>
                  {curve.expectedFuturePulls.toFixed(1)}
                  <small> {curve.unitLabel || unitLabel}</small>
                </strong>
                <small>含软硬保底精确均值</small>
              </div>
              <div className="kpi-box">
                <span>一半玩家在此前出金</span>
                <strong>
                  {curve.quantiles.p50 ?? '—'}
                  <small> {curve.unitLabel || unitLabel}</small>
                </strong>
                <small>50% 累计线</small>
              </div>
              <div className="kpi-box highlight">
                <span>90% 玩家在此前出金</span>
                <strong>
                  {curve.quantiles.p90 ?? '—'}
                  <small> {curve.unitLabel || unitLabel}</small>
                </strong>
                <small>接近软保底峰值</small>
              </div>
            </div>
            <TierCurveChart
              curve={curve}
              softStartAt={
                pool.pityRules.find((r) => r.rarity === curveRarity)?.softStartAt ?? getPluginSoftStart(pool)
              }
            />
          </>
        )}
      </section>

      <AnalyticsDrawers
        pool={pool}
        state={state}
        result={result}
        running={running}
        isComboActive={isComboActive}
        trials={trials}
        seed={seed}
        autoSpark={autoSpark}
        autoMilestones={autoMilestones}
        autoUseFreePulls={autoUseFreePulls}
        onTrialsChange={setTrials}
        onSeedChange={setSeed}
        onAutoSparkChange={setAutoSpark}
        onAutoMilestonesChange={setAutoMilestones}
        onAutoUseFreePullsChange={setAutoUseFreePulls}
        onRunDeepLongRunCheck={runDeepLongRunCheck}
      />

      {showStateEditor && (
        <StateEditorModal
          pool={pool}
          state={state}
          pack={pack}
          onSave={(next) => {
            store.editStateSave(next);
            setUseCurrentState(true);
          }}
          onClose={() => setShowStateEditor(false)}
        />
      )}
    </div>
  );
}
