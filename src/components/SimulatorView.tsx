import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Coins,
  Download,
  History,
  Info,
  PackageOpen,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Sparkles,
  Ticket,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  carryGroupOf,
  fateKey,
  freeBonusCurrencyId,
  getFreeBonusCount,
  getMilestoneStatuses,
  getSparkPoints,
  milestoneCandidates,
  milestoneSelectionKey,
  guaranteeKey,
  isPoolClosed,
  planOperations,
  remainingPoolPulls,
  resolveTierDetails,
  selectionKey,
} from '../engine/engine';
import type {
  BannerConfig,
  BannerPack,
  CurrencyMap,
  EngineState,
  PullBatchOutcome,
  PullResult,
} from '../engine/types';
import type { UserPrefs } from '../storage';
import { downloadJson, downloadText, normalizeEngineState } from '../storage';
import { escapeCsv, integer, percent, rarityColor } from '../utils/format';
import { BannerArt } from './BannerArt';
import { ItemCard } from './ItemCard';
import { PullResultModal, SparkModal, StateEditorModal } from './Modals';
import { getStarLinkSlots, starLinkSlotSelectionKey } from '../plugins/gameMechanics';

interface SimulatorViewProps {
  pack: BannerPack;
  pool: BannerConfig;
  selectedPoolId: string;
  state: EngineState;
  prefs: UserPrefs;
  canUndo: boolean;
  onUndo: () => void;
  onSelectPool: (poolId: string) => void;
  onChangePack: (packId: string) => void;
  allPacks: BannerPack[];
  onPrefsChange: (patch: Partial<UserPrefs>) => void;
  onPull: (count: number, mode: 'single' | 'ten' | 'smart') => PullBatchOutcome;
  onEditStateSave: (next: EngineState) => void;
  onResetSession: () => void;
  onResetCurrentCounters: () => void;
  onExchangeCurrency: (ruleId: string, times: number) => { ok: boolean; message: string };
  onExchangeSpark: (itemId: string) => { ok: boolean; message: string };
  onClaimMilestone: (milestoneId: string) => { ok: boolean; message: string };
  onSettleSpark: () => { ok: boolean; message: string };
  onSetSelection: (rarity: number, itemId: string) => void;
  onSetRawSelection: (key: string, value: string) => void;
  onPullFreeBonus: (count: number) => PullBatchOutcome;
  onSetSeed: (seed: string) => void;
  onReplaceState: (next: EngineState) => void;
  notify: (message: string) => void;
  onNavigate: (tab: 'analytics' | 'workshop' | 'research') => void;
}

function costText(cost: CurrencyMap, pack: BannerPack): string {
  const entries = Object.entries(cost).filter(([, v]) => v > 0);
  if (!entries.length) return '免费';
  return entries
    .map(([cid, amount]) => {
      const currency = pack.currencies.find((c) => c.id === cid);
      return `${currency?.symbol || ''}${integer(amount)} ${currency?.name || cid}`;
    })
    .join(' + ');
}

