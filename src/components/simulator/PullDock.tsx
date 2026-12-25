import { useEffect, useMemo, useState } from 'react';
import { isPoolClosed, planOperations, remainingPoolUnits } from '../../engine/engine';
import type { BannerConfig, BannerPack, CurrencyMap, EngineState } from '../../engine/types';
import type { UserPrefs } from '../../storage';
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
  prefs,
  flashKind,
  onPull,
  onPrefsChange,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  prefs: UserPrefs;
  flashKind: 'none' | 'gold' | 'purple';
  onPull: (count: number, mode: 'single' | 'ten' | 'smart') => void;
  onPrefsChange: (patch: Partial<UserPrefs>) => void;
}) {
  const itemsPerUnit = Math.max(1, pool.itemsPerUnit || 1);
  const unitLabel = pool.unitLabel || '抽';
  const actionLabel = pool.pullActionLabel || '抽取';
  const isBundlePool = itemsPerUnit > 1;
  const closed = isPoolClosed(state, pool);
  const remainingUnits = remainingPoolUnits(state, pool);

  const [customCount, setCustomCount] = useState(isBundlePool ? 10 : 90);
  const [customMode, setCustomMode] = useState<'smart' | 'single' | 'ten'>('smart');

  useEffect(() => {
    setCustomCount(isBundlePool ? 10 : 90);
    setCustomMode('smart');
  }, [pack.id, pool.id, isBundlePool]);

  const planned = useMemo(
    () => planOperations(pool, state, customCount, customMode),
    [pool, state, customCount, customMode],
  );
  const nextSingle = useMemo(() => planOperations(pool, state, 1, 'single')[0], [pool, state]);
  const nextTen = useMemo(() => planOperations(pool, state, isBundlePool ? 1 : 10, 'ten')[0], [pool, state, isBundlePool]);

  const singleDisabled = closed || isBundlePool || !nextSingle;
  const tenDisabled = closed || !nextTen;

  return (
    <section
      className={`pull-dock panel-card ${flashKind === 'gold' ? 'flash-gold' : flashKind === 'purple' ? 'flash-purple' : ''}`}
      style={{ ['--accent' as string]: pool.accent }}
    >
      {(pool.lifecycle?.allowedBatchSizes || pool.lifecycle?.maxPulls !== undefined) && (
        <div className="pull-restriction-note">
          {isBundlePool
            ? `本池按“${unitLabel}”执行：每次${actionLabel}产出 ${itemsPerUnit} 件物品`
            : pool.lifecycle?.allowedBatchSizes
              ? `本池仅允许批量：${pool.lifecycle.allowedBatchSizes.map((s) => (s === 10 ? '十连' : '单抽')).join('、')}`
              : '有限次数卡池'}
          {' · '}
          {pool.lifecycle?.maxPulls !== undefined
            ? `上限 ${Math.floor(pool.lifecycle.maxPulls / itemsPerUnit)} ${unitLabel}`
            : '无次数上限'}
          {Number.isFinite(remainingUnits) ? ` · 剩余 ${remainingUnits} ${unitLabel}` : ''}
        </div>
      )}

      <div className="primary-pull-buttons">
        <button className="pull-button single" disabled={singleDisabled} onClick={() => onPull(1, 'single')}>
          <span>
            {isBundlePool ? `不可单次${actionLabel}` : `${actionLabel} 1 次`}
            {!isBundlePool && <kbd className="kbd-hint">1</kbd>}
          </span>
          <small>{isBundlePool ? `每次固定 ${itemsPerUnit} 件` : nextSingle ? formatCostText(nextSingle.cost, pack) : '不可单抽'}</small>
        </button>

        <button
          className="pull-button ten"
          disabled={tenDisabled}
          onClick={() => onPull(isBundlePool ? 1 : 10, 'ten')}
        >
          <span>
            {isBundlePool ? `${actionLabel} 1 次（${itemsPerUnit} 件）` : `${actionLabel} 10 次`}
            <kbd className="kbd-hint">0</kbd>
          </span>
          <small>
            {nextTen?.discounted
              ? `折扣价：${formatCostText(nextTen.cost, pack)}`
              : nextTen
                ? formatCostText(nextTen.cost, pack)
                : '不可执行'}
          </small>
        </button>
      </div>

      <div className="batch-custom-row">
        <div className="quick-chips">
          {(isBundlePool ? [4, 8, 10, 20] : [30, 60, 90, 180]).map((n) => (
            <button
              key={n}
              className="chip"
              onClick={() => {
                setCustomCount(n);
                setCustomMode('smart');
              }}
            >
              {n} {unitLabel}
            </button>
          ))}
        </div>
        <div className="batch-input-group">
          <input
            type="number"
            min={1}
            max={10000}
            aria-label="自定义连续抽取次数"
            value={customCount}
            onChange={(e) => setCustomCount(Math.max(1, Number(e.target.value) || 1))}
          />
          {isBundlePool ? (
            <select value="smart" disabled title="包型卡池按次结算">
              <option value="smart">按{unitLabel}数</option>
            </select>
          ) : (
            <select
              aria-label="批量拆分策略"
              value={customMode}
              onChange={(e) => setCustomMode(e.target.value as 'smart' | 'single' | 'ten')}
            >
              <option value="smart">优先十连</option>
              <option value="ten">仅按十连</option>
              <option value="single">全部单抽</option>
            </select>
          )}
          <button
            className="button primary"
            disabled={closed || !planned.length}
            onClick={() => onPull(customCount, customMode)}
          >
            连续{actionLabel}
          </button>
        </div>
      </div>

      <div className="batch-plan-foot">
        <span>
          {isBundlePool
            ? `预计执行 ${planned.length} ${unitLabel}（共 ${planned.length * itemsPerUnit} 件）`
            : `预计 ${planned.filter((o) => o.size === 10).length} 次十连 + ${planned.filter((o) => o.size === 1).length} 次单抽` +
              (planned.some((o) => o.discounted) ? `（含 ${planned.filter((o) => o.discounted).length} 次折扣十连）` : '')}
          · 逐件独立结算
        </span>
        <div className="batch-plan-toggles">
          <label className="checkbox-inline compact-label">
            <input
              type="checkbox"
              checked={prefs.autoOpenResults}
              onChange={(e) => onPrefsChange({ autoOpenResults: e.target.checked })}
            />
            自动弹窗
          </label>
          <label className="checkbox-inline compact-label">
            <input
              type="checkbox"
              checked={prefs.skipAnimations}
              onChange={(e) => onPrefsChange({ skipAnimations: e.target.checked })}
            />
            跳过动效
          </label>
        </div>
      </div>
    </section>
  );
}
