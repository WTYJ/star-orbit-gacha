import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Sparkles, Target, Zap } from 'lucide-react';
import { isPoolClosed, planOperations, remainingPoolUnits } from '../../engine/engine';
import type { BannerConfig, BannerPack, CurrencyMap, EngineState } from '../../engine/types';
import { integer } from '../../utils/format';

export function formatCostText(cost: CurrencyMap, pack: BannerPack): string {
  const entries = Object.entries(cost).filter(([, v]) => v > 0);
  if (!entries.length) return '免费';
  return entries
    .map(([cid, amount]) => {
      const currency = pack.currencies.find((c) => c.id === cid);
      return `${currency?.symbol || ''}${integer(amount)} ${currency?.name || cid}`;
    })
    .join(' + ');
}

export function PullDock({
  pack,
  pool,
  state,
  freeMode,
  flashKind,
  onPull,
  onPullUntil,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  freeMode: boolean;
  flashKind: 'none' | 'gold' | 'purple';
  onPull: (count: number, mode: 'single' | 'ten' | 'smart') => void;
  onPullUntil: (goal: 'topRarity' | 'up') => void;
}) {
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const unitLabel = pool.unitLabel || '抽';
  const actionLabel = pool.pullActionLabel || '抽取';
  const isBundlePool = itemsPerUnit > 1;
  const closed = isPoolClosed(state, pool);
  const remainingUnits = remainingPoolUnits(state, pool);

  const topRarity = useMemo(() => Math.max(...Object.keys(pool.baseRates).map(Number)), [pool.baseRates]);
  const hasTopUp = useMemo(
    () => pool.featuredRules.some((r) => r.rarity === topRarity && r.upItemIds.length > 0),
    [pool.featuredRules, topRarity],
  );

  const [customOpen, setCustomOpen] = useState(false);
  const [customCount, setCustomCount] = useState(isBundlePool ? 4 : 50);
  const customRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCustomCount(isBundlePool ? 4 : 50);
    setCustomOpen(false);
  }, [pack.id, pool.id, isBundlePool]);

  useEffect(() => {
    if (!customOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (customRef.current && !customRef.current.contains(e.target as Node)) {
        setCustomOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCustomOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [customOpen]);

  const nextSingle = useMemo(() => planOperations(pool, state, 1, 'single')[0], [pool, state]);
  const nextTen = useMemo(
    () => planOperations(pool, state, isBundlePool ? 1 : 10, 'ten')[0],
    [pool, state, isBundlePool],
  );

  const singleAllowed = !isBundlePool && Boolean(nextSingle);
  const singleDisabled = closed || !singleAllowed;
  const tenDisabled = closed || !nextTen;

  const quickCounts = isBundlePool ? [4, 8] : [30, 90];

  return (
    <section
      className={`pull-dock ${flashKind === 'gold' ? 'flash-gold' : flashKind === 'purple' ? 'flash-purple' : ''}`}
      style={{ ['--accent' as string]: pool.accent }}
    >
      {(pool.lifecycle?.maxPulls !== undefined || isBundlePool) && (
        <div className="pull-restriction-note">
          {isBundlePool
            ? `每次${actionLabel}固定获得 ${itemsPerUnit} 件物品`
            : `限次卡池 · 上限 ${Math.floor((pool.lifecycle?.maxPulls || 0) / itemsPerUnit)} ${unitLabel}`}
          {Number.isFinite(remainingUnits) ? ` · 剩余 ${remainingUnits} ${unitLabel}` : ''}
        </div>
      )}

      <div className={`primary-pull-buttons ${!singleAllowed ? 'single-cta-only' : ''}`}>
        {singleAllowed && (
          <button
            type="button"
            className="pull-button single"
            disabled={singleDisabled}
            onClick={() => onPull(1, 'single')}
          >
            <span>
              {actionLabel} 1 次
              <kbd className="kbd-hint" aria-hidden="true">1</kbd>
            </span>
            <small>{freeMode ? '无限模式' : nextSingle ? formatCostText(nextSingle.cost, pack) : ''}</small>
          </button>
        )}

        <button
          type="button"
          className="pull-button ten"
          disabled={tenDisabled}
          onClick={() => onPull(isBundlePool ? 1 : 10, 'ten')}
        >
          <span>
            <Sparkles size={16} aria-hidden="true" />
            {isBundlePool ? `${actionLabel} 1 次（${itemsPerUnit} 件）` : `${actionLabel} 10 次`}
            <kbd className="kbd-hint" aria-hidden="true">0</kbd>
          </span>
          <small>
            {freeMode
              ? '无限模式'
              : nextTen?.discounted
                ? `折扣价：${formatCostText(nextTen.cost, pack)}`
                : nextTen
                  ? formatCostText(nextTen.cost, pack)
                  : '不可执行'}
          </small>
        </button>
      </div>

      <div className="instant-actions-row">
        <button
          type="button"
          className="instant-pill highlight"
          disabled={closed}
          onClick={() => onPullUntil('topRarity')}
          title={`连抽直到出现 ${pool.rarityLabels[String(topRarity)] || `${topRarity}★`}`}
        >
          <Zap size={13} /> 抽到出金
        </button>

        {hasTopUp && (
          <button
            type="button"
            className="instant-pill highlight-up"
            disabled={closed}
            onClick={() => onPullUntil('up')}
            title={`连抽直到抽中当期 ${pool.rarityLabels[String(topRarity)] || `${topRarity}★`} UP`}
          >
            <Target size={13} /> 抽到 UP
          </button>
        )}

        {quickCounts.map((n) => (
          <button
            type="button"
            key={n}
            className="instant-pill"
            disabled={closed}
            onClick={() => onPull(n, 'smart')}
            title={`立即连续${actionLabel} ${n} ${unitLabel}`}
          >
            {isBundlePool ? `${n} ${unitLabel}` : `${n} 连`}
          </button>
        ))}

        <div className="popover-anchor" ref={customRef}>
          <button
            type="button"
            className={`instant-pill ${customOpen ? 'active' : ''}`}
            disabled={closed}
            onClick={() => setCustomOpen((v) => !v)}
          >
            自定义连抽 <ChevronDown size={12} />
          </button>

          {customOpen && (
            <div className="custom-pull-popover" role="dialog" aria-label="自定义连抽次数">
              <div className="custom-pull-row">
                <input
                  type="number"
                  min={1}
                  max={5000}
                  aria-label="自定义抽取次数"
                  value={customCount}
                  onChange={(e) => setCustomCount(Math.max(1, Math.min(5000, Number(e.target.value) || 1)))}
                />
                <span>{unitLabel}</span>
                <button
                  type="button"
                  className="button primary small"
                  onClick={() => {
                    onPull(customCount, 'smart');
                    setCustomOpen(false);
                  }}
                >
                  立即{actionLabel}
                </button>
              </div>
              <div className="custom-pull-presets">
                {(isBundlePool ? [10, 18, 26] : [50, 120, 180, 300]).map((preset) => (
                  <button
                    type="button"
                    key={preset}
                    className="chip"
                    onClick={() => {
                      onPull(preset, 'smart');
                      setCustomOpen(false);
                    }}
                  >
                    {preset} {unitLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
