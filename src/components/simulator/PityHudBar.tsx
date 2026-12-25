import { useEffect, useMemo, useRef, useState } from 'react';
import { Pencil, ShieldCheck, Sliders } from 'lucide-react';
import { fateKey, guaranteeKey, resolveTierDetails } from '../../engine/engine';
import type { PluginEditableField, PluginMetricCard } from '../../engine/plugins';
import type { BannerConfig, EngineState } from '../../engine/types';
import { percent, rarityColor } from '../../utils/format';

export function PityHudBar({
  pool,
  state,
  pluginMetrics,
  pluginEditableFields,
  onQuickSetPity,
  onToggleGuarantee,
  onQuickSetFatePoints,
  onSaveDraft,
  onOpenFullEditor,
}: {
  pool: BannerConfig;
  state: EngineState;
  pluginMetrics: PluginMetricCard[];
  pluginEditableFields: PluginEditableField[];
  onQuickSetPity: (rarity: number, value: number) => void;
  onToggleGuarantee: (rarity: number) => void;
  onQuickSetFatePoints: (rarity: number, points: number) => void;
  onSaveDraft: (next: EngineState) => void;
  onOpenFullEditor: () => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setOpen(false);
  }, [pool.id]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const tierDetails = useMemo(() => resolveTierDetails(pool, state), [pool, state]);
  const pityDetails = useMemo(
    () =>
      tierDetails
        .filter((d) => pool.pityRules.some((r) => r.rarity === d.rarity))
        .sort((a, b) => b.rarity - a.rarity),
    [tierDetails, pool.pityRules],
  );

  const topPoolRarity = useMemo(() => Math.max(...Object.keys(pool.baseRates).map(Number)), [pool.baseRates]);
  const topRulePity = pityDetails[0]?.rarity === topPoolRarity ? pityDetails[0] : null;
  const primaryPity = topRulePity;
  const secondaryPities = topRulePity ? pityDetails.slice(1) : pityDetails;
  const primaryPluginMetric = !primaryPity && pluginMetrics.length > 0 ? pluginMetrics[0] : null;
  const remainingPluginMetrics = primaryPluginMetric ? pluginMetrics.slice(1) : pluginMetrics;

  const primaryFeatured = useMemo(() => {
    if (primaryPity) return pool.featuredRules.find((f) => f.rarity === primaryPity.rarity);
    return [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
  }, [pool.featuredRules, primaryPity]);

  const primaryGuaranteed = Boolean(
    primaryFeatured?.guaranteeEnabled && state.guarantee[guaranteeKey(pool, primaryFeatured)],
  );

  const fatePoints = pool.fate ? state.fatePoints[fateKey(pool, pool.fate.rarity)] || 0 : 0;

  const firstTenFloorStatus = useMemo(() => {
    if (!pool.firstTenFloor) return null;
    const { rarity, withinPulls } = pool.firstTenFloor;
    const pulls = state.poolPulls[pool.id] || 0;
    const met = Boolean(state.floorMet?.[pool.id]) || pulls >= withinPulls;
    return {
      label: `前${withinPulls}抽${pool.rarityLabels[String(rarity)] || `${rarity}★`}`,
      value: met ? '已完成' : `${pulls}/${withinPulls}`,
      met,
    };
  }, [pool, state]);

  const primaryColor = primaryPity ? rarityColor(primaryPity.rarity) : '#f6c453';
  const primaryProgress = primaryPity?.hardLimit
    ? Math.min(100, (primaryPity.pityCounter / primaryPity.hardLimit) * 100)
    : primaryPity?.softStartAt
      ? Math.min(100, (primaryPity.pityCounter / (primaryPity.softStartAt + 40)) * 100)
      : 0;
  const inSoftPity = Boolean(
    primaryPity?.softStartAt && primaryPity.pityCounter + 1 >= primaryPity.softStartAt,
  );

  const applyPluginField = (field: PluginEditableField, value: number | boolean) => {
    const next = structuredClone(state);
    field.apply(next, value);
    onSaveDraft(next);
  };

  return (
    <div className="pity-hud-wrap" ref={wrapRef}>
      <div className="pity-hud-bar" role="region" aria-label="保底进度条">
        {primaryPity ? (
          <button
            type="button"
            className="hud-pity-main"
            onClick={() => setOpen((v) => !v)}
            title="点击直接修改垫刀与保底进度"
          >
            <div className="hud-pity-top">
              <span className="hud-tier-tag" style={{ color: primaryColor }}>
                {pool.rarityLabels[String(primaryPity.rarity)] || `${primaryPity.rarity}★`} 垫刀
              </span>
              <strong className="hud-pity-counter">
                {primaryPity.pityCounter}
                {primaryPity.hardLimit ? <small> / {primaryPity.hardLimit}</small> : <small> 抽</small>}
              </strong>
              <span className={`hud-next-rate ${inSoftPity ? 'soft-active' : ''}`}>
                下抽 {percent(primaryPity.marginalProbability, primaryPity.marginalProbability < 0.1 ? 2 : 1)}
              </span>
            </div>
            <div className="progress-track hud-track">
              <div
                className="progress-fill"
                style={{ width: `${primaryProgress}%`, background: inSoftPity ? '#ffbe55' : primaryColor }}
              />
            </div>
          </button>
        ) : primaryPluginMetric ? (
          <button
            type="button"
            className="hud-pity-main"
            onClick={() => setOpen((v) => !v)}
            title="点击直接修改保底进度"
          >
            <div className="hud-pity-top">
              <span className="hud-tier-tag" style={{ color: primaryPluginMetric.accent || '#f6c453' }}>
                {primaryPluginMetric.shortLabel || primaryPluginMetric.title}
              </span>
              <strong className="hud-pity-counter">
                {primaryPluginMetric.value}
                {primaryPluginMetric.unit ? <small> {primaryPluginMetric.unit}</small> : null}
              </strong>
              {primaryPluginMetric.subtitle && (
                <span className={`hud-next-rate ${primaryPluginMetric.badge?.tone === 'gold' ? 'soft-active' : ''}`}>
                  {primaryPluginMetric.subtitle}
                </span>
              )}
            </div>
            {primaryPluginMetric.progress !== undefined && (
              <div className="progress-track hud-track">
                <div
                  className="progress-fill"
                  style={{
                    width: `${Math.min(100, Math.max(0, primaryPluginMetric.progress))}%`,
                    background: primaryPluginMetric.accent || '#f6c453',
                  }}
                />
              </div>
            )}
          </button>
        ) : null}

        <div className="hud-pills-group">
          {primaryFeatured?.guaranteeEnabled && (
            <button
              type="button"
              className={`hud-pill guarantee-pill ${primaryGuaranteed ? 'is-guaranteed' : ''}`}
              onClick={() => onToggleGuarantee(primaryFeatured.rarity)}
              title="点击一键切换小保底 / 大保底"
            >
              <ShieldCheck size={13} />
              <span>
                {primaryGuaranteed
                  ? '大保底 · 必中 UP'
                  : `小保底 ${Math.round(primaryFeatured.chance * 100)}%`}
              </span>
            </button>
          )}

          {pool.fate && (
            <button
              type="button"
              className={`hud-pill fate-pill ${fatePoints >= pool.fate.maxPoints ? 'is-guaranteed' : ''}`}
              onClick={() =>
                onQuickSetFatePoints(pool.fate!.rarity, (fatePoints + 1) % (pool.fate!.maxPoints + 1))
              }
              title="点击切换定轨命定值"
            >
              命定 {fatePoints}/{pool.fate.maxPoints}
            </button>
          )}

          {secondaryPities.map((sec) => (
            <button
              type="button"
              key={`sec-${sec.rarity}`}
              className="hud-pill muted-pill"
              onClick={() => setOpen((v) => !v)}
              title="点击修改垫刀"
            >
              {pool.rarityLabels[String(sec.rarity)] || `${sec.rarity}★`} {sec.pityCounter}/{sec.hardLimit ?? '—'}
            </button>
          ))}

          {firstTenFloorStatus && !firstTenFloorStatus.met && (
            <button
              type="button"
              className="hud-pill info-pill"
              onClick={() => setOpen((v) => !v)}
              title="本池前 10 抽内必出高星（限一次）"
            >
              {firstTenFloorStatus.label} {firstTenFloorStatus.value}
            </button>
          )}

          {remainingPluginMetrics.map((m) => (
            <button
              type="button"
              key={m.id}
              className={`hud-pill tone-${m.badge?.tone || 'neutral'}`}
              onClick={() => setOpen((v) => !v)}
              title={`${m.title}：${m.subtitle || ''} ${m.detail || ''}`.trim()}
            >
              <span>{m.shortLabel || m.title}</span>
              <strong>
                {m.value}
                {m.unit ? m.unit.replace(/\s+/g, '') : ''}
              </strong>
            </button>
          ))}

          <button
            type="button"
            className={`hud-edit-btn ${open ? 'active' : ''}`}
            onClick={() => setOpen((v) => !v)}
            title="修改垫刀与保底状态"
            aria-label="修改垫刀与保底状态"
          >
            <Pencil size={13} />
            <span className="hide-on-mobile">改进度</span>
          </button>
        </div>
      </div>

      {open && (
        <div className="pity-inline-popover" role="dialog" aria-label="快捷修改垫刀与保底">
          <div className="pity-pop-grid">
            {pityDetails.map((detail) => {
              const max = detail.hardLimit ? detail.hardLimit - 1 : 999;
              const label = pool.rarityLabels[String(detail.rarity)] || `${detail.rarity}★`;
              return (
                <div className="pity-pop-section" key={detail.rarity}>
                  <div className="pity-pop-row">
                    <strong>{label} 已垫抽数</strong>
                    <div className="pity-stepper">
                      <button
                        type="button"
                        className="chip"
                        onClick={() => onQuickSetPity(detail.rarity, Math.max(0, detail.pityCounter - 10))}
                      >
                        -10
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={max}
                        aria-label={`${label}已垫抽数`}
                        value={detail.pityCounter}
                        onChange={(e) => onQuickSetPity(detail.rarity, Number(e.target.value))}
                      />
                      <button
                        type="button"
                        className="chip"
                        onClick={() => onQuickSetPity(detail.rarity, Math.min(max, detail.pityCounter + 10))}
                      >
                        +10
                      </button>
                      <button
                        type="button"
                        className="chip"
                        onClick={() => onQuickSetPity(detail.rarity, 0)}
                      >
                        归零
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {primaryFeatured?.guaranteeEnabled && (
              <div className="pity-pop-section">
                <div className="pity-pop-row">
                  <strong>当前 UP 保底状态</strong>
                  <div className="segmented compact">
                    <button
                      type="button"
                      className={!primaryGuaranteed ? 'active' : ''}
                      onClick={() => primaryGuaranteed && onToggleGuarantee(primaryFeatured.rarity)}
                    >
                      小保底 {Math.round(primaryFeatured.chance * 100)}%
                    </button>
                    <button
                      type="button"
                      className={primaryGuaranteed ? 'active' : ''}
                      onClick={() => !primaryGuaranteed && onToggleGuarantee(primaryFeatured.rarity)}
                    >
                      大保底必中
                    </button>
                  </div>
                </div>
              </div>
            )}

            {pool.fate && (
              <div className="pity-pop-section">
                <div className="pity-pop-row">
                  <strong>定轨命定值</strong>
                  <div className="segmented compact">
                    {Array.from({ length: pool.fate.maxPoints + 1 }, (_, pt) => (
                      <button
                        type="button"
                        key={pt}
                        className={fatePoints === pt ? 'active' : ''}
                        onClick={() => onQuickSetFatePoints(pool.fate!.rarity, pt)}
                      >
                        {pt}/{pool.fate!.maxPoints}
                        {pt === pool.fate!.maxPoints ? ' 必中' : ''}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {pluginEditableFields.map((field) => (
              <div className="pity-pop-section" key={field.id}>
                <div className="pity-pop-row">
                  <strong title={field.hint}>{field.label}</strong>
                  {field.type === 'boolean' ? (
                    <input
                      type="checkbox"
                      checked={Boolean(field.value)}
                      onChange={(e) => applyPluginField(field, e.target.checked)}
                    />
                  ) : (
                    <input
                      type="number"
                      min={field.min ?? 0}
                      max={field.max ?? 9999}
                      value={Number(field.value) || 0}
                      onChange={(e) => applyPluginField(field, Number(e.target.value) || 0)}
                    />
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="pity-pop-foot">
            <span className="muted small-text">填 73 表示下一抽是第 74 抽</span>
            <button
              type="button"
              className="link-button"
              onClick={() => {
                setOpen(false);
                onOpenFullEditor();
              }}
            >
              <Sliders size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
              完整状态与资源编辑 →
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
