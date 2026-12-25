import { useMemo } from 'react';
import { carryGroupOf, isPoolClosed } from '../../engine/engine';
import type { BannerConfig, BannerPack, EngineState, ItemDef } from '../../engine/types';
import { monogram, rarityColor } from '../../utils/format';
import { BannerArt } from '../BannerArt';

export function BannerHero({
  pack,
  pool,
  state,
  itemMap,
  pityChipOverrides,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  itemMap: Map<string, ItemDef>;
  pityChipOverrides: Record<number, string>;
}) {
  const closed = isPoolClosed(state, pool);
  const sharedPoolCount = useMemo(
    () => pack.pools.filter((p) => carryGroupOf(p) === carryGroupOf(pool) && pool.pityRules.length > 0).length,
    [pack.pools, pool],
  );

  const heroFeaturedIds = useMemo(() => {
    const ids: string[] = [];
    for (const rule of [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)) {
      for (const id of rule.upItemIds) if (!ids.includes(id)) ids.push(id);
    }
    return ids.slice(0, 3);
  }, [pool.featuredRules]);

  return (
    <section className="banner-hero panel-card" style={{ ['--accent' as string]: pool.accent }}>
      <BannerArt accent={pool.accent} seedText={`${pool.id}-${pool.name}`} />
      <div className="hero-overlay" />
      <div className="hero-content">
        <div className="hero-badges">
          <span className="glass-badge">{pool.tagline || pool.subtitle}</span>
          {sharedPoolCount > 1 && pool.pityRules.length > 0 && (
            <span className="glass-badge accent">与同组 {sharedPoolCount - 1} 个池共享保底</span>
          )}
          {closed && <span className="glass-badge danger">卡池已关闭</span>}
        </div>
        <h1>{pool.name}</h1>
        <p className="hero-subtitle">{pool.subtitle}</p>
        {heroFeaturedIds.length > 0 && (
          <div className="hero-feature-cards">
            {heroFeaturedIds.map((id) => {
              const item = itemMap.get(id);
              if (!item) return null;
              const rule = pool.featuredRules.find((f) => f.upItemIds.includes(id));
              const color = rarityColor(item.rarity);
              const fitClass = item.imageFit && item.imageFit !== 'contain' ? `fit-${item.imageFit}` : '';
              const overrideChip = rule ? pityChipOverrides[rule.rarity] : undefined;
              const rateText = rule?.selectable
                ? '自选必得'
                : overrideChip
                  ? overrideChip.split('·')[0].trim()
                  : rule
                    ? `${Math.round(rule.chance * 100)}% UP 组`
                    : 'UP';

              return (
                <div className="feature-sigil-card" key={id} style={{ ['--feature-color' as string]: color }}>
                  <div className="feature-rarity" style={{ color }}>
                    {'★'.repeat(Math.min(item.rarity, 6))}
                  </div>
                  {item.imageUrl ? (
                    <div className="feature-portrait">
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className={fitClass}
                      />
                    </div>
                  ) : (
                    <div className="feature-monogram">{monogram(item.name)}</div>
                  )}
                  <strong title={item.name}>{item.name}</strong>
                  <span>
                    {item.categoryLabel || item.category} · {rateText}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
