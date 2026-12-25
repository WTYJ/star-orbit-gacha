import { useEffect, useState } from 'react';
import type { ItemDef, PullResult } from '../engine/types';
import { monogram, percent, rarityColor } from '../utils/format';

interface ItemCardProps {
  item: ItemDef;
  pull?: PullResult;
  count?: number;
  compact?: boolean;
  badge?: string;
  revealed?: boolean;
  animDelayMs?: number;
  noAnim?: boolean;
  showRates?: boolean;
}

export function ItemCard({
  item,
  pull,
  count,
  compact = false,
  badge,
  revealed = true,
  animDelayMs = 0,
  noAnim = false,
  showRates = false,
}: ItemCardProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [item.imageUrl]);

  const rarity = item.rarity;
  const color = rarityColor(rarity);
  const accent = item.accent || color;
  const stars = '★'.repeat(Math.min(rarity, 6));
  const showImg = Boolean(item.imageUrl) && !imgFailed;
  const gradId = `glow-${item.id.replace(/[^a-zA-Z0-9]/g, '')}`;
  const fitClass = item.imageFit && item.imageFit !== 'contain' ? `fit-${item.imageFit}` : '';

  if (!revealed) {
    return (
      <div
        className={`item-card unrevealed ${compact ? 'compact' : ''} ${noAnim ? 'no-anim' : ''}`}
        style={{ ['--rarity-color' as string]: color }}
      >
        <div className="card-back-sigil">✦</div>
        <span>点击揭晓</span>
      </div>
    );
  }

  return (
    <div
      className={`item-card rarity-${rarity} ${compact ? 'compact' : ''} ${pull?.isUp ? 'is-up' : ''} ${pull?.isFreeBonus ? 'is-free-bonus' : ''} ${noAnim ? 'no-anim' : ''}`}
      style={{
        ['--rarity-color' as string]: color,
        ['--item-accent' as string]: accent,
        animationDelay: !noAnim && animDelayMs > 0 ? `${animDelayMs}ms` : undefined,
      }}
    >
      <div className="item-card-glow" />
      <div className="item-card-topline">
        <span className="item-stars" style={{ color }}>{stars}</span>
        <span className="item-category">{item.categoryLabel || item.category}</span>
      </div>
      <div className="item-portrait">
        {showImg ? (
          <div className="item-img-frame">
            <img
              src={item.imageUrl}
              alt={item.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className={`item-portrait-img ${fitClass} ${item.category === 'weapon' || item.category === 'lightcone' ? 'weapon-img' : ''}`}
            />
          </div>
        ) : (
          <svg viewBox="0 0 120 130" aria-hidden="true">
            <defs>
              <radialGradient id={gradId} cx="50%" cy="35%" r="70%">
                <stop offset="0%" stopColor={accent} stopOpacity="0.55" />
                <stop offset="100%" stopColor="#0d1524" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect width="120" height="130" fill={`url(#${gradId})`} />
            <circle cx="60" cy="58" r="38" fill="none" stroke={accent} strokeOpacity="0.32" strokeWidth="1" />
            <text x="60" y="69" textAnchor="middle" fontSize="30" fontWeight="700" fill="#f4f7ff">
              {monogram(item.name)}
            </text>
          </svg>
        )}
        {item.limited && <span className="limited-pill">限定</span>}
        {(pull || badge || (count !== undefined && count > 1)) && (
          <div className="item-badges">
            {pull?.isFreeBonus && <span className="badge-free">加急</span>}
            {pull?.isNew && <span className="badge-new">NEW</span>}
            {pull?.isUp && <span className="badge-up">UP</span>}
            {badge && <span className="badge-tag">{badge}</span>}
            {!pull && count !== undefined && count > 1 && <span className="badge-tag">×{count}</span>}
          </div>
        )}
      </div>
      <div className="item-card-body">
        <strong title={item.name}>{item.name}</strong>
        {!compact && pull && showRates && (
          <div className="item-card-meta">
            <span>{pull.isFreeBonus ? '免费赠送抽' : `#${pull.seq}`}</span>
            <span>当抽 {percent(pull.tierRate, pull.tierRate < 0.01 ? 2 : 1)}</span>
          </div>
        )}
        {!compact && pull?.tags.length ? (
          <div className="item-tags">
            {pull.tags.slice(0, 2).map((tag, idx) => (
              <em key={`${tag}-${idx}`}>{tag}</em>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
