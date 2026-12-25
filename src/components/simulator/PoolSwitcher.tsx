import { useEffect, useMemo, useState } from 'react';
import { isPoolClosed, pityKey } from '../../engine/engine';
import type { BannerConfig, BannerPack, EngineState, PoolCategory } from '../../engine/types';

const CATEGORY_LABELS: Record<PoolCategory | 'all', string> = {
  all: '全部卡池',
  limited: '限定/活动',
  collab: '联动',
  weapon: '武器/装备',
  special: '特别/庆典',
  standard: '常驻',
  newbie: '新手',
};

function inferCategory(pool: BannerConfig): PoolCategory {
  if (pool.poolCategory) return pool.poolCategory;
  if (pool.lifecycle?.maxPulls || pool.lifecycle?.closeOnRarity) return 'newbie';
  if (pool.fate || (pool.itemsPerUnit || 1) > 1) return 'weapon';
  if (pool.featuredRules.length === 0) return 'standard';
  return 'limited';
}

export function PoolSwitcher({
  pack,
  state,
  selectedPoolId,
  onSelectPool,
}: {
  pack: BannerPack;
  state: EngineState;
  selectedPoolId: string;
  onSelectPool: (poolId: string) => void;
}) {
  const [catFilter, setCatFilter] = useState<PoolCategory | 'all'>('all');

  useEffect(() => {
    setCatFilter('all');
  }, [pack.id]);

  const categories = useMemo(() => {
    const present = new Set<PoolCategory>();
    for (const p of pack.pools) present.add(inferCategory(p));
    return Array.from(present);
  }, [pack.pools]);

  const showFilterBar = pack.pools.length >= 6 && categories.length >= 3;
  const visiblePools = useMemo(() => {
    if (catFilter === 'all') return pack.pools;
    return pack.pools.filter((p) => inferCategory(p) === catFilter);
  }, [pack.pools, catFilter]);

  return (
    <div className="pool-switcher-wrap">
      {showFilterBar && (
        <div className="pool-cat-filters" role="tablist" aria-label="按卡池类型筛选">
          <button
            className={`pool-cat-chip ${catFilter === 'all' ? 'active' : ''}`}
            onClick={() => setCatFilter('all')}
          >
            {CATEGORY_LABELS.all} ({pack.pools.length})
          </button>
          {categories.map((cat) => {
            const count = pack.pools.filter((p) => inferCategory(p) === cat).length;
            return (
              <button
                key={cat}
                className={`pool-cat-chip ${catFilter === cat ? 'active' : ''}`}
                onClick={() => setCatFilter(cat)}
              >
                {CATEGORY_LABELS[cat]} ({count})
              </button>
            );
          })}
        </div>
      )}

      <nav className="pool-switcher" aria-label="切换卡池">
        {visiblePools.map((p) => {
          const closed = isPoolClosed(state, p);
          const topPityRule = [...p.pityRules].sort((a, b) => b.rarity - a.rarity)[0];
          const pityCount = topPityRule ? state.pity[pityKey(p, topPityRule)] || 0 : null;
          const cat = inferCategory(p);

          return (
            <button
              key={p.id}
              className={`pool-tab ${p.id === selectedPoolId ? 'active' : ''}`}
              style={{ ['--pool-accent' as string]: p.accent }}
              onClick={() => onSelectPool(p.id)}
              title={p.name}
            >
              <span className="pool-tab-dot" />
              <span className="pool-tab-info">
                <strong>{p.name}</strong>
                <small>
                  {CATEGORY_LABELS[cat]} · {p.carryGroup ? `共享组 ${p.carryGroup}` : '独立保底'}
                </small>
              </span>
              {closed ? (
                <span className="pool-tab-pill closed">已关闭</span>
              ) : pityCount !== null && pityCount > 0 ? (
                <span className="pool-tab-pill">垫 {pityCount}</span>
              ) : null}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
