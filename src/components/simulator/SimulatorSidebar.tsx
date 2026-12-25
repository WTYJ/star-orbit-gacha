import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Coins,
  Download,
  History,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { carryGroupOf } from '../../engine/engine';
import type { BannerConfig, BannerPack, EngineState, ItemDef } from '../../engine/types';
import { downloadJson, downloadText, normalizeEngineState } from '../../storage';
import { escapeCsv, integer, monogram, percent, rarityColor } from '../../utils/format';

export function SimulatorSidebar({
  pack,
  pool,
  state,
  freeMode,
  itemMap,
  onOpenSpark,
  onOpenStateEditor,
  onExchangeCurrency,
  onSetSeed,
  onReplaceState,
  onResetCurrentCounters,
  onResetSession,
  notify,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  freeMode: boolean;
  itemMap: Map<string, ItemDef>;
  onOpenSpark: () => void;
  onOpenStateEditor: () => void;
  onExchangeCurrency: (ruleId: string, times: number) => { ok: boolean; message: string };
  onSetSeed: (seed: string) => void;
  onReplaceState: (next: EngineState) => void;
  onResetCurrentCounters: () => void;
  onResetSession: () => void;
  notify: (message: string) => void;
}) {
  const [sideTab, setSideTab] = useState<'history' | 'owned' | 'tools'>('history');
  const [historyView, setHistoryView] = useState<'list' | 'timeline'>('list');
  const [poolOnlyHistory, setPoolOnlyHistory] = useState(true);
  const [historyRarity, setHistoryRarity] = useState<string>('all');

  const [codexQuery, setCodexQuery] = useState('');
  const [codexRarity, setCodexRarity] = useState<string>('all');
  const [codexOwnFilter, setCodexOwnFilter] = useState<'all' | 'owned' | 'unowned'>('all');

  const [seedInput, setSeedInput] = useState(() => `seed-${Math.random().toString(36).slice(2, 8)}`);
  const [confirmReset, setConfirmReset] = useState<'counters' | 'session' | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const topRarityNum = useMemo(
    () => Math.max(...Object.keys(pool.baseRates).map(Number)),
    [pool.baseRates],
  );
  const topHardLimit = useMemo(
    () => pool.pityRules.find((r) => r.rarity === topRarityNum)?.hardLimit ?? 90,
    [pool.pityRules, topRarityNum],
  );

  const history = useMemo(() => {
    return state.history
      .filter(
        (pull) =>
          (!poolOnlyHistory || pull.poolId === pool.id) &&
          (historyRarity === 'all' || String(pull.rarity) === historyRarity),
      )
      .slice(-100)
      .reverse();
  }, [state.history, pool.id, poolOnlyHistory, historyRarity]);

  // 出金时间线：按出现顺序计算每次最高档出货间隔与 UP 胜率。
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
    const upCount = drops.filter((d) => d.isUp).length;
    const nonGuar = drops.filter((d) => !d.usedGuarantee);
    const nonGuarWinRate = nonGuar.length ? nonGuar.filter((d) => d.isUp).length / nonGuar.length : 0;
    return {
      drops: drops.reverse().slice(0, 60),
      total: drops.length,
      avg,
      upCount,
      nonGuarWinRate,
    };
  }, [state.history, poolOnlyHistory, pool.id, topRarityNum, pack.pools]);

  const poolStats = useMemo(() => {
    const topKey = String(topRarityNum);
    const dKey = `${carryGroupOf(pool)}::rarity:${topKey}`;
    const dist = state.distanceStats[dKey];
    return {
      topLabel: pool.rarityLabels[topKey] || `${topKey} 档`,
      avgDistance: dist && dist.count ? dist.total / dist.count : undefined,
      topRateInSession: (state.rarityCounts[topKey] || 0) / Math.max(1, state.totalPulls),
      uniqueOwned: pool.itemIds.filter((id) => (state.owned[id] || 0) > 0).length,
    };
  }, [pool, state, topRarityNum]);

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
    const header = ['全局序号', '卡池', '物品ID', '物品名称', '稀有度', '是否UP', '是否新获得', '获得前持有', '当抽该档概率', '标签'];
    const lines = state.history.map((pull) =>
      [
        pull.seq,
        pack.pools.find((p) => p.id === pull.poolId)?.name || pull.poolId,
        pull.itemId,
        pull.name,
        pull.rarity,
        pull.isUp ? '是' : '否',
        pull.isNew ? '是' : '否',
        pull.copyNumber - 1,
        percent(pull.tierRate, 4),
        pull.tags.join(' / '),
      ]
        .map(escapeCsv)
        .join(','),
    );
    downloadText(
      `${pack.shortTitle}-抽卡记录.csv`,
      `\uFEFF${[header.join(','), ...lines].join('\n')}`,
      'text/csv;charset=utf-8',
    );
  };

  return (
    <aside className="sim-sidebar">
      <section className="wallet-card panel-card">
        <div className="section-heading-inline">
          <h3>
            <Coins size={16} /> 测试钱包
          </h3>
          <span className="muted small-text">{freeMode ? '无限模式不扣款' : '按规则扣款'}</span>
        </div>
        <div className="wallet-grid">
          {pack.currencies.map((currency) => (
            <div className="wallet-item" key={currency.id} title={currency.description || currency.name}>
              <span className="wallet-symbol" style={{ color: currency.color }}>
                {currency.symbol}
              </span>
              <div>
                <strong>{integer(state.wallet[currency.id] || 0)}</strong>
                <small>{currency.name}</small>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="sidebar-panel panel-card">
        <div className="sidebar-tabs" role="tablist">
          <button className={sideTab === 'history' ? 'active' : ''} onClick={() => setSideTab('history')}>
            <History size={14} /> 记录
          </button>
          <button className={sideTab === 'owned' ? 'active' : ''} onClick={() => setSideTab('owned')}>
            <Sparkles size={14} /> 图鉴
          </button>
          <button className={sideTab === 'tools' ? 'active' : ''} onClick={() => setSideTab('tools')}>
            <ArrowLeftRight size={14} /> 工具
          </button>
        </div>

        {sideTab === 'history' && (
          <div className="sidebar-body">
            <div className="history-controls">
              <div className="segmented compact">
                <button className={historyView === 'list' ? 'active' : ''} onClick={() => setHistoryView('list')}>
                  流水
                </button>
                <button
                  className={historyView === 'timeline' ? 'active' : ''}
                  onClick={() => setHistoryView('timeline')}
                >
                  出金线 ({timelineData.total})
                </button>
              </div>
              <label className="checkbox-inline compact-label">
                <input
                  type="checkbox"
                  checked={poolOnlyHistory}
                  onChange={(e) => setPoolOnlyHistory(e.target.checked)}
                />
                当前池
              </label>
              {historyView === 'list' && (
                <select
                  aria-label="按稀有度筛选记录"
                  value={historyRarity}
                  onChange={(e) => setHistoryRarity(e.target.value)}
                >
                  <option value="all">全部档位</option>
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
                        #{pull.seq} · {pack.pools.find((p) => p.id === pull.poolId)?.name || pull.poolId}
                      </small>
                    </div>
                    <div className="history-badges">
                      {pull.isUp && <em className="tag-up">UP</em>}
                      {pull.isHardPity && <em>硬保</em>}
                      {pull.usedGuarantee && <em>大保</em>}
                      {pull.isNew && <em className="tag-new">新</em>}
                    </div>
                  </div>
                ))}
                {!history.length && <div className="empty-state">还没有符合条件的抽卡记录</div>}
              </div>
            ) : (
              <>
                <div className="timeline-summary">
                  <div>
                    <strong>{timelineData.total}</strong>
                    <span>{poolStats.topLabel} 总数</span>
                  </div>
                  <div>
                    <strong>{timelineData.avg ? timelineData.avg.toFixed(1) : '—'}</strong>
                    <span>平均间隔</span>
                  </div>
                  <div>
                    <strong>{timelineData.total ? percent(timelineData.nonGuarWinRate, 0) : '—'}</strong>
                    <span>小保底不歪率</span>
                  </div>
                </div>
                <div className="timeline-list">
                  {timelineData.drops.map((d) => {
                    const ratio = Math.min(100, (d.interval / Math.max(10, topHardLimit)) * 100);
                    const barColor =
                      ratio <= 45 ? '#67e3ad' : ratio <= 78 ? '#f6c453' : '#ff7789';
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
                        <div className="timeline-row-meta">
                          <span>#{d.seq}</span>
                          <span>{d.poolName}</span>
                        </div>
                      </div>
                    );
                  })}
                  {!timelineData.drops.length && (
                    <div className="empty-state">还没有 {poolStats.topLabel} 出货记录</div>
                  )}
                </div>
              </>
            )}

            <div className="sidebar-footer-actions">
              <span className="muted small-text">会话最多保留 3,000 条</span>
              <button className="button ghost small" disabled={!state.history.length} onClick={exportCsv}>
                <Download size={13} /> CSV
              </button>
            </div>
          </div>
        )}

        {sideTab === 'owned' && (
          <div className="sidebar-body">
            <div className="owned-summary">
              <div>
                <strong>{integer(state.totalPulls)}</strong>
                <span>本卡包总抽数</span>
              </div>
              <div>
                <strong>
                  {poolStats.uniqueOwned}/{pool.itemIds.length}
                </strong>
                <span>本池图鉴点亮</span>
              </div>
              <div>
                <strong>{percent(poolStats.topRateInSession, 1)}</strong>
                <span>{poolStats.topLabel} 实测占比</span>
              </div>
              <div>
                <strong>{poolStats.avgDistance ? poolStats.avgDistance.toFixed(1) : '—'}</strong>
                <span>同组平均出金间隔</span>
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
                  <button className={codexOwnFilter === 'all' ? 'active' : ''} onClick={() => setCodexOwnFilter('all')}>
                    全部
                  </button>
                  <button
                    className={codexOwnFilter === 'owned' ? 'active' : ''}
                    onClick={() => setCodexOwnFilter('owned')}
                  >
                    已有
                  </button>
                  <button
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

        {sideTab === 'tools' && (
          <div className="sidebar-body tools-stack">
            <div className="tool-section">
              <h4>资源兑换</h4>
              {pack.exchangeRules.length ? (
                pack.exchangeRules.map((rule) => (
                  <div className="exchange-row" key={rule.id}>
                    <span>{rule.label}</span>
                    <div>
                      <button
                        className="button ghost tiny"
                        onClick={() => {
                          const r = onExchangeCurrency(rule.id, 1);
                          notify(r.message);
                        }}
                      >
                        ×1
                      </button>
                      <button
                        className="button ghost tiny"
                        onClick={() => {
                          const r = onExchangeCurrency(rule.id, 10);
                          notify(r.message);
                        }}
                      >
                        ×10
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="muted small-text">该卡包直接消耗基础货币，无需换票。</p>
              )}
              {pool.spark && (
                <button className="button secondary small full-width" onClick={onOpenSpark}>
                  打开井票交换所
                </button>
              )}
              <button className="button ghost small full-width" onClick={onOpenStateEditor}>
                编辑垫刀 / 大保底 / 插件进度 / 货币
              </button>
            </div>

            <div className="tool-section">
              <h4>可复现随机种子</h4>
              <div className="seed-row">
                <input
                  value={seedInput}
                  onChange={(e) => setSeedInput(e.target.value)}
                  placeholder="输入任意种子文本"
                />
                <button
                  className="button ghost small"
                  onClick={() => {
                    onSetSeed(seedInput);
                    notify(`已应用随机种子：${seedInput}`);
                  }}
                >
                  应用
                </button>
              </div>
            </div>

            <div className="tool-section">
              <h4>存档管理</h4>
              <div className="button-pair">
                <button
                  className="button ghost small"
                  onClick={() => downloadJson(`${pack.id}-session.json`, { packId: pack.id, state })}
                >
                  <Download size={13} /> 导出存档
                </button>
                <button className="button ghost small" onClick={() => fileRef.current?.click()}>
                  <Upload size={13} /> 导入存档
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const parsed = JSON.parse(await file.text());
                    onReplaceState(normalizeEngineState(parsed.state ?? parsed, pack));
                    notify('存档已导入当前卡包');
                  } catch {
                    notify('存档文件不是有效的 JSON');
                  }
                  e.target.value = '';
                }}
              />
            </div>

            <div className="tool-section">
              <h4>重置</h4>
              {confirmReset ? (
                <div className="reset-confirm">
                  <p>
                    确认
                    {confirmReset === 'session'
                      ? '清空本卡包全部抽数、图鉴和钱包进度（不可撤销）'
                      : '仅清空当前池相关的垫刀、UP 保底、命定值与专属插件计数'}
                    ？
                  </p>
                  <div className="button-pair">
                    <button
                      className="button danger small"
                      onClick={() => {
                        if (confirmReset === 'session') onResetSession();
                        else onResetCurrentCounters();
                        setConfirmReset(null);
                      }}
                    >
                      确认执行
                    </button>
                    <button className="button ghost small" onClick={() => setConfirmReset(null)}>
                      取消
                    </button>
                  </div>
                </div>
              ) : (
                <div className="stack-buttons">
                  <button className="button ghost small" onClick={() => setConfirmReset('counters')}>
                    重置当前池计数状态
                  </button>
                  <button className="button danger-ghost small" onClick={() => setConfirmReset('session')}>
                    <RotateCcw size={13} /> 重置整个卡包存档
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </aside>
  );
}
