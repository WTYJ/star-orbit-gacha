import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Gift, PackageOpen, Ticket } from 'lucide-react';
import {
  freeBonusCurrencyId,
  getFreeBonusCount,
  getMilestoneStatuses,
  getSparkPoints,
  isPoolClosed,
  milestoneCandidates,
  milestoneSelectionKey,
} from '../engine/engine';
import { inspectPoolPlugins } from '../engine/plugins';
import type { PullBatchOutcome, PullResult } from '../engine/types';
import { useGachaStore } from '../state/GachaStore';
import { integer } from '../utils/format';
import { ItemCard } from './ItemCard';
import { PluginConfigModal, PoolInfoModal, PullResultModal, SparkModal, StateEditorModal } from './Modals';
import { BannerHero } from './simulator/BannerHero';
import { PityHudBar } from './simulator/PityHudBar';
import { PoolSwitcher } from './simulator/PoolSwitcher';
import { formatCostText, PullDock } from './simulator/PullDock';
import { SimulatorSidebar } from './simulator/SimulatorSidebar';

export function SimulatorView({
  mobilePane = 'stage',
}: {
  mobilePane?: 'stage' | 'records';
  onMobilePaneChange?: (next: 'stage' | 'records') => void;
}) {
  const store = useGachaStore();
  const { activePack: pack, currentPool: pool, state, prefs, selectedPoolId } = store;

  const [modalResults, setModalResults] = useState<PullResult[] | null>(null);
  const [lastOutcome, setLastOutcome] = useState<PullBatchOutcome | null>(null);
  const [showSpark, setShowSpark] = useState(false);
  const [showStateEditor, setShowStateEditor] = useState(false);
  const [showPoolInfo, setShowPoolInfo] = useState(false);
  const [showPluginConfig, setShowPluginConfig] = useState(false);
  const [flashKind, setFlashKind] = useState<'none' | 'gold' | 'purple'>('none');
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    setLastOutcome(null);
    setModalResults(null);
    setShowSpark(false);
    setShowStateEditor(false);
    setShowPoolInfo(false);
    setShowPluginConfig(false);
  }, [pack?.id, pool?.id]);

  useEffect(() => {
    return () => {
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    };
  }, []);

  const itemMap = useMemo(
    () => new Map((pack?.items || []).map((i) => [i.id, i])),
    [pack],
  );

  const pluginInspection = useMemo(() => {
    if (!pack || !pool || !state) {
      return { metrics: [], controls: [], editableFields: [], pityChipOverrides: {} };
    }
    return inspectPoolPlugins(pack, pool, state, itemMap);
  }, [pack, pool, state, itemMap]);

  const triggerFlash = useCallback(
    (results: PullResult[]) => {
      if (prefs.skipAnimations || !results.length) return;
      const peak = Math.max(...results.map((r) => r.rarity));
      const kind = peak >= 5 ? 'gold' : peak >= 4 ? 'purple' : 'none';
      if (kind === 'none') return;
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      setFlashKind('none');
      window.requestAnimationFrame(() => {
        setFlashKind(kind);
        flashTimer.current = window.setTimeout(() => setFlashKind('none'), 800);
      });
    },
    [prefs.skipAnimations],
  );

  const handlePull = useCallback(
    (count: number, mode: 'single' | 'ten' | 'smart', forceModal = false) => {
      if (!pool || !state) return;
      const outcome = store.pull(count, mode);
      if (!outcome) return;
      setLastOutcome(outcome);
      if (outcome.completed > 0) {
        triggerFlash(outcome.results);
        if (prefs.autoOpenResults || forceModal) setModalResults(outcome.results);
      } else {
        const closed = isPoolClosed(state, pool);
        store.notify(
          closed
            ? '当前卡池已关闭或达到抽取上限'
            : !prefs.freeMode
              ? '可用库存不足：点顶栏钱包可补充抽数或切回无限抽'
              : '当前操作不符合该卡池限制',
        );
      }
      if (outcome.closedDuringBatch) {
        store.notify('达成关池条件，该新手/限次卡池已关闭');
      }
    },
    [pool, state, store, prefs.autoOpenResults, prefs.freeMode, triggerFlash],
  );

  const handlePullUntil = useCallback(
    (goal: 'topRarity' | 'up', forceModal = false) => {
      if (!pool || !state) return;
      const outcome = store.pullUntilTarget(goal);
      if (!outcome) return;
      setLastOutcome(outcome);
      if (outcome.completed > 0) {
        triggerFlash(outcome.results);
        if (prefs.autoOpenResults || forceModal) setModalResults(outcome.results);
        const unitLabel = pool.unitLabel || '抽';
        if (outcome.targetHit) {
          store.notify(
            goal === 'up'
              ? `共消耗 ${outcome.completedUnits} ${unitLabel}，成功抽中当期 UP！`
              : `共消耗 ${outcome.completedUnits} ${unitLabel}，出金啦！`,
          );
        } else {
          store.notify(
            `已连抽 ${outcome.completedUnits} ${unitLabel}，因库存不足或达到上限提前停止`,
          );
        }
      } else {
        store.notify(
          isPoolClosed(state, pool)
            ? '当前卡池已关闭'
            : '库存不足：点顶栏钱包可补充抽数或切回无限抽',
        );
      }
    },
    [pool, state, store, prefs.autoOpenResults, triggerFlash],
  );

  // 快捷键支持：1 单抽 / 0 十连 / Z 撤销（输入框内或非抽卡结果弹窗打开时自动忽略）
  useEffect(() => {
    if (!pool || !state) return;
    const isBundle = (pool.itemsPerUnit || 1) > 1;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (modalResults || showSpark || showStateEditor || showPoolInfo || showPluginConfig) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === '1' && !isBundle) {
        e.preventDefault();
        handlePull(1, 'single');
      } else if (e.key === '0') {
        e.preventDefault();
        handlePull(isBundle ? 1 : 10, 'ten');
      } else if ((e.key === 'z' || e.key === 'Z') && store.canUndo) {
        e.preventDefault();
        store.undo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pool, state, modalResults, showSpark, showStateEditor, showPoolInfo, showPluginConfig, handlePull, store]);

  if (!pack || !pool || !state) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <span>正在载入卡包规则与物品目录…</span>
      </div>
    );
  }

  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const unitLabel = pool.unitLabel || '抽';
  const isBundlePool = itemsPerUnit > 1;
  const freeCid = freeBonusCurrencyId(pool);
  const freeCount = getFreeBonusCount(state, pool);
  const milestones = getMilestoneStatuses(pool, state);
  const hasEventStrip = Boolean(freeCid || pool.spark || milestones.length > 0);

  const handleFreeBonusPull = (count: number) => {
    const out = store.pullFree(count);
    if (!out) return;
    setLastOutcome(out);
    if (out.completed > 0) {
      triggerFlash(out.results);
      setModalResults(out.results);
    } else {
      store.notify('当前暂无可用的加急免费十连（满 30 抽等里程碑会自动发放）');
    }
  };

  return (
    <div className={`simulator-view mobile-pane-${mobilePane}`}>
      <div className="sim-grid">
        <main className="sim-main">
          <PoolSwitcher
            pack={pack}
            state={state}
            selectedPoolId={selectedPoolId}
            onSelectPool={store.selectPool}
          />

          <div className="gacha-stage panel-card" style={{ ['--accent' as string]: pool.accent }}>
            <BannerHero
              pack={pack}
              pool={pool}
              state={state}
              itemMap={itemMap}
              pityChipOverrides={pluginInspection.pityChipOverrides}
              pluginControls={pluginInspection.controls}
              onSetSelection={store.setSelection}
              onOpenPoolInfo={() => setShowPoolInfo(true)}
              onOpenPluginConfig={() => setShowPluginConfig(true)}
            />

            <PityHudBar
              pool={pool}
              state={state}
              pluginMetrics={pluginInspection.metrics}
              pluginEditableFields={pluginInspection.editableFields}
              onQuickSetPity={store.quickSetPity}
              onToggleGuarantee={store.toggleGuarantee}
              onQuickSetFatePoints={store.quickSetFatePoints}
              onSaveDraft={store.editStateSave}
              onOpenFullEditor={() => setShowStateEditor(true)}
            />

            <PullDock
              pack={pack}
              pool={pool}
              state={state}
              freeMode={prefs.freeMode}
              flashKind={flashKind}
              onPull={(n, m) => handlePull(n, m)}
              onPullUntil={(goal) => handlePullUntil(goal)}
            />
          </div>

          {hasEventStrip && (
            <section className="event-strip" aria-label="活动赠送与兑换">
              {freeCid && (
                <div className={`event-chip-card ${freeCount >= 10 ? 'ready' : ''}`}>
                  <Gift size={15} />
                  <div className="event-chip-text">
                    <strong>加急免费十连 · 可用 {Math.floor(freeCount / 10)} 次</strong>
                    <small>不计入也不消耗保底计数</small>
                  </div>
                  <button
                    type="button"
                    className="button secondary tiny"
                    disabled={freeCount < 10}
                    onClick={() => handleFreeBonusPull(10)}
                  >
                    立即免费抽
                  </button>
                </div>
              )}

              {pool.spark && (
                <div className={`event-chip-card ${getSparkPoints(state, pool) >= pool.spark.cost ? 'ready' : ''}`}>
                  <Ticket size={15} />
                  <div className="event-chip-text">
                    <strong>
                      井票 {integer(getSparkPoints(state, pool))} / {integer(pool.spark.cost)}
                    </strong>
                    <small>满额可直接兑换指定角色</small>
                  </div>
                  <button type="button" className="button secondary tiny" onClick={() => setShowSpark(true)}>
                    去兑换
                  </button>
                </div>
              )}

              {milestones.map((m) => (
                <div key={m.id} className={`event-chip-card ${m.ready ? 'ready' : ''}`}>
                  <CheckCircle2 size={15} />
                  <div className="event-chip-text">
                    <strong>{m.label}</strong>
                    <small>
                      进度 {m.scopePulls} / {m.at} {unitLabel}
                      {m.claimed ? ' · 已领取' : ''}
                    </small>
                    {!m.rewardItemId && m.rewardRarity !== undefined && !m.claimed && (
                      <select
                        className="milestone-reward-select"
                        aria-label="选择里程碑奖励"
                        value={
                          state.selections[milestoneSelectionKey(pool.id, m.id)] ||
                          milestoneCandidates(pack, pool, m.id)[0]?.id ||
                          ''
                        }
                        onChange={(e) => store.setRawSelection(milestoneSelectionKey(pool.id, m.id), e.target.value)}
                      >
                        {milestoneCandidates(pack, pool, m.id).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <button
                    type="button"
                    className="button secondary tiny"
                    disabled={!m.ready}
                    onClick={() => store.notify(store.claimPoolMilestone(m.id).message)}
                  >
                    {m.claimed ? '已领取' : m.ready ? '领取' : `差 ${Math.max(0, m.at - m.scopePulls)}`}
                  </button>
                </div>
              ))}
            </section>
          )}

          {lastOutcome && (
            <section className="recent-batch panel-card">
              <div className="section-heading-inline">
                <div>
                  <h3>最近一次结果</h3>
                  <p>
                    实抽 {lastOutcome.completedUnits} {unitLabel}
                    {isBundlePool ? `（共 ${lastOutcome.completed} 件）` : ''}
                    {!prefs.freeMode ? ` · 消耗 ${formatCostText(lastOutcome.spent, pack)}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setModalResults(lastOutcome.results)}
                >
                  <PackageOpen size={14} /> 查看大图
                </button>
              </div>
              <div className="recent-strip">
                {lastOutcome.results.slice(-20).map((pull, i) => {
                  const item = itemMap.get(pull.itemId);
                  return item ? (
                    <ItemCard
                      key={`${pull.seq}-${i}`}
                      item={item}
                      pull={pull}
                      compact
                      noAnim={prefs.skipAnimations}
                    />
                  ) : null;
                })}
              </div>
            </section>
          )}
        </main>

        <SimulatorSidebar
          pack={pack}
          pool={pool}
          state={state}
          itemMap={itemMap}
          onClearCurrentPoolHistory={store.clearCurrentPoolHistory}
          onResetCurrentCounters={store.resetCurrentCounters}
          onResetSession={store.resetSession}
        />
      </div>

      {modalResults && (
        <PullResultModal
          results={modalResults}
          pack={pack}
          pool={pool}
          state={state}
          blindMode={prefs.blindMode}
          showCardRates={prefs.showCardRates}
          skipAnimations={prefs.skipAnimations}
          onToggleBlindMode={(next) => store.updatePrefs({ blindMode: next })}
          onPullAgain={(count, mode) => handlePull(count, mode, true)}
          onPullUntil={(goal) => handlePullUntil(goal, true)}
          onClose={() => setModalResults(null)}
        />
      )}
      {showSpark && pool.spark && (
        <SparkModal
          pack={pack}
          pool={pool}
          state={state}
          onExchange={store.sparkExchange}
          onSettle={store.settleSpark}
          onClose={() => setShowSpark(false)}
        />
      )}
      {showStateEditor && (
        <StateEditorModal
          pool={pool}
          state={state}
          pack={pack}
          onSave={store.editStateSave}
          onClose={() => setShowStateEditor(false)}
        />
      )}
      {showPoolInfo && (
        <PoolInfoModal
          pack={pack}
          pool={pool}
          onOpenResearch={() => store.setTab('research')}
          onClose={() => setShowPoolInfo(false)}
        />
      )}
      {showPluginConfig && pluginInspection.controls.length > 0 && (
        <PluginConfigModal
          controls={pluginInspection.controls}
          onSetRawSelection={store.setRawSelection}
          onClose={() => setShowPluginConfig(false)}
        />
      )}
    </div>
  );
}