export function SimulatorView(props: SimulatorViewProps) {
  const {
    pack,
    pool,
    selectedPoolId,
    state,
    prefs,
    canUndo,
    onUndo,
    onSelectPool,
    onChangePack,
    allPacks,
    onPrefsChange,
    onPull,
  } = props;

  const [sideTab, setSideTab] = useState<'history' | 'owned' | 'tools'>('history');
  const [customCount, setCustomCount] = useState(90);
  const [customMode, setCustomMode] = useState<'smart' | 'single' | 'ten'>('smart');
  const [modalResults, setModalResults] = useState<PullResult[] | null>(null);
  const [lastOutcome, setLastOutcome] = useState<PullBatchOutcome | null>(null);
  const [showSpark, setShowSpark] = useState(false);
  const [showStateEditor, setShowStateEditor] = useState(false);
  const [poolOnlyHistory, setPoolOnlyHistory] = useState(true);
  const [historyRarity, setHistoryRarity] = useState<string>('all');
  const [confirmReset, setConfirmReset] = useState<string | null>(null);

  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const unitLabel = pool.unitLabel || '抽';
  const isBundlePool = itemsPerUnit > 1;
  const freeCid = freeBonusCurrencyId(pool);
  const freeCount = getFreeBonusCount(state, pool);

  useEffect(() => {
    setLastOutcome(null);
    setModalResults(null);
    setCustomCount(isBundlePool ? 10 : 90);
    setCustomMode('smart');
  }, [pack.id, pool.id, isBundlePool]);
  const [seedInput, setSeedInput] = useState(() => `seed-${Math.random().toString(36).slice(2, 8)}`);
  const fileRef = useRef<HTMLInputElement>(null);

  const itemMap = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack]);
  const closed = isPoolClosed(state, pool);
  const remaining = remainingPoolPulls(state, pool);
  const tierDetails = useMemo(() => resolveTierDetails(pool, state), [pool, state]);
  const planned = useMemo(
    () => planOperations(pool, state, customCount, customMode),
    [pool, state, customCount, customMode],
  );
  const nextSingle = planOperations(pool, state, 1, 'single')[0];
  const nextTen = planOperations(pool, state, 10, 'ten')[0];

  const heroFeaturedIds = useMemo(() => {
    const ids: string[] = [];
    for (const rule of [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)) {
      for (const id of rule.upItemIds) if (!ids.includes(id)) ids.push(id);
    }
    return ids.slice(0, 3);
  }, [pool]);

  const sharedPoolCount = pack.pools.filter(
    (p) => carryGroupOf(p) === carryGroupOf(pool) && pool.pityRules.length > 0,
  ).length;

  const handlePull = (count: number, mode: 'single' | 'ten' | 'smart') => {
    const outcome = onPull(count, mode);
    setLastOutcome(outcome);
    if (outcome.completed > 0 && prefs.autoOpenResults) {
      setModalResults(outcome.results);
    } else if (outcome.completed === 0) {
      props.notify(
        closed
          ? '当前卡池已关闭或达到抽取上限'
          : !prefs.freeMode
            ? '可用资源不足：可开启无限资源模式、自动兑换或在右侧补充测试资源'
            : '当前批量大小不符合该池限制（例如新手池仅限十连）',
      );
    }
    if (outcome.closedDuringBatch) props.notify('本次抽取达成关池条件：该卡池将在下一次操作前关闭。');
  };

  const history = useMemo(() => {
    return state.history
      .filter((pull) => (!poolOnlyHistory || pull.poolId === pool.id) && (historyRarity === 'all' || String(pull.rarity) === historyRarity))
      .slice(-80)
      .reverse();
  }, [state.history, pool.id, poolOnlyHistory, historyRarity]);

  const poolStats = useMemo(() => {
    const rarities = Object.keys(pool.baseRates).sort((a, b) => Number(b) - Number(a));
    const topRarity = rarities[0];
    const dKey = `${carryGroupOf(pool)}::rarity:${topRarity}`;
    const dist = state.distanceStats[dKey];
    return {
      topRarity,
      topLabel: pool.rarityLabels[topRarity] || `${topRarity} 档`,
      avgDistance: dist && dist.count ? dist.total / dist.count : undefined,
      topRateInSession: (state.rarityCounts[topRarity] || 0) / Math.max(1, state.totalPulls),
      uniqueOwned: pool.itemIds.filter((id) => (state.owned[id] || 0) > 0).length,
    };
  }, [pool, state]);

  const exportCsv = () => {
    const header = ['全局序号', '卡池', '物品ID', '物品名称', '稀有度', '是否UP', '是否新获得', '获得前持有', '当抽该档概率', '标签'];
    const lines = state.history.map((pull) => [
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
    ].map(escapeCsv).join(','));
    downloadText(`${pack.shortTitle}-抽卡记录.csv`, `\uFEFF${[header.join(','), ...lines].join('\n')}`, 'text/csv;charset=utf-8');
  };

  const gamePacksList = allPacks.filter((p) => p.kind === 'game');
  const handleFreeBonusPull = (count: number) => {
    const out = props.onPullFreeBonus(count);
    setLastOutcome(out);
    if (out.completed > 0) setModalResults(out.results);
    else props.notify('当前没有可用的加急招募免费抽（在特许/重构池抽满 30 抽等里程碑会自动发放）');
  };

  return (
    <div className="simulator-view">
      <section className="game-launcher">
        <div className="game-launcher-label">
          <strong>选择游戏（六款正式规则已内置）</strong>
          <span>每款游戏拥有独立的卡池结构、货币钱包与保底继承关系</span>
        </div>
        <div className="game-tiles">
          {gamePacksList.map((gp) => {
            const featuredPool = gp.pools.find((pl) => pl.id === gp.defaultPoolId) || gp.pools[0];
            const thumbId = featuredPool?.featuredRules[0]?.upItemIds[0] || featuredPool?.itemIds[0];
            const thumbItem = gp.items.find((i) => i.id === thumbId);
            return (
              <button
                key={gp.id}
                className={`game-tile ${gp.id === pack.id ? 'active' : ''}`}
                style={{ ['--game-color' as string]: gp.themeColor }}
                onClick={() => onChangePack(gp.id)}
                title={`${gp.title}：${gp.pools.length} 个卡池`}
              >
                <span className="game-tile-avatar">
                  {thumbItem?.imageUrl ? <img src={thumbItem.imageUrl} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = 'none'; }} /> : null}{(gp.gameShortName || gp.shortTitle).slice(0, 1)}
                </span>
                <span className="game-tile-text">
                  <strong>{gp.gameShortName || gp.shortTitle}</strong>
                  <small>{gp.pools.length} 个池 · {gp.id === pack.id ? '当前进行中' : '点击切换'}</small>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="pack-toolbar panel-card">
        <div className="pack-select-block">
          <span className="eyebrow">当前规则卡包</span>
          <select value={pack.id} onChange={(e) => onChangePack(e.target.value)} className="pack-select">
            {gamePacksList.length > 0 && (
              <optgroup label="六款正式游戏">
                {gamePacksList.map((p) => <option key={p.id} value={p.id}>{p.gameShortName || p.shortTitle}</option>)}
              </optgroup>
            )}
            <optgroup label="早期原创实验与机制参考模板（保留）">
              {allPacks.filter((p) => p.kind !== 'custom' && p.kind !== 'game').map((p) => (
                <option key={p.id} value={p.id}>{p.shortTitle}</option>
              ))}
            </optgroup>
            {allPacks.some((p) => p.kind === 'custom') && (
              <optgroup label="我的自定义卡包">
                {allPacks.filter((p) => p.kind === 'custom').map((p) => (
                  <option key={p.id} value={p.id}>{p.shortTitle}</option>
                ))}
              </optgroup>
            )}
          </select>
          <span className={`kind-badge kind-${pack.kind}`}>{pack.gameLabel}</span>
        </div>
        <div className="toolbar-controls">
          <label className={`mode-pill ${prefs.freeMode ? 'active' : ''}`} title="开启后不扣测试货币，仅统计理论消耗">
            <input type="checkbox" checked={prefs.freeMode} onChange={(e) => onPrefsChange({ freeMode: e.target.checked })} />
            无限资源
          </label>
          {!prefs.freeMode && (
            <label className="mode-pill" title="票券不足时按兑换规则自动用晶石补票">
              <input type="checkbox" checked={prefs.autoConvert} onChange={(e) => onPrefsChange({ autoConvert: e.target.checked })} />
              自动兑换
            </label>
          )}
          <button className="button ghost small" onClick={onUndo} disabled={!canUndo} title="撤销上一次抽卡或状态操作">
            <Undo2 size={15} /> 撤销
          </button>
          <button className="button ghost small" onClick={() => props.onNavigate('workshop')}>
            <Settings2 size={15} /> 改规则
          </button>
          <button className="button ghost small" onClick={() => props.onNavigate('analytics')}>
            <BookOpen size={15} /> 概率分析
          </button>
        </div>
      </section>

      <div className="assumption-banner">
        <Info size={16} />
        <div>
          <strong>口径说明：</strong>{pack.assumptionNote}
        </div>
        <button className="link-button" onClick={() => props.onNavigate('research')}>看调研来源 →</button>
      </div>

      <div className="sim-grid">
        <main className="sim-main">
          <nav className="pool-switcher" aria-label="切换卡池">
            {pack.pools.map((p) => {
              const pClosed = isPoolClosed(state, p);
              return (
                <button
                  key={p.id}
                  className={`pool-tab ${p.id === selectedPoolId ? 'active' : ''}`}
                  style={{ ['--pool-accent' as string]: p.accent }}
                  onClick={() => onSelectPool(p.id)}
                >
                  <span className="pool-tab-dot" />
                  <span>
                    <strong>{p.name}</strong>
                    <small>{pClosed ? '已关闭' : p.carryGroup ? `组：${p.carryGroup}` : '独立保底'}</small>
                  </span>
                </button>
              );
            })}
          </nav>

          <section className="banner-hero panel-card" style={{ ['--accent' as string]: pool.accent }}>
            <BannerArt accent={pool.accent} seedText={`${pool.id}-${pool.name}`} />
            <div className="hero-overlay" />
            <div className="hero-content">
              <div className="hero-badges">
                <span className="glass-badge">{pool.tagline || pool.subtitle}</span>
                {sharedPoolCount > 1 && pool.pityRules.length > 0 && (
                  <span className="glass-badge accent">与 {sharedPoolCount - 1} 个池共享部分保底</span>
                )}
                {closed && <span className="glass-badge danger">卡池已关闭</span>}
              </div>
              <h1>{pool.name}</h1>
              <p className="hero-subtitle">{pool.subtitle}</p>
              <div className="hero-feature-cards">
                {heroFeaturedIds.map((id) => {
                  const item = itemMap.get(id);
                  if (!item) return null;
                  const rule = pool.featuredRules.find((f) => f.upItemIds.includes(id));
                  const color = rarityColor(item.rarity);
                  return (
                    <div className="feature-sigil-card" key={id} style={{ ['--feature-color' as string]: color }}>
                      <div className="feature-rarity" style={{ color }}>{'★'.repeat(Math.min(item.rarity, 6))}</div>
                      {item.imageUrl ? (
                        <div className="feature-portrait"><img src={item.imageUrl} alt={item.name} loading="lazy" referrerPolicy="no-referrer" /></div>
                      ) : (
                        <div className="feature-monogram">{item.name.replace(/[「」]/g, '').slice(0, 2)}</div>
                      )}
                      <strong>{item.name}</strong>
                      <span>{item.categoryLabel || item.category} · {rule?.selectable ? '自选必得' : rule?.rarity === 5 && pool.plugins?.some((pl) => pl.id === 'hsr-star-link') ? '星缘相邀 50% 触发' : rule ? `${Math.round(rule.chance * 100)}% UP 组` : 'UP'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {(pool.fate || pool.featuredRules.some((f) => f.selectable)) && (
            <section className="selection-bar panel-card">
              {pool.featuredRules.filter((f) => f.selectable || pool.fate?.rarity === f.rarity).map((rule) => {
                const key = selectionKey(pool, rule.rarity);
                const currentSelection = state.selections[key] || rule.upItemIds[0];
                const fPoints = state.fatePoints[fateKey(pool, rule.rarity)] || 0;
                return (
                  <div className="fate-selector-row" key={rule.rarity}>
                    <div>
                      <strong>{pool.fate?.rarity === rule.rarity ? `定轨目标（命定值 ${fPoints} / ${pool.fate.maxPoints}）` : `${pool.rarityLabels[String(rule.rarity)]} 自选 UP 目标`}</strong>
                      <p>{pool.fate ? '更换定轨目标会立即清空当前命定值，命定值仅在本池实例生效。' : '新手自选池命中该档时必定获得所选目标。'}</p>
                    </div>
                    <select value={currentSelection} onChange={(e) => props.onSetSelection(rule.rarity, e.target.value)}>
                      {rule.upItemIds.map((id) => <option key={id} value={id}>{itemMap.get(id)?.name || id}</option>)}
                    </select>
                  </div>
                );
              })}
            </section>
          )}


          {pool.plugins?.some((pl) => pl.id === 'hsr-star-link' && pl.enabled !== false) && (() => {
            const entry = pool.plugins!.find((pl) => pl.id === 'hsr-star-link' && pl.enabled !== false)!;
            const groupKey = String(entry.options?.groupKey || 'hsr-starlink-main');
            const defaults = Array.isArray(entry.options?.selectedIds) ? (entry.options!.selectedIds as string[]) : [];
            const slots = getStarLinkSlots(state, groupKey, defaults);
            const upId = pool.featuredRules.find((f) => f.rarity === 5)?.upItemIds[0] || '';
            const candIds = pool.itemIds.filter((id) => itemMap.get(id)?.rarity === 5);
            const upInSlots = slots.filter((id) => id === upId).length;
            const upSlotCount = Math.min(8, 1 + upInSlots);
            const q = 0.5 + 0.5 * (upSlotCount / 8);
            const consUp = 0.016 / (2 - q);
            return (
              <section className="panel-card plugin-config-panel">
                <div className="starlink-head">
                  <h3>「星缘相邀」7 个自定义角色槽</h3>
                  <div className="starlink-stats">
                    <span>非必得综合 UP：{(q * 100).toFixed(2)}%</span>
                    <span>对应单 UP 综合率约：{(consUp * 100).toFixed(3)}%（官方默认公示 1.113%）</span>
                  </div>
                </div>
                <p className="field-hint">每抽中 5★ 时：50% 直接进入当期 UP 分支；50% 进入“下方 7 槽 + 当期 UP 槽”共 8 个等权槽位。若把当期 UP 选进 7 槽，UP 在 8 槽中占 2/8=25%。不管走哪个分支，拿到 UP 都会重置 5★ 计数与大保底。</p>
                <div className="starlink-slots">
                  {slots.map((sid, idx) => (
                    <div className="starlink-slot" key={idx}>
                      <label>自定义槽 #{idx + 1}{sid === upId ? '（当期 UP）' : ''}</label>
                      <select value={sid} onChange={(e) => props.onSetRawSelection(starLinkSlotSelectionKey(groupKey, idx), e.target.value)}>
                        {candIds.map((cid) => <option key={cid} value={cid}>{itemMap.get(cid)?.name || cid}</option>)}
                      </select>
                    </div>
                  ))}
                </div>
              </section>
            );
          })()}

          {pool.plugins?.some((pl) => pl.id === 'ef-arsenal' && pl.enabled !== false) && (() => {
            const upId = pool.featuredRules.find((f) => f.rarity === 6)?.upItemIds[0];
            const offSix = pool.itemIds.filter((id) => itemMap.get(id)?.rarity === 6 && id !== upId);
            const key = `ef-box::${pool.id}`;
            const cur = state.selections[key] || offSix[0] || '';
            return (
              <section className="panel-card special-select-row">
                <div>
                  <strong>补充武库箱自选目标（非 UP 6★ 武器）</strong>
                  <p>第 10 次申领送 1 箱，之后在非 18/34 倍数档（如 26 次）交替赠送时发放此自选武器；不影响保底计数。</p>
                </div>
                <select value={cur} onChange={(e) => props.onSetRawSelection(key, e.target.value)}>
                  {offSix.map((id) => <option key={id} value={id}>{itemMap.get(id)?.name || id}</option>)}
                </select>
              </section>
            );
          })()}

          {pool.plugins?.some((pl) => pl.id === 'ef-beginner-journey' && pl.enabled !== false) && (() => {
            const entry = pool.plugins!.find((pl) => pl.id === 'ef-beginner-journey' && pl.enabled !== false)!;
            const ids = Array.isArray(entry.options?.weaponItemIds) ? (entry.options!.weaponItemIds as string[]) : [];
            const key = `ef-journey::${pool.id}`;
            const cur = state.selections[key] || ids[0] || '';
            return (
              <section className="panel-card special-select-row">
                <div>
                  <strong>启程武器补给自选（满 40 抽赠送一把 6★ 武器）</strong>
                  <p>累计正常寻访满 40 次时自动发放所选武器到图鉴（免费赠送不计额外抽数）。</p>
                </div>
                <select value={cur} onChange={(e) => props.onSetRawSelection(key, e.target.value)}>
                  {ids.map((id) => <option key={id} value={id}>{itemMap.get(id)?.name || id}</option>)}
                </select>
              </section>
            );
          })()}

          <section className="pity-overview-grid">
            {tierDetails
              .filter((d) => pool.pityRules.some((r) => r.rarity === d.rarity))
              .map((detail) => {
                const featured = pool.featuredRules.find((f) => f.rarity === detail.rarity);
                const guaranteed = featured?.guaranteeEnabled && Boolean(state.guarantee[guaranteeKey(pool, featured)]);
                const progress = detail.hardLimit ? Math.min(100, (detail.pityCounter / detail.hardLimit) * 100) : 0;
                return (
                  <div className="pity-card panel-card" key={detail.rarity} style={{ ['--tier-color' as string]: rarityColor(detail.rarity) }}>
                    <div className="pity-card-head">
                      <span className="tier-chip" style={{ background: `${rarityColor(detail.rarity)}22`, color: rarityColor(detail.rarity) }}>
                        {pool.rarityLabels[String(detail.rarity)] || `${detail.rarity} 档`}
                      </span>
                      <span className={`guarantee-chip ${guaranteed ? 'guaranteed' : ''}`}>
                        <ShieldCheck size={13} />
                        {featured?.guaranteeEnabled
                          ? guaranteed
                            ? '下次出该档必为 UP'
                            : pool.plugins?.some((pl) => pl.id === 'hsr-star-link' && pl.enabled !== false && detail.rarity === Number(pl.options?.rarity || 5))
                              ? '50% 触发 · 非必得综合 56.25%'
                              : featured.includeUpInOffBranch
                                ? `非必得综合 UP ${(100 * (featured.chance + (1 - featured.chance) / Math.max(1, pool.itemIds.filter((id) => itemMap.get(id)?.rarity === detail.rarity).length))).toFixed(2)}%`
                                : `${(featured.chance * 100).toFixed(featured.chance === 1 ? 0 : 1)}% UP · 歪后必中`
                          : featured
                            ? featured.selectable ? '100% 自选指定目标' : `${(featured.chance * 100).toFixed(0)}% UP · 无歪后必中`
                            : '无定向 UP 规则'}
                      </span>
                    </div>
                    <div className="pity-numbers">
                      <strong>{detail.pityCounter}<small> 垫刀</small></strong>
                      <div>
                        <span>下一抽约 {percent(detail.marginalProbability, 2)}</span>
                        <small>{detail.hardLimit ? `至多第 ${detail.hardLimit} 抽必出${pool.rarityLabels[String(detail.rarity)] || ''}或以上` : '未设硬保底'}</small>
                      </div>
                    </div>
                    <div className="progress-track"><div className="progress-fill" style={{ width: `${progress}%`, background: rarityColor(detail.rarity) }} /></div>
                    <p className="pity-footnote">
                      基础 {percent(detail.baseRate, 2)}
                      {detail.softStartAt ? ` · 软保底假设第 ${detail.softStartAt} 抽起 +${percent(detail.softStep || 0, 1)}` : ' · 未配置软保底'}
                      {featured ? ` · ${featured.guaranteeScope === 'banner' ? 'UP状态仅本池' : 'UP状态按组共享'}` : ''}
                      {pool.firstTenFloor ? ` · 前 ${pool.firstTenFloor.withinPulls} 次内必出${pool.rarityLabels[String(pool.firstTenFloor.rarity)] || ''}+一次` : ''}
                    </p>
                  </div>
                );
              })}
          </section>

          {pool.spark && (
            <section className="spark-strip panel-card">
              <div className="spark-strip-icon"><Ticket size={22} /></div>
              <div className="spark-strip-body">
                <div className="spark-strip-title">
                  <strong>井票 / 交换所进度</strong>
                  <span>{integer(getSparkPoints(state, pool))} 点{pool.spark.scope === 'banner' ? '（仅当期池）' : '（共享组）'}</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${Math.min(100, (getSparkPoints(state, pool) / pool.spark.cost) * 100)}%`, background: '#f6c453' }} />
                </div>
                <small>基础兑换价 {pool.spark.cost} 点{pool.spark.targetCosts ? '，部分物品有不同兑换价' : ''} · 每抽 +{pool.spark.pointsPerPull} 点</small>
              </div>
              <button className="button secondary" onClick={() => setShowSpark(true)}>打开交换所</button>
            </section>
          )}

          {(pool.milestones?.length ?? 0) > 0 && (
            <section className="milestone-list">
              {getMilestoneStatuses(pool, state).map((m) => (
                <div key={m.id} className={`milestone-card ${m.ready ? 'ready' : ''}`}>
                  <CheckCircle2 size={19} />
                  <div>
                    <strong>{m.label}</strong>
                    <span>作用域累计 {m.scopePulls} / {m.at} {unitLabel}{m.claimed ? ' · 已领取' : ''}</span>
                    {!m.rewardItemId && m.rewardRarity !== undefined && (
                      <select
                        className="milestone-reward-select"
                        style={{ marginTop: 6, display: 'block' }}
                        value={state.selections[milestoneSelectionKey(pool.id, m.id)] || milestoneCandidates(pack, pool, m.id)[0]?.id || ''}
                        onChange={(e) => props.onSetRawSelection(milestoneSelectionKey(pool.id, m.id), e.target.value)}
                      >
                        {milestoneCandidates(pack, pool, m.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    )}
                  </div>
                  <button
                    className="button secondary small"
                    disabled={!m.ready}
                    onClick={() => {
                      const res = props.onClaimMilestone(m.id);
                      props.notify(res.message);
                    }}
                  >
                    {m.claimed ? '已领取' : m.ready ? '领取奖励' : `还差 ${Math.max(0, m.at - m.scopePulls)} 抽`}
                  </button>
                </div>
              ))}
            </section>
          )}

          {freeCid && (
            <section className="free-bonus-strip">
              <div>
                <strong>加急招募（免费赠送抽）可用：{freeCount} 次{freeCount >= 10 ? `（可执行 ${Math.floor(freeCount / 10)} 次免费十连）` : ''}</strong>
                <p>按基础概率抽取，保证每十连至少一件 5★+；不计入也不消耗 80 小保底、120 大保底进度与里程碑累计抽数——免费十连出了 UP 也照样保留 120 大保底！</p>
              </div>
              <button className="button secondary" disabled={freeCount < 10} onClick={() => handleFreeBonusPull(10)}>
                立即十连加急招募（免费）
              </button>
            </section>
          )}

          <section className="pull-dock panel-card" style={{ ['--accent' as string]: pool.accent }}>
            {pool.lifecycle?.allowedBatchSizes && (
              <div className="pull-restriction-note">
                {isBundlePool
                  ? `本池按“${unitLabel}”执行：每次 ${unitLabel} 产出 ${itemsPerUnit} 件物品`
                  : `本池仅允许批量：${pool.lifecycle.allowedBatchSizes.map((s) => (s === 10 ? '十连' : '单抽')).join('、')}`}
                {' · '}{pool.lifecycle.maxPulls !== undefined ? `上限 ${Math.floor(pool.lifecycle.maxPulls / itemsPerUnit)} ${unitLabel}` : '无次数上限'}
                {Number.isFinite(remaining) ? ` · 剩余 ${Math.floor(remaining / itemsPerUnit)} ${unitLabel}` : ''}
              </div>
            )}
            <div className="primary-pull-buttons">
              <button
                className="pull-button single"
                disabled={closed || isBundlePool || Boolean(pool.lifecycle?.allowedBatchSizes && !pool.lifecycle.allowedBatchSizes.includes(1))}
                onClick={() => handlePull(1, 'single')}
              >
                <span>{isBundlePool ? '不可单次申领' : '观测 1 次'}</span>
                <small>{isBundlePool ? '每次申领固定 10 件武器' : nextSingle ? costText(nextSingle.cost, pack) : '不可单抽'}</small>
              </button>
              <button
                className="pull-button ten"
                disabled={closed || remaining < 10 || Boolean(pool.lifecycle?.allowedBatchSizes && !pool.lifecycle.allowedBatchSizes.includes(10))}
                onClick={() => handlePull(isBundlePool ? 1 : 10, 'ten')}
              >
                <span>{isBundlePool ? '申领 1 次（10 件）' : '观测 10 次'}</span>
                <small>
                  {nextTen?.discounted ? `折扣价：${costText(nextTen.cost, pack)}` : nextTen ? costText(nextTen.cost, pack) : '不可执行'}
                </small>
              </button>
            </div>
            <div className="batch-custom-row">
              <div className="quick-chips">
                {(isBundlePool ? [5, 10, 20, 50] : [30, 60, 90, 100]).map((n) => (
                  <button key={n} className="chip" onClick={() => { setCustomCount(n); setCustomMode('smart'); }}>{n} {unitLabel}</button>
                ))}
              </div>
              <div className="batch-input-group">
                <input type="number" min={1} max={10000} value={customCount} onChange={(e) => setCustomCount(Math.max(1, Number(e.target.value) || 1))} />
                {isBundlePool ? (
                  <select value="smart" disabled title="申领池按次结算"><option value="smart">按申领次数</option></select>
                ) : (
                  <select value={customMode} onChange={(e) => setCustomMode(e.target.value as 'smart' | 'single' | 'ten')}>
                    <option value="smart">优先十连</option>
                    <option value="ten">仅按十连</option>
                    <option value="single">全部单抽</option>
                  </select>
                )}
                <button className="button primary" disabled={closed || !planned.length} onClick={() => handlePull(customCount, customMode)}>
                  连续抽取
                </button>
              </div>
            </div>
            <div className="batch-plan-foot">
              <span>
                {isBundlePool
                  ? `预计执行 ${planned.length} 次申领（共 ${planned.length * itemsPerUnit} 件武器）`
                  : `预计执行 ${planned.filter((o) => o.size === 10).length} 次十连 + ${planned.filter((o) => o.size === 1).length} 次单抽` + (planned.some((o) => o.discounted) ? `（含 ${planned.filter((o) => o.discounted).length} 次折扣十连）` : '')}
                ；逐件独立结算，中途出金会重置后续抽的概率。
              </span>
              <label className="checkbox-inline compact-label">
                <input type="checkbox" checked={prefs.autoOpenResults} onChange={(e) => onPrefsChange({ autoOpenResults: e.target.checked })} />
                自动弹出结果
              </label>
            </div>
          </section>

          {lastOutcome && (
            <section className="recent-batch panel-card">
              <div className="section-heading-inline">
                <div>
                  <h3>最近一批结果</h3>
                  <p>本次实抽 {lastOutcome.completedUnits ?? lastOutcome.completed} {unitLabel}{isBundlePool ? `（共 ${lastOutcome.completed} 件物品）` : ''}{lastOutcome.partial ? `（请求 ${lastOutcome.requested} ${unitLabel}，部分完成）` : ''} · {prefs.freeMode ? '理论消耗（免费模式未扣款）' : '钱包实际减少'}：{costText(lastOutcome.spent, pack) || '无'}</p>
                </div>
                <button className="button ghost small" onClick={() => setModalResults(lastOutcome.results)}><PackageOpen size={15} /> 查看详情</button>
              </div>
              <div className="recent-strip">
                {lastOutcome.results.slice(-20).map((pull, i) => {
                  const item = itemMap.get(pull.itemId);
                  return item ? <ItemCard key={`${pull.seq}-${i}`} item={item} pull={pull} compact /> : null;
                })}
              </div>
            </section>
          )}

          <details className="notes-details panel-card">
            <summary>查看当前卡包规则说明与参数口径</summary>
            <ul>{pool.notes.map((note, i) => <li key={i}>{note}</li>)}</ul>
          </details>
        </main>

        <aside className="sim-sidebar">
          <section className="wallet-card panel-card">
            <div className="section-heading-inline">
              <h3><Coins size={17} /> 测试钱包</h3>
              <span className="muted small-text">{prefs.freeMode ? '无限模式不扣款' : '按规则扣款'}</span>
            </div>
            <div className="wallet-grid">
              {pack.currencies.map((currency) => (
                <div className="wallet-item" key={currency.id} title={currency.description || currency.name}>
                  <span className="wallet-symbol" style={{ color: currency.color }}>{currency.symbol}</span>
                  <div>
                    <strong>{integer(state.wallet[currency.id] || 0)}</strong>
                    <small>{currency.name}</small>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="sidebar-panel panel-card">
            <div className="sidebar-tabs">
              <button className={sideTab === 'history' ? 'active' : ''} onClick={() => setSideTab('history')}><History size={15} />记录</button>
              <button className={sideTab === 'owned' ? 'active' : ''} onClick={() => setSideTab('owned')}><Sparkles size={15} />图鉴</button>
              <button className={sideTab === 'tools' ? 'active' : ''} onClick={() => setSideTab('tools')}><ArrowLeftRight size={15} />工具</button>
            </div>

            {sideTab === 'history' && (
              <div className="sidebar-body">
                <div className="history-controls">
                  <label className="checkbox-inline compact-label">
                    <input type="checkbox" checked={poolOnlyHistory} onChange={(e) => setPoolOnlyHistory(e.target.checked)} />仅当前池
                  </label>
                  <select value={historyRarity} onChange={(e) => setHistoryRarity(e.target.value)}>
                    <option value="all">全部稀有度</option>
                    {Object.keys(pool.rarityLabels).sort((a, b) => Number(b) - Number(a)).map((r) => (
                      <option key={r} value={r}>{pool.rarityLabels[r]}</option>
                    ))}
                  </select>
                </div>
                <div className="history-list">
                  {history.map((pull) => (
                    <div className="history-row" key={pull.seq}>
                      <span className="history-rarity-dot" style={{ background: rarityColor(pull.rarity), boxShadow: `0 0 10px ${rarityColor(pull.rarity)}66` }} />
                      <div className="history-main">
                        <strong>{pull.name}</strong>
                        <small>#{pull.seq} · {pack.pools.find((p) => p.id === pull.poolId)?.name || pull.poolId}</small>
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
                <div className="sidebar-footer-actions">
                  <span className="muted small-text">显示最近 80 条 · 会话最多保留 3000 条</span>
                  <button className="button ghost small" disabled={!state.history.length} onClick={exportCsv}><Download size={14} /> CSV</button>
                </div>
              </div>
            )}

            {sideTab === 'owned' && (
              <div className="sidebar-body">
                <div className="owned-summary">
                  <div><strong>{integer(state.totalPulls)}</strong><span>本卡包总抽数</span></div>
                  <div><strong>{poolStats.uniqueOwned}/{pool.itemIds.length}</strong><span>本池图鉴点亮</span></div>
                  <div><strong>{percent(poolStats.topRateInSession, 1)}</strong><span>{poolStats.topLabel} 实测占比</span></div>
                  <div><strong>{poolStats.avgDistance ? poolStats.avgDistance.toFixed(1) : '—'}</strong><span>同组平均出金间隔</span></div>
                </div>
                <div className="owned-list">
                  {pool.itemIds
                    .map((id) => itemMap.get(id))
                    .filter((item): item is NonNullable<typeof item> => Boolean(item))
                    .sort((a, b) => b.rarity - a.rarity || (state.owned[b.id] || 0) - (state.owned[a.id] || 0))
                    .map((item) => {
                      const count = state.owned[item.id] || 0;
                      return (
                        <div key={item.id} className={`owned-row ${count === 0 ? 'unowned' : ''}`}>
                          <span className="owned-stars" style={{ color: rarityColor(item.rarity) }}>{item.rarity}★</span>
                          <span>{item.name}</span>
                          <strong>{count ? `×${count}` : '未获得'}</strong>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {sideTab === 'tools' && (
              <div className="sidebar-body tools-stack">
                <div className="tool-section">
                  <h4>资源兑换</h4>
                  {pack.exchangeRules.length ? pack.exchangeRules.map((rule) => (
                    <div className="exchange-row" key={rule.id}>
                      <span>{rule.label}</span>
                      <div>
                        <button className="button ghost tiny" onClick={() => { const r = props.onExchangeCurrency(rule.id, 1); props.notify(r.message); }}>×1</button>
                        <button className="button ghost tiny" onClick={() => { const r = props.onExchangeCurrency(rule.id, 10); props.notify(r.message); }}>×10</button>
                      </div>
                    </div>
                  )) : <p className="muted small-text">该卡包直接消耗基础货币，无需换票。</p>}
                  {pool.spark && <button className="button secondary small full-width" onClick={() => setShowSpark(true)}>打开井票交换所</button>}
                  <button className="button ghost small full-width" onClick={() => setShowStateEditor(true)}>编辑垫刀 / 大保底 / 测试货币</button>
                </div>

                <div className="tool-section">
                  <h4>可复现随机种子</h4>
                  <div className="seed-row">
                    <input value={seedInput} onChange={(e) => setSeedInput(e.target.value)} placeholder="输入任意种子文本" />
                    <button className="button ghost small" onClick={() => { props.onSetSeed(seedInput); props.notify(`已应用随机种子：${seedInput}`); }}>应用</button>
                  </div>
                </div>

                <div className="tool-section">
                  <h4>存档管理</h4>
                  <div className="button-pair">
                    <button className="button ghost small" onClick={() => downloadJson(`${pack.id}-session.json`, { packId: pack.id, state })}>
                      <Download size={14} /> 导出存档
                    </button>
                    <button className="button ghost small" onClick={() => fileRef.current?.click()}>
                      <Upload size={14} /> 导入存档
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
                        props.onReplaceState(normalizeEngineState(parsed.state ?? parsed, pack));
                        props.notify('存档已导入当前卡包');
                      } catch {
                        props.notify('存档文件不是有效的 JSON');
                      }
                      e.target.value = '';
                    }}
                  />
                </div>

                <div className="tool-section danger-zone">
                  <h4>重置</h4>
                  {confirmReset ? (
                    <div className="reset-confirm">
                      <p>确认{confirmReset === 'session' ? '清空本卡包全部抽数、图鉴和钱包进度（不可撤销）' : '清空当前池相关的垫刀、UP 保底与命定值'}？</p>
                      <div className="button-pair">
                        <button className="button danger small" onClick={() => {
                          if (confirmReset === 'session') props.onResetSession();
                          else props.onResetCurrentCounters();
                          setConfirmReset(null);
                        }}>确认执行</button>
                        <button className="button ghost small" onClick={() => setConfirmReset(null)}>取消</button>
                      </div>
                    </div>
                  ) : (
                    <div className="stack-buttons">
                      <button className="button ghost small" onClick={() => setConfirmReset('counters')}>重置当前池计数状态</button>
                      <button className="button danger-ghost small" onClick={() => setConfirmReset('session')}><RotateCcw size={14} /> 重置整个卡包存档</button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </aside>
      </div>

      {modalResults && (
        <PullResultModal results={modalResults} pack={pack} initialRevealed onClose={() => setModalResults(null)} />
      )}
      {showSpark && pool.spark && (
        <SparkModal
          pack={pack}
          pool={pool}
          state={state}
          onExchange={props.onExchangeSpark}
          onSettle={props.onSettleSpark}
          onClose={() => setShowSpark(false)}
        />
      )}
      {showStateEditor && (
        <StateEditorModal
          pool={pool}
          state={state}
          pack={pack}
          onSave={props.onEditStateSave}
          onClose={() => setShowStateEditor(false)}
        />
      )}
    </div>
  );
}
