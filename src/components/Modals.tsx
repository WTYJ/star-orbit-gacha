import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  getSparkPoints,
  guaranteeKey,
  pityKey,
  setSparkPoints,
  sparkCostFor,
} from '../engine/engine';
import { inspectPoolPlugins } from '../engine/plugins';
import type { BannerConfig, BannerPack, EngineState, ItemDef, PullResult } from '../engine/types';
import { integer, rarityColor } from '../utils/format';
import { ItemCard } from './ItemCard';

export function Modal({
  title,
  subtitle,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handler);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <section className={`modal-panel ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className="modal-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="关闭弹窗">
            <X size={19} />
          </button>
        </header>
        <div className="modal-content">{children}</div>
      </section>
    </div>
  );
}

export function PullResultModal({
  results,
  pack,
  initialRevealed,
  skipAnimations = false,
  onClose,
}: {
  results: PullResult[];
  pack: BannerPack;
  initialRevealed: boolean;
  skipAnimations?: boolean;
  onClose: () => void;
}) {
  const [blindMode, setBlindMode] = useState(!initialRevealed);
  const [revealedKeys, setRevealedKeys] = useState<Set<number>>(new Set());
  const [sortByRarity, setSortByRarity] = useState(true);
  const [filter, setFilter] = useState<'all' | 'up' | 'rare'>('all');
  const itemMap = useMemo(() => new Map(pack.items.map((i) => [i.id, i])), [pack]);

  useEffect(() => {
    setRevealedKeys(new Set());
    setFilter('all');
  }, [results]);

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

  const peakItems = useMemo(
    () => results.filter((r) => r.rarity === stats.peakRarity && stats.peakRarity >= 5),
    [results, stats.peakRarity],
  );

  const entries = results
    .map((pull, index) => ({ pull, index, item: itemMap.get(pull.itemId) }))
    .filter(({ pull }) => (filter === 'up' ? pull.isUp : filter === 'rare' ? pull.rarity >= 4 : true))
    .sort((a, b) => (sortByRarity ? b.pull.rarity - a.pull.rarity || a.index - b.index : a.index - b.index));

  return (
    <Modal
      wide
      title={`本次获得 ${results.length} 项`}
      subtitle={`新物品 ${stats.fresh} · UP 物品 ${stats.up} · 逐抽独立结算`}
      onClose={onClose}
    >
      {peakItems.length > 0 && (
        <div
          className="result-banner-glow"
          style={{ ['--peak-color' as string]: rarityColor(stats.peakRarity) }}
        >
          <strong>
            <Sparkles size={15} style={{ verticalAlign: '-2px', marginRight: 6 }} />
            高星出货：{peakItems.map((p) => `${p.name}${p.isUp ? '（UP）' : ''}`).join('、')}
          </strong>
          <span className="muted small-text">按 Esc 键快速关闭弹窗</span>
        </div>
      )}

      <div className="result-summary-bar">
        <div className="rarity-summary-pills">
          {Object.entries(stats.byRarity)
            .sort((a, b) => Number(b[0]) - Number(a[0]))
            .map(([r, count]) => (
              <span key={r} style={{ borderColor: rarityColor(Number(r)), color: rarityColor(Number(r)) }}>
                {r} 档 × {count}
              </span>
            ))}
          {Object.entries(stats.rewards).map(([cid, amount]) => (
            <span key={cid} className="reward-pill">
              {pack.currencies.find((c) => c.id === cid)?.name || cid} +{integer(amount)}
            </span>
          ))}
        </div>
        <div className="segmented compact">
          <button className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>全部</button>
          <button className={filter === 'up' ? 'active' : ''} onClick={() => setFilter('up')}>仅 UP</button>
          <button className={filter === 'rare' ? 'active' : ''} onClick={() => setFilter('rare')}>高稀有</button>
        </div>
      </div>

      <div className="result-toolbar">
        <label className="checkbox-inline">
          <input
            type="checkbox"
            checked={blindMode}
            onChange={(e) => {
              setBlindMode(e.target.checked);
              setRevealedKeys(new Set());
            }}
          />
          卡背盲抽模式（点击卡牌逐张揭晓）
        </label>
        <label className="checkbox-inline">
          <input type="checkbox" checked={sortByRarity} onChange={(e) => setSortByRarity(e.target.checked)} />
          按稀有度排序展示
        </label>
        {blindMode && (
          <button className="button ghost small" onClick={() => setRevealedKeys(new Set(results.map((_, i) => i)))}>
            全部揭晓
          </button>
        )}
      </div>

      <div className="results-grid">
        {entries.map(({ pull, index, item }, orderIdx) => {
          const revealed = !blindMode || revealedKeys.has(index);
          if (!item) return null;
          const delay = skipAnimations || entries.length > 30 ? 0 : Math.min(orderIdx * 36, 360);
          if (blindMode && !revealed) {
            return (
              <button
                key={`${pull.seq}-${index}`}
                type="button"
                className="card-reveal-btn"
                aria-label={`揭晓第 ${index + 1} 张卡牌`}
                onClick={() => setRevealedKeys((prev) => new Set(prev).add(index))}
              >
                <ItemCard item={item} pull={pull} revealed={false} noAnim={skipAnimations} />
              </button>
            );
          }
          return (
            <div key={`${pull.seq}-${index}`}>
              <ItemCard item={item} pull={pull} revealed={revealed} animDelayMs={delay} noAnim={skipAnimations} />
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
      title={`井 / 交换所 · ${pool.name}`}
      subtitle={spark.scope === 'banner' ? '计数作用域：仅当前卡池实例' : `计数作用域：共享组 ${pool.carryGroup || pool.id}`}
      onClose={onClose}
    >
      <div className="spark-balance-banner">
        <div>
          <span>当前可用井票</span>
          <strong>
            {integer(points)} <small>/ {integer(price)}</small>
          </strong>
        </div>
        <p>
          每抽增加 {spark.pointsPerPull} 点
          {spark.currencyId ? ` · 直接绑定钱包「${pack.currencies.find((c) => c.id === spark.currencyId)?.name}」` : ''}
        </p>
      </div>
      <div className="spark-target-list">
        {spark.targetItemIds.map((id) => {
          const target: ItemDef | undefined = itemMap.get(id);
          if (!target) return null;
          const targetPrice = sparkCostFor(pool, id);
          return (
            <button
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
          className="button primary"
          disabled={points < price}
          onClick={() => {
            const result = onExchange(selectedId);
            setFeedback(result.message);
          }}
        >
          兑换所选（消耗 {integer(price)} 点）
        </button>
        <span className="muted">已拥有 {state.owned[selectedId] || 0} 个 · 井兑换不计入抽数、不重置角色保底</span>
      </div>
      {spark.expiryConversion && (
        <div className="expiry-box">
          <div>
            <strong>模拟卡池结束 / 井票过期结算</strong>
            <p>
              按 {spark.expiryConversion.ratio}:1 转为「
              {pack.currencies.find((c) => c.id === spark.expiryConversion!.currencyId)?.name}」。
            </p>
          </div>
          {confirmSettle ? (
            <div className="inline-actions">
              <button
                className="button danger small"
                onClick={() => {
                  setFeedback(onSettle().message);
                  setConfirmSettle(false);
                }}
              >
                确认结算
              </button>
              <button className="button ghost small" onClick={() => setConfirmSettle(false)}>
                取消
              </button>
            </div>
          ) : (
            <button className="button ghost small" disabled={points <= 0} onClick={() => setConfirmSettle(true)}>
              结算井票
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

  return (
    <Modal
      title="垫刀 / 保底 / 插件状态编辑器"
      subtitle={`正在编辑「${pool.name}」相关计数。同 carryGroup 或同名系列的共享池也会同步生效。`}
      onClose={onClose}
    >
      <div className="state-editor-grid">
        <section className="settings-card">
          <h3>连续未出计数（垫刀）</h3>
          {!pool.pityRules.length && <p className="muted small-text">当前卡池未配置常规抽数保底（请查看右侧特殊机制状态）。</p>}
          {pool.pityRules.map((rule) => (
            <label className="form-row" key={rule.rarity}>
              <span>{pool.rarityLabels[String(rule.rarity)] || `${rule.rarity} 档`} 已连续未出</span>
              <input
                type="number"
                min={0}
                max={99999}
                value={draft.pity[pityKey(pool, rule)] || 0}
                onChange={(e) => {
                  const value = Math.max(0, Math.floor(Number(e.target.value) || 0));
                  setDraft({ ...draft, pity: { ...draft.pity, [pityKey(pool, rule)]: value } });
                }}
              />
            </label>
          ))}
          {pool.firstTenFloor && (
            <label className="switch-row">
              <div>
                <strong>前 {pool.firstTenFloor.withinPulls} 抽保底已完成</strong>
                <small>关闭后且本池抽数不足 {pool.firstTenFloor.withinPulls} 时可再次触发</small>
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
          <p className="field-hint">例如填 73 表示下一抽是该档位计数中的第 74 抽。</p>
          <button
            className="button ghost small"
            onClick={() => {
              const next = structuredClone(draft);
              next.closedPools[pool.id] = false;
              setDraft(next);
            }}
          >
            解除本池关池标记
          </button>
        </section>

        <section className="settings-card">
          <h3>UP 必得状态</h3>
          {!pool.featuredRules.filter((f) => f.guaranteeEnabled).length && (
            <p className="muted small-text">当前池没有开启“歪后必得”连锁大保底。</p>
          )}
          {pool.featuredRules
            .filter((f) => f.guaranteeEnabled)
            .map((rule) => {
              const key = guaranteeKey(pool, rule);
              return (
                <label className="switch-row" key={rule.rarity}>
                  <div>
                    <strong>{pool.rarityLabels[String(rule.rarity)]} 下次出该档必为 UP</strong>
                    <small>
                      {rule.guaranteeScope === 'banner' ? '仅当前池独立' : `同组共享：${pool.carryGroup || pool.id}`}
                    </small>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(draft.guarantee[key])}
                    onChange={(e) => setDraft({ ...draft, guarantee: { ...draft.guarantee, [key]: e.target.checked } })}
                  />
                </label>
              );
            })}
        </section>

        {pluginInspection.editableFields.length > 0 && (
          <section className="settings-card">
            <h3>专属机制 / 插件状态</h3>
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
            <h3>井票 / 兑换点数</h3>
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
          <h3>测试资源快速充值</h3>
          {pack.currencies.map((c) => (
            <label className="form-row" key={c.id}>
              <span>{c.name}</span>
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
        <button className="button ghost" onClick={onClose}>取消</button>
        <button
          className="button primary"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
        >
          保存状态
        </button>
      </div>
    </Modal>
  );
}
