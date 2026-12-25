import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, PackageOpen, Ticket } from 'lucide-react';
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
import { PullResultModal, SparkModal, StateEditorModal } from './Modals';
import { BannerHero } from './simulator/BannerHero';
import { GameLauncherBar } from './simulator/GameLauncherBar';
import { PityAndPluginPanel } from './simulator/PityAndPluginPanel';
import { PoolSwitcher } from './simulator/PoolSwitcher';
import { formatCostText, PullDock } from './simulator/PullDock';
import { SimulatorSidebar } from './simulator/SimulatorSidebar';

export function SimulatorView() {
  const store = useGachaStore();
  const { activePack: pack, currentPool: pool, state, prefs, selectedPoolId } = store;

  const [modalResults, setModalResults] = useState<PullResult[] | null>(null);
  const [lastOutcome, setLastOutcome] = useState<PullBatchOutcome | null>(null);
  const [showSpark, setShowSpark] = useState(false);
  const [showStateEditor, setShowStateEditor] = useState(false);
  const [flashKind, setFlashKind] = useState<'none' | 'gold' | 'purple'>('none');
  const flashTimer = useRef<number | null>(null);

  useEffect(() => {
    setLastOutcome(null);
    setModalResults(null);
    setShowSpark(false);
    setShowStateEditor(false);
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
    (count: number, mode: 'single' | 'ten' | 'smart') => {
      if (!pool || !state) return;
      const outcome = store.pull(count, mode);
      if (!outcome) return;
      setLastOutcome(outcome);
      if (outcome.completed > 0) {
        triggerFlash(outcome.results);
        if (prefs.autoOpenResults) setModalResults(outcome.results);
      } else {
        const closed = isPoolClosed(state, pool);
        store.notify(
          closed
            ? '当前卡池已关闭或达到抽取上限'
            : !prefs.freeMode
              ? '可用资源不足：可开启无限资源、自动补票或在右侧编辑测试货币'
              : '当前批量不符合该池限制（例如仅限十连/申领）',
        );
      }
      if (outcome.closedDuringBatch) {
        store.notify('本次抽取达成关池条件：该卡池已关闭。');
      }
    },
    [pool, state, store, prefs.autoOpenResults, prefs.freeMode, triggerFlash],
  );

  // 快捷键支持：1 单抽 / 0 十连 / Z 撤销（输入框内或弹窗打开时自动忽略）
  useEffect(() => {
    if (!pool || !state) return;
    const isBundle = (pool.itemsPerUnit || 1) > 1;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (modalResults || showSpark || showStateEditor) return;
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
  }, [pool, state, modalResults, showSpark, showStateEditor, handlePull, store]);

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

  const handleFreeBonusPull = (count: number) => {
    const out = store.pullFree(count);
    if (!out) return;
    setLastOutcome(out);
    if (out.completed > 0) {
      triggerFlash(out.results);
      setModalResults(out.results);
    } else {
      store.notify('当前没有可用的加急招募免费抽（满 30 抽等里程碑会自动发放）');
    }
  };

  return (
    <div className="simulator-view">
      <GameLauncherBar />

      <div className="sim-grid">
        <main className="sim-main">
          <PoolSwitcher
            pack={pack}
            state={state}
            selectedPoolId={selectedPoolId}
            onSelectPool={store.selectPool}
          />

          <BannerHero
            pack={pack}
            pool={pool}
            state={state}
            itemMap={itemMap}
            pityChipOverrides={pluginInspection.pityChipOverrides}
          />

          <PullDock
            pack={pack}
            pool={pool}
            state={state}
            prefs={prefs}
            flashKind={flashKind}
            onPull={handlePull}
            onPrefsChange={store.updatePrefs}
          />

          {freeCid && (
            <section className="free-bonus-strip">
              <div>
                <strong>
                  加急招募（免费赠送抽）可用：{freeCount} 次
                  {freeCount >= 10 ? `（可执行 ${Math.floor(freeCount / 10)} 次免费十连）` : ''}
                </strong>
                <p>
                  按基础概率抽取，保证每十连至少 1 件 5★+；不计入也不消耗 80 小保底、120 大保底与里程碑计数。
                </p>
              </div>
              <button className="button secondary" disabled={freeCount < 10} onClick={() => handleFreeBonusPull(10)}>
                立即十连加急招募（免费）
              </button>
            </section>
          )}

          <PityAndPluginPanel
            pool={pool}
            state={state}
            itemMap={itemMap}
            pluginMetrics={pluginInspection.metrics}
            pluginControls={pluginInspection.controls}
            pityChipOverrides={pluginInspection.pityChipOverrides}
            onSetSelection={store.setSelection}
            onSetRawSelection={store.setRawSelection}
          />

          {pool.spark && (
            <section className="spark-strip panel-card">
              <div className="spark-strip-icon">
                <Ticket size={20} />
              </div>
              <div className="spark-strip-body">
                <div className="spark-strip-title">
                  <strong>井票 / 交换所进度</strong>
                  <span>
                    {integer(getSparkPoints(state, pool))} 点
                    {pool.spark.scope === 'banner' ? '（仅当期池）' : '（共享组）'}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width: `${Math.min(100, (getSparkPoints(state, pool) / pool.spark.cost) * 100)}%`,
                      background: '#f6c453',
                    }}
                  />
                </div>
                <small>
                  基础兑换价 {pool.spark.cost} 点{pool.spark.targetCosts ? '（支持分档兑换价）' : ''} · 每抽 +
                  {pool.spark.pointsPerPull} 点
                </small>
              </div>
              <button className="button secondary" onClick={() => setShowSpark(true)}>
                打开交换所
              </button>
            </section>
          )}

          {(pool.milestones?.length ?? 0) > 0 && (
            <section className="milestone-list">
              {getMilestoneStatuses(pool, state).map((m) => (
                <div key={m.id} className={`milestone-card ${m.ready ? 'ready' : ''}`}>
                  <CheckCircle2 size={18} />
                  <div>
                    <strong>{m.label}</strong>
                    <span>
                      作用域累计 {m.scopePulls} / {m.at} {unitLabel}
                      {m.claimed ? ' · 已领取' : ''}
                    </span>
                    {!m.rewardItemId && m.rewardRarity !== undefined && (
                      <select
                        className="milestone-reward-select"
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
                    className="button secondary small"
                    disabled={!m.ready}
                    onClick={() => store.notify(store.claimPoolMilestone(m.id).message)}
                  >
                    {m.claimed ? '已领取' : m.ready ? '领取奖励' : `还差 ${Math.max(0, m.at - m.scopePulls)} 抽`}
                  </button>
                </div>
              ))}
            </section>
          )}

          {lastOutcome && (
            <section className="recent-batch panel-card">
              <div className="section-heading-inline">
                <div>
                  <h3>最近一批结果</h3>
                  <p>
                    本次实抽 {lastOutcome.completedUnits} {unitLabel}
                    {isBundlePool ? `（共 ${lastOutcome.completed} 件物品）` : ''}
                    {lastOutcome.partial ? `（请求 ${lastOutcome.requested} ${unitLabel}，部分完成）` : ''} ·{' '}
                    {prefs.freeMode ? '理论消耗（无限模式）' : '本批实付'}：
                    {formatCostText(lastOutcome.spent, pack)}
                  </p>
                </div>
                <button className="button ghost small" onClick={() => setModalResults(lastOutcome.results)}>
                  <PackageOpen size={14} /> 查看详情
                </button>
              </div>
              <div className="recent-strip">
                {lastOutcome.results.slice(-20).map((pull, i) => {
                  const item = itemMap.get(pull.itemId);
                  return item ? (
                    <ItemCard key={`${pull.seq}-${i}`} item={item} pull={pull} compact noAnim={prefs.skipAnimations} />
                  ) : null;
                })}
              </div>
            </section>
          )}

          <details className="notes-details panel-card">
            <summary>查看当前卡池规则说明与参数口径（{pool.notes.length} 条）</summary>
            <ul>
              {pool.notes.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </details>
        </main>

        <SimulatorSidebar
          pack={pack}
          pool={pool}
          state={state}
          freeMode={prefs.freeMode}
          itemMap={itemMap}
          onOpenSpark={() => setShowSpark(true)}
          onOpenStateEditor={() => setShowStateEditor(true)}
          onExchangeCurrency={store.exchange}
          onSetSeed={store.setSeed}
          onReplaceState={store.replaceState}
          onResetCurrentCounters={store.resetCurrentCounters}
          onResetSession={store.resetSession}
          notify={store.notify}
        />
      </div>

      {modalResults && (
        <PullResultModal
          results={modalResults}
          pack={pack}
          initialRevealed
          skipAnimations={prefs.skipAnimations}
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
    </div>
  );
}
