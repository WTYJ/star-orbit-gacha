import { useEffect, useMemo, useState } from 'react';
import { carryGroupOf, guaranteeKey, isPoolClosed, pityKey } from '../../engine/engine';
import { inspectPoolPlugins } from '../../engine/plugins';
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

  const showFilter = pack.pools.length >= 6 && categories.length >= 3;
  const visiblePools = useMemo(() => {
    if (catFilter === 'all') return pack.pools;
    return pack.pools.filter((p) => inferCategory(p) === catFilter);
  }, [pack.pools, catFilter]);

  return (
    <div className="pool-strip-bar">
      {showFilter && (
        <select
          className="pool-cat-select"
          aria-label="按卡池类型筛选"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value as PoolCategory | 'all')}
        >
          <option value="all">全部 ({pack.pools.length})</option>
          {categories.map((cat) => {
            const count = pack.pools.filter((p) => inferCategory(p) === cat).length;
            return (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]} ({count})
              </option>
            );
          })}
        </select>
      )}

      <nav className="pool-strip" aria-label="切换卡池">
        {visiblePools.map((p) => {
          const closed = isPoolClosed(state, p);
          const topRarity = Math.max(...Object.keys(p.baseRates).map(Number));
          const topPityRule = p.pityRules.find((r) => r.rarity === topRarity);
          let pityCount = topPityRule ? state.pity[pityKey(p, topPityRule)] || 0 : 0;
          if (!topPityRule && (p.plugins?.length ?? 0) > 0) {
            const firstMetric = inspectPoolPlugins(pack, p, state).metrics[0];
            const parsed = firstMetric ? Number(firstMetric.value) : 0;
            if (Number.isFinite(parsed) && parsed > 0) pityCount = parsed;
          }
          const topFeatured = [...p.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
          const guaranteed =
            topFeatured?.guaranteeEnabled && Boolean(state.guarantee[guaranteeKey(p, topFeatured)]);

          const siblings = p.pityRules.length
            ? pack.pools.filter((other) => other.id !== p.id && carryGroupOf(other) === carryGroupOf(p))
            : [];
          const tooltip = siblings.length
            ? `${p.name} · 与「${siblings.map((s) => s.name).join('」「')}」共享抽数保底`
            : `${p.name} · 独立计算保底`;

          return (
            <button
              key={p.id}
              type="button"
              className={`pool-pill ${p.id === selectedPoolId ? 'active' : ''}`}
              style={{ ['--pool-accent' as string]: p.accent }}
              onClick={() => onSelectPool(p.id)}
              title={tooltip}
            >
              <span className="pool-pill-dot" />
              <span className="pool-pill-name">{p.name}</span>
              {closed ? (
                <span className="pool-pill-badge closed">已关</span>
              ) : (
                <>
                  {guaranteed && <span className="pool-pill-badge guar">大保</span>}
                  {pityCount > 0 && <span className="pool-pill-badge">垫{pityCount}</span>}
                </>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
