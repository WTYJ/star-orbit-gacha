import { useEffect, useMemo, useState } from 'react';
import { Check, Info, Sparkles } from 'lucide-react';
import { carryGroupOf, fateKey, isPoolClosed, selectionKey } from '../../engine/engine';
import type { PluginControlGroup } from '../../engine/plugins';
import type { BannerConfig, BannerPack, EngineState, ItemDef } from '../../engine/types';
import { monogram, rarityColor } from '../../utils/format';
import { BannerArt } from '../BannerArt';

function hasSharedPityTrack(pool: BannerConfig): boolean {
  if (pool.pityRules.length > 0) return true;
  return (pool.plugins || []).some(
    (p) =>
      p.enabled !== false &&
      (p.id === 'sp-non-reset-pity' || p.id === 'nte-board-pity' || p.id === 'nte-arc-research'),
  );
}

export function BannerHero({
  pack,
  pool,
  state,
  itemMap,
  pityChipOverrides,
  pluginControls,
  onSetSelection,
  onOpenPoolInfo,
  onOpenPluginConfig,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  itemMap: Map<string, ItemDef>;
  pityChipOverrides: Record<number, string>;
  pluginControls: PluginControlGroup[];
  onSetSelection: (rarity: number, itemId: string) => void;
  onOpenPoolInfo: () => void;
  onOpenPluginConfig: () => void;
}) {
  const [failedImages, setFailedImages] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    setFailedImages(new Set());
  }, [pool.id]);

  const closed = isPoolClosed(state, pool);
  const poolHasPityTrack = hasSharedPityTrack(pool);
  const sharedPoolCount = useMemo(
    () =>
      poolHasPityTrack
        ? pack.pools.filter((p) => carryGroupOf(p) === carryGroupOf(pool) && hasSharedPityTrack(p)).length
        : 0,
    [pack.pools, pool, poolHasPityTrack],
  );

  const sortedRules = useMemo(
    () => [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity),
    [pool.featuredRules],
  );

  const topRule = sortedRules[0];
  const secondaryRules = sortedRules.slice(1);

  const topFeaturedItems = useMemo(() => {
    if (!topRule) return [];
    return topRule.upItemIds
      .map((id) => itemMap.get(id))
      .filter((item): item is ItemDef => Boolean(item));
  }, [topRule, itemMap]);

  const secondaryItems = useMemo(() => {
    const out: Array<{ item: ItemDef; chance: number; selectable?: boolean }> = [];
    const seen = new Set(topFeaturedItems.map((i) => i.id));
    for (const rule of secondaryRules) {
      for (const id of rule.upItemIds) {
        if (seen.has(id)) continue;
        const item = itemMap.get(id);
        if (item) {
          seen.add(id);
          out.push({ item, chance: rule.chance, selectable: rule.selectable });
        }
      }
    }
    return out;
  }, [secondaryRules, itemMap, topFeaturedItems]);

  const canSelectTop = Boolean(topRule && (topRule.selectable || pool.fate?.rarity === topRule.rarity));
  const selectedTopId = topRule ? state.selections[selectionKey(pool, topRule.rarity)] || topRule.upItemIds[0] : '';
  const fatePoints = topRule && pool.fate?.rarity === topRule.rarity ? state.fatePoints[fateKey(pool, topRule.rarity)] || 0 : 0;

  return (
    <section className="banner-hero" style={{ ['--accent' as string]: pool.accent }}>
      <BannerArt accent={pool.accent} seedText={`${pool.id}-${pool.name}`} />
      <div className="hero-overlay" />
      <div className="hero-content">
        <div className="hero-top-row">
          <div className="hero-badges">
            <span className="glass-badge">{pool.tagline || pool.subtitle}</span>
            {sharedPoolCount > 1 && poolHasPityTrack && (
              <span className="glass-badge accent">与同组 {sharedPoolCount - 1} 个池共享保底</span>
            )}
            {closed && <span className="glass-badge danger">卡池已关闭</span>}
          </div>
          <button
            type="button"
            className="hero-info-btn"
            onClick={onOpenPoolInfo}
            title="查看当前卡池概率详情与规则说明"
          >
            <Info size={14} />
            <span>规则与概率</span>
          </button>
        </div>

        <div className="hero-headline">
          <h1>{pool.name}</h1>
          <p className="hero-subtitle">{pool.subtitle}</p>
        </div>

        {topFeaturedItems.length > 0 && (
          <div className="hero-up-showcase">
            {canSelectTop && (
              <div className="hero-select-hint">
                {pool.fate
                  ? `点击下方武器卡片即可切换定轨（当前命定值 ${fatePoints}/${pool.fate.maxPoints}，切换将清零）`
                  : '点击下方卡片切换必得自选目标'}
              </div>
            )}

            <div className="hero-feature-cards">
              {topFeaturedItems.map((item) => {
                const color = rarityColor(item.rarity);
                const fitClass = item.imageFit && item.imageFit !== 'contain' ? `fit-${item.imageFit}` : '';
                const isSelected = canSelectTop && selectedTopId === item.id;
                const overrideChip = topRule ? pityChipOverrides[topRule.rarity] : undefined;
                const rateText = topRule?.selectable
                  ? '自选必得'
                  : overrideChip
                    ? overrideChip.split('·')[0].trim()
                    : topRule
                      ? `${Math.round(topRule.chance * 100)}% UP`
                      : 'UP';

                const cardBody = (
                  <>
                    <div className="feature-top">
                      <span className="feature-rarity" style={{ color }}>
                        {'★'.repeat(Math.min(item.rarity, 6))}
                      </span>
                      {isSelected && (
                        <span className="feature-selected-pill">
                          <Check size={12} /> {pool.fate ? `定轨 ${fatePoints}/${pool.fate.maxPoints}` : '已选'}
                        </span>
                      )}
                    </div>
                    <div className="feature-media-row">
                      {item.imageUrl && !failedImages.has(item.id) ? (
                        <div className="feature-portrait">
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className={fitClass}
                            onError={() =>
                              setFailedImages((prev) => {
                                const next = new Set(prev);
                                next.add(item.id);
                                return next;
                              })
                            }
                          />
                        </div>
                      ) : (
                        <div className="feature-monogram">{monogram(item.name)}</div>
                      )}
                      <div className="feature-text">
                        <strong title={item.name}>{item.name}</strong>
                        <span>
                          {item.categoryLabel || item.category} · {rateText}
                        </span>
                      </div>
                    </div>
                  </>
                );

                return canSelectTop ? (
                  <button
                    type="button"
                    key={item.id}
                    className={`feature-sigil-card selectable ${isSelected ? 'selected' : ''}`}
                    style={{ ['--feature-color' as string]: color }}
                    onClick={() => topRule && onSetSelection(topRule.rarity, item.id)}
                  >
                    {cardBody}
                  </button>
                ) : (
                  <div
                    className="feature-sigil-card"
                    key={item.id}
                    style={{ ['--feature-color' as string]: color }}
                  >
                    {cardBody}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {(secondaryItems.length > 0 || pluginControls.length > 0) && (
          <div className="hero-secondary-row">
            {secondaryItems.length > 0 && (
              <div className="secondary-up-strip" aria-label="陪跑 UP">
                <span className="secondary-up-label">
                  {secondaryItems[0].item.rarity}★ UP
                </span>
                {secondaryItems.map(({ item }) => {
                  const fitClass = item.imageFit && item.imageFit !== 'contain' ? `fit-${item.imageFit}` : '';
                  return (
                    <span className="secondary-up-chip" key={item.id} title={item.name}>
                      {item.imageUrl && (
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
                      )}
                      <span>{item.name}</span>
                    </span>
                  );
                })}
              </div>
            )}

            {pluginControls.length > 0 && (
              <button
                type="button"
                className="plugin-trigger-pill"
                onClick={onOpenPluginConfig}
              >
                <Sparkles size={14} />
                <span>
                  {pluginControls.map((g) => g.title).join(' / ')} · 点击调整
                </span>
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
