import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Download, History, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { BannerConfig, BannerPack, EngineState, ItemDef } from '../../engine/types';
import { downloadText } from '../../storage';
import { escapeCsv, integer, monogram, percent, rarityColor } from '../../utils/format';

export function SimulatorSidebar({
  pack,
  pool,
  state,
  itemMap,
  onClearCurrentPoolHistory,
  onResetCurrentCounters,
  onResetSession,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  itemMap: Map<string, ItemDef>;
  onClearCurrentPoolHistory: (alsoResetCounters: boolean) => void;
  onResetCurrentCounters: () => void;
  onResetSession: () => void;
}) {
  const [sideTab, setSideTab] = useState<'history' | 'owned'>('history');
  const [historyView, setHistoryView] = useState<'list' | 'timeline'>('list');
  const [poolOnlyHistory, setPoolOnlyHistory] = useState(true);
  const [historyRarity, setHistoryRarity] = useState<string>('all');

  const [codexQuery, setCodexQuery] = useState('');
  const [codexRarity, setCodexRarity] = useState<string>('all');
  const [codexOwnFilter, setCodexOwnFilter] = useState<'all' | 'owned' | 'unowned'>('all');

  const [clearMenuOpen, setClearMenuOpen] = useState(false);
  const [confirmFullReset, setConfirmFullReset] = useState(false);
  const clearMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setClearMenuOpen(false);
    setConfirmFullReset(false);
  }, [pack.id, pool.id]);

  useEffect(() => {
    if (!clearMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (clearMenuRef.current && !clearMenuRef.current.contains(e.target as Node)) {
        setClearMenuOpen(false);
        setConfirmFullReset(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setClearMenuOpen(false);
        setConfirmFullReset(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearMenuOpen]);

  const topRarityNum = useMemo(
    () => Math.max(...Object.keys(pool.baseRates).map(Number)),
    [pool.baseRates],
  );
  const topLabel = pool.rarityLabels[String(topRarityNum)] || `${topRarityNum}★`;
  const topHardLimit = useMemo(
    () => pool.pityRules.find((r) => r.rarity === topRarityNum)?.hardLimit ?? 90,
    [pool.pityRules, topRarityNum],
  );

  const currentPoolHistoryCount = useMemo(
    () => state.history.filter((p) => p.poolId === pool.id).length,
    [state.history, pool.id],
  );

  const history = useMemo(() => {
    return state.history
      .filter(
        (pull) =>
          (!poolOnlyHistory || pull.poolId === pool.id) &&
          (historyRarity === 'all' || String(pull.rarity) === historyRarity),
      )
      .slice(-150)
      .reverse();
  }, [state.history, pool.id, poolOnlyHistory, historyRarity]);

  const timelineData = useMemo(() => {
    const scopeHistory = state.history.filter(
      (p) => !p.isFreeBonus && (!poolOnlyHistory || p.poolId === pool.id),
    );
    const drops: Array<{
      seq: number;
      name: string;
      interval: number;
      isUp: boolean;
      usedGuarantee: boolean;
      rarity: number;
      poolName: string;
    }> = [];
    let pullsSinceLast = 0;
    for (const p of scopeHistory) {
      pullsSinceLast += 1;
      if (p.rarity === topRarityNum) {
        drops.push({
          seq: p.seq,
          name: p.name,
          interval: pullsSinceLast,
          isUp: p.isUp,
          usedGuarantee: p.usedGuarantee,
          rarity: p.rarity,
          poolName: pack.pools.find((pl) => pl.id === p.poolId)?.name || p.poolId,
        });
        pullsSinceLast = 0;
      }
    }
    const avg = drops.length ? drops.reduce((s, d) => s + d.interval, 0) / drops.length : 0;
    const nonGuar = drops.filter((d) => !d.usedGuarantee);
    const nonGuarWinRate = nonGuar.length ? nonGuar.filter((d) => d.isUp).length / nonGuar.length : 0;
    return {
      drops: drops.reverse().slice(0, 80),
      total: drops.length,
      avg,
      nonGuarCount: nonGuar.length,
      nonGuarWinRate,
    };
  }, [state.history, poolOnlyHistory, pool.id, topRarityNum, pack.pools]);

  const currentPoolSummary = useMemo(() => {
    const poolHistory = state.history.filter((p) => !p.isFreeBonus && p.poolId === pool.id);
    let since = 0;
    let totalGold = 0;
    let sumInterval = 0;
    let nonGuar = 0;
    let nonGuarUp = 0;
    for (const p of poolHistory) {
      since += 1;
      if (p.rarity === topRarityNum) {
        totalGold += 1;
        sumInterval += since;
        since = 0;
        if (!p.usedGuarantee) {
          nonGuar += 1;
          if (p.isUp) nonGuarUp += 1;
        }
      }
    }
    return {
      pulls: poolHistory.length,
      totalGold,
      avg: totalGold > 0 ? sumInterval / totalGold : 0,
      nonGuarWinRate: nonGuar > 0 ? nonGuarUp / nonGuar : null,
      hasGuaranteeChain: pool.featuredRules.some((r) => r.rarity === topRarityNum && r.guaranteeEnabled),
      uniqueOwned: pool.itemIds.filter((id) => (state.owned[id] || 0) > 0).length,
    };
  }, [state.history, state.owned, pool.id, pool.itemIds, pool.featuredRules, topRarityNum]);

  const filteredCodex = useMemo(() => {
    const q = codexQuery.trim().toLowerCase();
    return pool.itemIds
      .map((id) => itemMap.get(id))
      .filter((item): item is ItemDef => Boolean(item))
      .filter((item) => {
        if (codexRarity !== 'all' && String(item.rarity) !== codexRarity) return false;
        const ownedCount = state.owned[item.id] || 0;
        if (codexOwnFilter === 'owned' && ownedCount === 0) return false;
        if (codexOwnFilter === 'unowned' && ownedCount > 0) return false;
        if (q && !item.name.toLowerCase().includes(q) && !(item.subtitle || '').toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.rarity - a.rarity || (state.owned[b.id] || 0) - (state.owned[a.id] || 0));
  }, [pool.itemIds, itemMap, codexQuery, codexRarity, codexOwnFilter, state.owned]);

  const exportCsv = () => {
    const targetRows = poolOnlyHistory ? state.history.filter((p) => p.poolId === pool.id) : state.history;
    const header = ['序号', '卡池', '名称', '星级', '是否UP', '是否新获得', '当抽概率', '标签'];
    const lines = targetRows.map((pull) =>
      [
        pull.seq,
        pack.pools.find((p) => p.id === pull.poolId)?.name || pull.poolId,
        pull.name,
        pull.rarity,
        pull.isUp ? '是' : '否',
        pull.isNew ? '是' : '否',
        percent(pull.tierRate, 4),
        pull.tags.join(' / '),
      ]
        .map(escapeCsv)
        .join(','),
    );
    downloadText(
      `${pack.shortTitle}-${poolOnlyHistory ? pool.name : '全部'}-抽卡记录.csv`,
      `\uFEFF${[header.join(','), ...lines].join('\n')}`,
      'text/csv;charset=utf-8',
    );
  };

  return (
    <aside className="sim-sidebar">
      <section className="sidebar-panel panel-card">
        <div className="luck-summary-strip" aria-label="当前卡池战绩">
          <div>
            <strong>{integer(currentPoolSummary.pulls)}</strong>
            <span>本池抽数</span>
          </div>
          <div>
            <strong style={{ color: rarityColor(topRarityNum) }}>{currentPoolSummary.totalGold}</strong>
            <span>出金 ({topLabel})</span>
          </div>
          <div>
            <strong>{currentPoolSummary.avg ? currentPoolSummary.avg.toFixed(1) : '—'}</strong>
            <span>平均出金</span>
          </div>
          <div>
            <strong>
              {currentPoolSummary.nonGuarWinRate !== null ? percent(currentPoolSummary.nonGuarWinRate, 0) : '—'}
            </strong>
            <span>{currentPoolSummary.hasGuaranteeChain ? '不歪率' : 'UP 率'}</span>
          </div>
        </div>

        <div className="sidebar-tabs sidebar-tabs-2" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={sideTab === 'history'}
            className={sideTab === 'history' ? 'active' : ''}
            onClick={() => setSideTab('history')}
          >
            <History size={14} /> 抽卡记录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sideTab === 'owned'}
            className={sideTab === 'owned' ? 'active' : ''}
            onClick={() => setSideTab('owned')}
          >
            <Sparkles size={14} /> 卡池图鉴 ({currentPoolSummary.uniqueOwned}/{pool.itemIds.length})
          </button>
        </div>

        {sideTab === 'history' && (
          <div className="sidebar-body">
            <div className="history-toolbar">
              <div className="segmented compact">
                <button
                  type="button"
                  className={historyView === 'timeline' ? 'active' : ''}
                  onClick={() => setHistoryView('timeline')}
                >
                  出金线 ({timelineData.total})
                </button>
                <button
                  type="button"
                  className={historyView === 'list' ? 'active' : ''}
                  onClick={() => setHistoryView('list')}
                >
                  流水
                </button>
              </div>

              <div className="popover-anchor" ref={clearMenuRef}>
                <button
                  type="button"
                  className="button danger-ghost tiny clear-trigger-btn"
                  aria-expanded={clearMenuOpen}
                  aria-haspopup="menu"
                  onClick={() => {
                    setClearMenuOpen((v) => !v);
                    setConfirmFullReset(false);
                  }}
                >
                  <Trash2 size={12} /> 清空 <ChevronDown size={11} />
                </button>

                {clearMenuOpen && (
                  <div className="clear-menu-popover" role="menu" aria-label="清空与重置选项">
                    <button
                      type="button"
                      className="clear-menu-item primary-clear"
                      disabled={currentPoolHistoryCount === 0 && (state.poolPulls[pool.id] || 0) === 0}
                      onClick={() => {
                        onClearCurrentPoolHistory(true);
                        setClearMenuOpen(false);
                      }}
                    >
                      <strong>清空当前池记录 + 重置保底</strong>
                      <small>移除「{pool.name}」的 {currentPoolHistoryCount} 条记录并归零垫刀（可撤销）</small>
                    </button>

                    <button
                      type="button"
                      className="clear-menu-item"
                      disabled={currentPoolHistoryCount === 0}
                      onClick={() => {
                        onClearCurrentPoolHistory(false);
                        setClearMenuOpen(false);
                      }}
                    >
                      <strong>仅清空当前池记录（保留垫刀）</strong>
                      <small>保留当前垫刀、大保底与定轨状态</small>
                    </button>

                    <button
                      type="button"
                      className="clear-menu-item"
                      onClick={() => {
                        onResetCurrentCounters();
                        setClearMenuOpen(false);
                      }}
                    >
                      <strong>仅归零当前池保底（保留记录）</strong>
                      <small>保留历史流水，垫刀和大保底重置为 0</small>
                    </button>

                    <div className="clear-menu-divider" />

                    {confirmFullReset ? (
                      <div className="clear-menu-confirm">
                        <p>清空「{pack.gameShortName || pack.shortTitle}」所有卡池记录、图鉴与库存？（不可撤销）</p>
                        <div className="button-pair">
                          <button
                            type="button"
                            className="button danger tiny"
                            onClick={() => {
                              onResetSession();
                              setClearMenuOpen(false);
                              setConfirmFullReset(false);
                            }}
                          >
                            确认清空全部
                          </button>
                          <button
                            type="button"
                            className="button ghost tiny"
                            onClick={() => setConfirmFullReset(false)}
                          >
                            取消
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="clear-menu-item danger"
                        onClick={() => setConfirmFullReset(true)}
                      >
                        <strong>
                          <RotateCcw size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                          重置整个游戏存档
                        </strong>
                        <small>清空本游戏全部卡池进度与钱包</small>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="history-subfilter">
              <div className="segmented compact">
                <button
                  type="button"
                  className={poolOnlyHistory ? 'active' : ''}
                  onClick={() => setPoolOnlyHistory(true)}
                >
                  当前池
                </button>
                <button
                  type="button"
                  className={!poolOnlyHistory ? 'active' : ''}
                  onClick={() => setPoolOnlyHistory(false)}
                >
                  全部池
                </button>
              </div>
              {historyView === 'list' && (
                <select
                  aria-label="按星级筛选记录"
                  value={historyRarity}
                  onChange={(e) => setHistoryRarity(e.target.value)}
                >
                  <option value="all">全部星级</option>
                  {Object.keys(pool.rarityLabels)
                    .sort((a, b) => Number(b) - Number(a))
                    .map((r) => (
                      <option key={r} value={r}>
                        {pool.rarityLabels[r]}
                      </option>
                    ))}
                </select>
              )}
            </div>

            {historyView === 'list' ? (
              <div className="history-list">
                {history.map((pull) => (
                  <div className="history-row" key={pull.seq}>
                    <span
                      className="history-rarity-dot"
                      style={{
                        background: rarityColor(pull.rarity),
                        boxShadow: `0 0 10px ${rarityColor(pull.rarity)}66`,
                      }}
                    />
                    <div className="history-main">
                      <strong>{pull.name}</strong>
                      <small>
                        #{pull.seq}
                        {!poolOnlyHistory ? ` · ${pack.pools.find((p) => p.id === pull.poolId)?.name || pull.poolId}` : ''}
                      </small>
                    </div>
                    <div className="history-badges">
                      {pull.isUp && <em className="tag-up">UP</em>}
                      {pull.isHardPity && <em>保底</em>}
                      {pull.usedGuarantee && <em>大保</em>}
                      {pull.isNew && <em className="tag-new">新</em>}
                    </div>
                  </div>
                ))}
                {!history.length && <div className="empty-state">还没有抽卡记录，快去抽几发试试手气吧</div>}
              </div>
            ) : (
              <div className="timeline-list">
                {timelineData.drops.map((d) => {
                  const ratio = Math.min(100, (d.interval / Math.max(10, topHardLimit)) * 100);
                  const barColor = ratio <= 45 ? '#67e3ad' : ratio <= 78 ? '#f6c453' : '#ff7789';
                  return (
                    <div className="timeline-row" key={d.seq}>
                      <div className="timeline-row-head">
                        <strong>{d.name}</strong>
                        <div className="history-badges">
                          {d.isUp ? <em className="tag-up">UP</em> : <em className="tag-off">歪</em>}
                          {d.usedGuarantee && <em>大保</em>}
                          <em style={{ color: barColor }}>{d.interval} 抽</em>
                        </div>
                      </div>
                      <div className="timeline-bar-track">
                        <div className="timeline-bar-fill" style={{ width: `${ratio}%`, background: barColor }} />
                      </div>
                      {!poolOnlyHistory && (
                        <div className="timeline-row-meta">
                          <span>{d.poolName}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
                {!timelineData.drops.length && (
                  <div className="empty-state">还没有 {topLabel} 出货记录，试试点击「抽到出金」</div>
                )}
              </div>
            )}

            <div className="sidebar-footer-actions">
              <span className="muted small-text">
                {poolOnlyHistory ? `本池 ${currentPoolHistoryCount} 条` : `共 ${state.history.length} 条`}
              </span>
              <button
                type="button"
                className="button ghost tiny"
                disabled={!state.history.length}
                onClick={exportCsv}
              >
                <Download size={12} /> 导出 CSV
              </button>
            </div>
          </div>
        )}

        {sideTab === 'owned' && (
          <div className="sidebar-body">
            <div className="codex-progress-box">
              <div className="codex-progress-head">
                <span>本池收集进度</span>
                <strong>
                  {currentPoolSummary.uniqueOwned} / {pool.itemIds.length}（
                  {percent(currentPoolSummary.uniqueOwned / Math.max(1, pool.itemIds.length), 0)}）
                </strong>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${(currentPoolSummary.uniqueOwned / Math.max(1, pool.itemIds.length)) * 100}%`,
                    background: '#63d8ff',
                  }}
                />
              </div>
            </div>

            <div className="codex-filter-bar">
              <input
                type="search"
                placeholder="搜索角色 / 武器名称..."
                value={codexQuery}
                onChange={(e) => setCodexQuery(e.target.value)}
              />
              <div className="codex-filter-row">
                <select value={codexRarity} onChange={(e) => setCodexRarity(e.target.value)}>
                  <option value="all">全部星级</option>
                  {Object.keys(pool.rarityLabels)
                    .sort((a, b) => Number(b) - Number(a))
                    .map((r) => (
                      <option key={r} value={r}>
                        {pool.rarityLabels[r]}
                      </option>
                    ))}
                </select>
                <div className="segmented compact">
                  <button
                    type="button"
                    className={codexOwnFilter === 'all' ? 'active' : ''}
                    onClick={() => setCodexOwnFilter('all')}
                  >
                    全部
                  </button>
                  <button
                    type="button"
                    className={codexOwnFilter === 'owned' ? 'active' : ''}
                    onClick={() => setCodexOwnFilter('owned')}
                  >
                    已有
                  </button>
                  <button
                    type="button"
                    className={codexOwnFilter === 'unowned' ? 'active' : ''}
                    onClick={() => setCodexOwnFilter('unowned')}
                  >
                    未得
                  </button>
                </div>
              </div>
            </div>

            <div className="owned-list">
              {filteredCodex.map((item) => {
                const count = state.owned[item.id] || 0;
                const fitClass = item.imageFit && item.imageFit !== 'contain' ? `fit-${item.imageFit}` : '';
                return (
                  <div key={item.id} className={`owned-row ${count === 0 ? 'unowned' : ''}`}>
                    <span className="owned-stars" style={{ color: rarityColor(item.rarity) }}>
                      {item.rarity}★
                    </span>
                    <span className="owned-thumb">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt=""
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className={fitClass}
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : (
                        monogram(item.name).slice(0, 1)
                      )}
                    </span>
                    <span className="owned-name" title={item.name}>
                      {item.name}
                    </span>
                    <strong>{count ? `×${count}` : '未获得'}</strong>
                  </div>
                );
              })}
              {!filteredCodex.length && <div className="empty-state">没有匹配的图鉴条目</div>}
            </div>
          </div>
        )}
      </section>
    </aside>
  );
}
