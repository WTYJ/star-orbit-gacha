import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Sparkles, X, Zap } from 'lucide-react';
import {
  estimateWalletUnits,
  fateKey,
  getSparkPoints,
  guaranteeKey,
  isPoolClosed,
  pityKey,
  planOperations,
  setSparkPoints,
  sparkCostFor,
} from '../engine/engine';
import { inspectPoolPlugins, type PluginControlGroup } from '../engine/plugins';
import type { BannerConfig, BannerPack, EngineState, ItemDef, PullResult } from '../engine/types';
import { integer, percent, rarityColor } from '../utils/format';
import { ItemCard } from './ItemCard';

let openModalCount = 0;
let savedBodyOverflow = '';

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function Modal({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    if (openModalCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;
    panelRef.current?.focus();

    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
        if (!focusables.length) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => {
      window.removeEventListener('keydown', handler);
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = savedBodyOverflow;
      }
      previousFocus?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section
        ref={panelRef}
        tabIndex={-1}
        className={`modal-panel ${wide ? 'modal-wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="关闭弹窗">
            <X size={16} />
          </button>
        </header>
        <div className="modal-content">{children}</div>
        {footer && <div className="modal-sticky-footer">{footer}</div>}
      </section>
    </div>
  );
}

export function PullResultModal({
  results,
  pack,
  pool,
  state,
  blindMode,
  showCardRates = false,
  skipAnimations = false,
  onToggleBlindMode,
  onPullAgain,
  onPullUntil,
  onClose,
}: {
  results: PullResult[];
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  blindMode: boolean;
  showCardRates?: boolean;
  skipAnimations?: boolean;
  onToggleBlindMode: (next: boolean) => void;
  onPullAgain?: (count: number, mode: 'single' | 'ten') => void;
  onPullUntil?: (goal: 'topRarity' | 'up') => void;
  onClose: () => void;
}) {
  const [revealedKeys, setRevealedKeys] = useState<Set<number>>(new Set());
  const [sortByRarity, setSortByRarity] = useState(true);
  const [filter, setFilter] = useState<'all' | 'up' | 'rare'>('all');
  const itemMap = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack]);

  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const isBundlePool = itemsPerUnit > 1;
  const actionLabel = pool.pullActionLabel || '抽取';
  const closed = isPoolClosed(state, pool);
  const nextSingle = useMemo(() => planOperations(pool, state, 1, 'single')[0], [pool, state]);
  const nextTen = useMemo(
    () => planOperations(pool, state, isBundlePool ? 1 : 10, 'ten')[0],
    [pool, state, isBundlePool],
  );
  const canSingle = !closed && !isBundlePool && Boolean(nextSingle);
  const canTen = !closed && Boolean(nextTen);

  useEffect(() => {
    setRevealedKeys(new Set());
    setFilter('all');
  }, [results]);

  // 结果弹窗内支持 1 单抽 / 0 十连直接连抽，不再强迫反复关闭再点按钮！
  useEffect(() => {
    if (!onPullAgain) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === '1' && canSingle) {
        e.preventDefault();
        onPullAgain(1, 'single');
      } else if (e.key === '0' && canTen) {
        e.preventDefault();
        onPullAgain(isBundlePool ? 1 : 10, 'ten');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onPullAgain, canSingle, canTen, isBundlePool]);

  const stats = useMemo(() => {
    const byRarity: Record<string, number> = {};
    let up = 0;
    let fresh = 0;
    let peakRarity = 0;
    const rewards: Record<string, number> = {};
    for (const pull of results) {
      byRarity[String(pull.rarity)] = (byRarity[String(pull.rarity)] || 0) + 1;
      if (pull.rarity > peakRarity) peakRarity = pull.rarity;
      if (pull.isUp) up += 1;
      if (pull.isNew) fresh += 1;
      for (const [cid, amount] of Object.entries(pull.rewards)) rewards[cid] = (rewards[cid] || 0) + amount;
    }
    return { byRarity, up, fresh, peakRarity, rewards };
  }, [results]);

  const topRarity = useMemo(() => Math.max(...Object.keys(pool.baseRates).map(Number)), [pool.baseRates]);
  const peakItems = useMemo(
    () => results.filter((r) => r.rarity === topRarity),
    [results, topRarity],
  );

  const entries = results
    .map((pull, index) => ({ pull, index, item: itemMap.get(pull.itemId) }))
    .filter(({ pull }) => (filter === 'up' ? pull.isUp : filter === 'rare' ? pull.rarity >= Math.max(4, topRarity - 1) : true))
    .sort((a, b) => (sortByRarity ? b.pull.rarity - a.pull.rarity || a.index - b.index : a.index - b.index));

  const title =
    results.length === 1
      ? `${actionLabel}结果`
      : results.length === 10
        ? '十连结果'
        : `${actionLabel}结果 · 共 ${results.length} 项`;

  const subtitleParts = [];
  if (stats.fresh > 0) subtitleParts.push(`新获得 ${stats.fresh}`);
  if (stats.up > 0) subtitleParts.push(`UP ${stats.up}`);
  if (!subtitleParts.length) subtitleParts.push(pool.name);

  return (
    <Modal
      wide
      title={title}
      subtitle={subtitleParts.join(' · ')}
      onClose={onClose}
      footer={
        <div className="result-modal-footer">
          <div className="result-modal-actions">
            {onPullAgain && canSingle && (
              <button
                type="button"
                className="button secondary"
                onClick={() => onPullAgain(1, 'single')}
              >
                再来 1 次 <kbd className="kbd-inline" aria-hidden="true">1</kbd>
              </button>
            )}
            {onPullAgain && (
              <button
                type="button"
                className="button primary"
                disabled={!canTen}
                onClick={() => onPullAgain(isBundlePool ? 1 : 10, 'ten')}
              >
                <Sparkles size={14} aria-hidden="true" />
                {isBundlePool ? `再来 1 次${actionLabel}` : '再来 10 次'}
                <kbd className="kbd-inline" aria-hidden="true">0</kbd>
              </button>
            )}
            {onPullUntil && (
              <button
                type="button"
                className="button ghost"
                disabled={closed}
                onClick={() => onPullUntil('topRarity')}
              >
                <Zap size={14} /> 抽到出金
              </button>
            )}
          </div>
          <button type="button" className="button ghost" onClick={onClose}>
            关闭
          </button>
        </div>
      }
    >
      {peakItems.length > 0 && (
        <div
          className="result-banner-glow"
          style={{ ['--peak-color' as string]: rarityColor(topRarity) }}
        >
          <strong>
            <Sparkles size={16} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            出金啦：{peakItems.map((p) => `${p.name}${p.isUp ? '（UP）' : ''}`).join('、')}
          </strong>
        </div>
      )}

      <div className="result-summary-bar">
        <div className="rarity-summary-pills">
          {Object.entries(stats.byRarity)
            .sort((a, b) => Number(b[0]) - Number(a[0]))
            .map(([r, count]) => (
              <span key={r} style={{ borderColor: rarityColor(Number(r)), color: rarityColor(Number(r)) }}>
                {pool.rarityLabels[r] || `${r}★`} × {count}
              </span>
            ))}
          {Object.entries(stats.rewards).map(([cid, amount]) => (
            <span key={cid} className="reward-pill">
              {pack.currencies.find((c) => c.id === cid)?.name || cid} +{integer(amount)}
            </span>
          ))}
        </div>
        {results.length > 1 && (
          <div className="segmented compact">
            <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
              全部
            </button>
            <button type="button" className={filter === 'up' ? 'active' : ''} onClick={() => setFilter('up')}>
              仅 UP
            </button>
            <button type="button" className={filter === 'rare' ? 'active' : ''} onClick={() => setFilter('rare')}>
              高星
            </button>
          </div>
        )}
      </div>

      <div className="result-toolbar">
        <label className="checkbox-inline compact-label">
          <input
            type="checkbox"
            checked={blindMode}
            onChange={(e) => {
              onToggleBlindMode(e.target.checked);
              setRevealedKeys(new Set());
            }}
          />
          盲抽翻牌
        </label>
        {results.length > 1 && (
          <label className="checkbox-inline compact-label">
            <input type="checkbox" checked={sortByRarity} onChange={(e) => setSortByRarity(e.target.checked)} />
            高星优先排序
          </label>
        )}
        {blindMode && (
          <button
            type="button"
            className="button ghost tiny"
            onClick={() => setRevealedKeys(new Set(results.map((_, i) => i)))}
          >
            全部翻开
          </button>
        )}
      </div>

      <div className="results-grid">
        {entries.map(({ pull, index, item }, orderIdx) => {
          const revealed = !blindMode || revealedKeys.has(index);
          if (!item) return null;
          const delay = skipAnimations || entries.length > 30 ? 0 : Math.min(orderIdx * 32, 320);
          if (blindMode && !revealed) {
            return (
              <button
                key={`${pull.seq}-${index}`}
                type="button"
                className="card-reveal-btn"
                aria-label={`翻开第 ${index + 1} 张卡牌`}
                onClick={() => setRevealedKeys((prev) => new Set(prev).add(index))}
              >
                <ItemCard item={item} pull={pull} revealed={false} noAnim={skipAnimations} showRates={showCardRates} />
              </button>
            );
          }
          return (
            <div key={`${pull.seq}-${index}`}>
              <ItemCard
                item={item}
                pull={pull}
                revealed={revealed}
                animDelayMs={delay}
                noAnim={skipAnimations}
                showRates={showCardRates}
              />
            </div>
          );
        })}
      </div>
      {!entries.length && <div className="empty-state">当前筛选条件下没有物品</div>}
    </Modal>
  );
}

export function SparkModal({
  pack,
  pool,
  state,
  onExchange,
  onSettle,
  onClose,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  onExchange: (itemId: string) => { ok: boolean; message: string };
  onSettle: () => { ok: boolean; message: string };
  onClose: () => void;
}) {
  const spark = pool.spark!;
  const [selectedId, setSelectedId] = useState(spark.targetItemIds[0]);
  const [confirmSettle, setConfirmSettle] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const itemMap = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack]);
  const points = getSparkPoints(state, pool);
  const price = sparkCostFor(pool, selectedId);

  return (
    <Modal
      title={`交换所 · ${pool.name}`}
      subtitle={spark.scope === 'banner' ? '兑换点数仅限当前卡池使用' : '兑换点数在同类型卡池内通用'}
      onClose={onClose}
    >
      <div className="spark-balance-banner">
        <div>
          <span>当前持有兑换点数</span>
          <strong>
            {integer(points)} <small>/ {integer(price)}</small>
          </strong>
        </div>
        <p>每抽 +{spark.pointsPerPull} 点</p>
      </div>
      <div className="spark-target-list">
        {spark.targetItemIds.map((id) => {
          const target: ItemDef | undefined = itemMap.get(id);
          if (!target) return null;
          const targetPrice = sparkCostFor(pool, id);
          return (
            <button
              type="button"
              key={id}
              className={`spark-target-row ${selectedId === id ? 'active' : ''}`}
              onClick={() => {
                setSelectedId(id);
                setFeedback(null);
              }}
            >
              <span className="spark-rarity" style={{ color: rarityColor(target.rarity) }}>
                {'★'.repeat(Math.min(target.rarity, 6))}
              </span>
              <span className="spark-target-name">
                <strong>{target.name}</strong>
                <small>
                  {target.categoryLabel || target.category} · {target.limited ? '限定' : '非限定'}
                </small>
              </span>
              <span className={`spark-price ${points >= targetPrice ? 'affordable' : ''}`}>
                {integer(targetPrice)} 点
              </span>
            </button>
          );
        })}
      </div>
      <div className="spark-actions">
        <button
          type="button"
          className="button primary"
          disabled={points < price}
          onClick={() => {
            const result = onExchange(selectedId);
            setFeedback(result.message);
          }}
        >
          立即兑换（消耗 {integer(price)} 点）
        </button>
        <span className="muted">已拥有 {state.owned[selectedId] || 0} 个 · 兑换不重置保底</span>
      </div>
      {spark.expiryConversion && (
        <div className="expiry-box">
          <div>
            <strong>卡池结束 · 过期点数结算</strong>
            <p>
              按 {spark.expiryConversion.ratio}:1 转为「
              {pack.currencies.find((c) => c.id === spark.expiryConversion!.currencyId)?.name}」。
            </p>
          </div>
          {confirmSettle ? (
            <div className="inline-actions">
              <button
                type="button"
                className="button danger small"
                onClick={() => {
                  setFeedback(onSettle().message);
                  setConfirmSettle(false);
                }}
              >
                确认结算
              </button>
              <button type="button" className="button ghost small" onClick={() => setConfirmSettle(false)}>
                取消
              </button>
            </div>
          ) : (
            <button type="button" className="button ghost small" disabled={points <= 0} onClick={() => setConfirmSettle(true)}>
              结算点数
            </button>
          )}
        </div>
      )}
      {feedback && <div className="inline-feedback">{feedback}</div>}
    </Modal>
  );
}

export function StateEditorModal({
  pool,
  state,
  pack,
  onSave,
  onClose,
}: {
  pool: BannerConfig;
  state: EngineState;
  pack: BannerPack;
  onSave: (next: EngineState) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<EngineState>(() => structuredClone(state));
  const pluginInspection = useMemo(() => inspectPoolPlugins(pack, pool, draft), [pack, pool, draft]);
  const walletEst = useMemo(() => estimateWalletUnits(pack, pool, draft), [pack, pool, draft]);
  const canClosePool = Boolean(pool.lifecycle?.maxPulls || pool.lifecycle?.closeOnRarity || draft.closedPools[pool.id]);

  return (
    <Modal
      title="编辑垫刀、保底与库存"
      subtitle={`当前卡池：${pool.name}（同类型共享保底的卡池会同步更新）`}
      onClose={onClose}
    >
      <div className="state-editor-grid">
        <section className="settings-card">
          <h3>已垫抽数</h3>
          {!pool.pityRules.length && (
            <p className="muted small-text">当前卡池使用专属申领保底，请在特殊机制栏修改。</p>
          )}
          {pool.pityRules.map((rule) => (
            <label className="form-row" key={rule.rarity}>
              <span>{pool.rarityLabels[String(rule.rarity)] || `${rule.rarity}★`} 已连续未出</span>
              <input
                type="number"
                min={0}
                max={rule.hardLimit ? rule.hardLimit - 1 : 9999}
                value={draft.pity[pityKey(pool, rule)] || 0}
                onChange={(e) => {
                  const max = rule.hardLimit ? rule.hardLimit - 1 : 9999;
                  const value = Math.max(0, Math.min(max, Math.floor(Number(e.target.value) || 0)));
                  setDraft({ ...draft, pity: { ...draft.pity, [pityKey(pool, rule)]: value } });
                }}
              />
            </label>
          ))}
          {pool.firstTenFloor && (
            <label className="switch-row">
              <div>
                <strong>前 {pool.firstTenFloor.withinPulls} 抽高星保底已完成</strong>
                <small>关闭后在本池前 {pool.firstTenFloor.withinPulls} 抽内可再次触发</small>
              </div>
              <input
                type="checkbox"
                checked={Boolean(draft.floorMet?.[pool.id])}
                onChange={(e) =>
                  setDraft({ ...draft, floorMet: { ...(draft.floorMet || {}), [pool.id]: e.target.checked } })
                }
              />
            </label>
          )}
          <p className="field-hint">填 73 表示下一抽是第 74 抽。</p>
          {canClosePool && (
            <button
              type="button"
              className="button ghost small"
              onClick={() => {
                const next = structuredClone(draft);
                next.closedPools[pool.id] = false;
                next.poolPulls[pool.id] = 0;
                setDraft(next);
              }}
            >
              重新开放此新手/限次卡池
            </button>
          )}
        </section>

        <section className="settings-card">
          <h3>大小保底与定轨</h3>
          {!pool.featuredRules.filter((f) => f.guaranteeEnabled).length && !pool.fate && (
            <p className="muted small-text">当前卡池没有歪后必中大保底或定轨机制。</p>
          )}
          {pool.featuredRules
            .filter((f) => f.guaranteeEnabled)
            .map((rule) => {
              const key = guaranteeKey(pool, rule);
              const isGuar = Boolean(draft.guarantee[key]);
              return (
                <div className="form-row" key={rule.rarity}>
                  <span>{pool.rarityLabels[String(rule.rarity)]} UP 保底</span>
                  <div className="segmented compact">
                    <button
                      type="button"
                      className={!isGuar ? 'active' : ''}
                      onClick={() => setDraft({ ...draft, guarantee: { ...draft.guarantee, [key]: false } })}
                    >
                      小保底
                    </button>
                    <button
                      type="button"
                      className={isGuar ? 'active' : ''}
                      onClick={() => setDraft({ ...draft, guarantee: { ...draft.guarantee, [key]: true } })}
                    >
                      大保底必中
                    </button>
                  </div>
                </div>
              );
            })}

          {pool.fate && (
            <div className="form-row">
              <span>定轨命定值</span>
              <div className="segmented compact">
                {Array.from({ length: pool.fate.maxPoints + 1 }, (_, pt) => {
                  const key = fateKey(pool, pool.fate!.rarity);
                  const cur = draft.fatePoints[key] || 0;
                  return (
                    <button
                      type="button"
                      key={pt}
                      className={cur === pt ? 'active' : ''}
                      onClick={() => setDraft({ ...draft, fatePoints: { ...draft.fatePoints, [key]: pt } })}
                    >
                      {pt}/{pool.fate!.maxPoints}
                      {pt === pool.fate!.maxPoints ? ' 必中' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>

        {pluginInspection.editableFields.length > 0 && (
          <section className="settings-card">
            <h3>专属机制进度</h3>
            {pluginInspection.editableFields.map((field) =>
              field.type === 'boolean' ? (
                <label className="switch-row" key={field.id}>
                  <div>
                    <strong>{field.label}</strong>
                    {field.hint && <small>{field.hint}</small>}
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(field.value)}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      field.apply(next, e.target.checked);
                      setDraft(next);
                    }}
                  />
                </label>
              ) : (
                <label className="form-row" key={field.id} title={field.hint}>
                  <span>{field.label}</span>
                  <input
                    type="number"
                    min={field.min ?? 0}
                    max={field.max ?? 99999}
                    value={Number(field.value) || 0}
                    onChange={(e) => {
                      const next = structuredClone(draft);
                      field.apply(next, Number(e.target.value) || 0);
                      setDraft(next);
                    }}
                  />
                </label>
              ),
            )}
          </section>
        )}

        {pool.spark && (
          <section className="settings-card">
            <h3>交换所井票点数</h3>
            <label className="form-row">
              <span>当前持有点数</span>
              <input
                type="number"
                min={0}
                value={getSparkPoints(draft, pool)}
                onChange={(e) => {
                  const next = structuredClone(draft);
                  const value = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  setSparkPoints(next, pool, value);
                  setDraft(next);
                }}
              />
            </label>
          </section>
        )}

        <section className="settings-card">
          <div className="section-heading-inline" style={{ marginBottom: 4 }}>
            <h3>我的货币库存</h3>
            <span className="muted small-text">
              约可抽 {integer(walletEst.totalUnits)} {pool.unitLabel || '抽'}
            </span>
          </div>
          {pack.currencies.map((c) => (
            <label className="form-row" key={c.id}>
              <span>
                <span style={{ color: c.color, marginRight: 5 }}>{c.symbol}</span>
                {c.name}
              </span>
              <input
                type="number"
                min={0}
                value={draft.wallet[c.id] || 0}
                onChange={(e) => {
                  const next = structuredClone(draft);
                  next.wallet[c.id] = Math.max(0, Number(e.target.value) || 0);
                  setDraft(next);
                }}
              />
            </label>
          ))}
        </section>
      </div>
      <div className="modal-footer">
        <button type="button" className="button ghost" onClick={onClose}>
          取消
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          保存修改
        </button>
      </div>
    </Modal>
  );
}

export function PoolInfoModal({
  pack,
  pool,
  onOpenResearch,
  onClose,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  onOpenResearch: () => void;
  onClose: () => void;
}) {
  return (
    <Modal title={`${pool.name} · 规则与概率`} subtitle={pool.subtitle} onClose={onClose}>
      <div className="pool-info-modal-body">
        <section className="settings-card">
          <h3>各星级基础与综合概率</h3>
          <div className="pool-rate-list">
            {Object.keys(pool.baseRates)
              .sort((a, b) => Number(b) - Number(a))
              .map((r) => {
                const pity = pool.pityRules.find((pr) => String(pr.rarity) === r);
                const featured = pool.featuredRules.find((fr) => String(fr.rarity) === r);
                const official = pool.officialReferenceRates?.[r]?.consolidated;
                return (
                  <div className="pool-rate-row" key={r}>
                    <strong style={{ color: rarityColor(Number(r)) }}>
                      {pool.rarityLabels[r] || `${r}★`}
                    </strong>
                    <span>基础 {percent(pool.baseRates[r], 2)}</span>
                    <span>{official !== undefined ? `综合 ${percent(official, 2)}` : '—'}</span>
                    <span className="muted">
                      {pity?.hardLimit ? `${pity.hardLimit} 抽保底` : '无硬保底'}
                      {featured ? ` · ${Math.round(featured.chance * 100)}% UP` : ''}
                    </span>
                  </div>
                );
              })}
          </div>
        </section>

        {pool.notes.length > 0 && (
          <section className="settings-card">
            <h3>卡池机制说明</h3>
            <ul className="pool-notes-list">
              {pool.notes.map((note, idx) => (
                <li key={idx}>{note}</li>
              ))}
            </ul>
          </section>
        )}

        {pack.assumptionNote && (
          <div className="assumption-note-box">
            <strong>模拟口径提示：</strong>
            {pack.assumptionNote}
          </div>
        )}

        <div className="modal-footer" style={{ marginTop: 4 }}>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              onClose();
              onOpenResearch();
            }}
          >
            查看完整官方出处与资料 →
          </button>
          <button type="button" className="button primary small" onClick={onClose}>
            知道了
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function PluginConfigModal({
  controls,
  onSetRawSelection,
  onClose,
}: {
  controls: PluginControlGroup[];
  onSetRawSelection: (key: string, value: string) => void;
  onClose: () => void;
}) {
  return (
    <Modal title="卡池特殊规则配置" subtitle="调整本池的自选角色槽位或专属赠礼目标" onClose={onClose}>
      <div className="plugin-modal-body">
        {controls.map((group) => (
          <section className="settings-card" key={group.id}>
            <div className="plugin-control-head">
              <h3>{group.title}</h3>
              {group.stats && group.stats.length > 0 && (
                <div className="plugin-control-stats">
                  {group.stats.map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
              )}
            </div>
            {group.description && <p className="field-hint" style={{ margin: 0 }}>{group.description}</p>}
            <div className="plugin-slots-grid">
              {group.slots.map((slot) => (
                <div className="plugin-slot-item" key={slot.key}>
                  <label>{slot.label}</label>
                  <select
                    value={slot.value}
                    onChange={(e) => onSetRawSelection(slot.key, e.target.value)}
                  >
                    {slot.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="modal-footer">
        <button type="button" className="button primary small" onClick={onClose}>
          完成
        </button>
      </div>
    </Modal>
  );
}
