import { ShieldCheck } from 'lucide-react';
import { fateKey, guaranteeKey, resolveTierDetails, selectionKey } from '../../engine/engine';
import type { PluginControlGroup, PluginMetricCard } from '../../engine/plugins';
import type { BannerConfig, EngineState, ItemDef } from '../../engine/types';
import { percent, rarityColor } from '../../utils/format';

export function PityAndPluginPanel({
  pool,
  state,
  itemMap,
  pluginMetrics,
  pluginControls,
  pityChipOverrides,
  onSetSelection,
  onSetRawSelection,
}: {
  pool: BannerConfig;
  state: EngineState;
  itemMap: Map<string, ItemDef>;
  pluginMetrics: PluginMetricCard[];
  pluginControls: PluginControlGroup[];
  pityChipOverrides: Record<number, string>;
  onSetSelection: (rarity: number, itemId: string) => void;
  onSetRawSelection: (key: string, value: string) => void;
}) {
  const tierDetails = resolveTierDetails(pool, state);
  const pityDetails = tierDetails.filter((d) => pool.pityRules.some((r) => r.rarity === d.rarity));

  // 如果配置了 firstTenFloor（如明日方舟前 10 抽 5★+ 保底），透明展示实时窗口进度。
  const floorCard = (() => {
    if (!pool.firstTenFloor) return null;
    const { rarity, withinPulls } = pool.firstTenFloor;
    const pulls = state.poolPulls[pool.id] || 0;
    const met = Boolean(state.floorMet?.[pool.id]) || pulls >= withinPulls;
    const label = pool.rarityLabels[String(rarity)] || `${rarity}★`;
    return {
      id: 'first-ten-floor',
      title: `前 ${withinPulls} 抽 ${label}+ 保底`,
      value: met ? '已达成' : `${pulls}`,
      unit: met ? '' : `/ ${withinPulls} 抽`,
      subtitle: met ? '本池限一次保护已结束' : `至多再抽 ${Math.max(1, withinPulls - pulls)} 抽必出 ${label}+`,
      detail: '不属滚动 10 抽保底，每池仅限一次',
      footnote: `窗口末抽保留高档原本概率，低档概率并入 ${label} 并正常走 UP 判定`,
      progress: met ? 100 : Math.min(100, (pulls / withinPulls) * 100),
      accent: rarityColor(rarity),
      badge: met
        ? { label: '已触发/完结', tone: 'neutral' as const }
        : { label: '新手窗保护', tone: 'info' as const },
    };
  })();

  const allCustomMetrics: PluginMetricCard[] = [
    ...(floorCard ? [floorCard] : []),
    ...pluginMetrics,
  ];

  const hasSelectors = Boolean(pool.fate || pool.featuredRules.some((f) => f.selectable));

  return (
    <>
      {(pityDetails.length > 0 || allCustomMetrics.length > 0) && (
        <section className="pity-overview-grid" aria-label="保底与机制进度">
          {pityDetails.map((detail) => {
            const featured = pool.featuredRules.find((f) => f.rarity === detail.rarity);
            const guaranteed = featured?.guaranteeEnabled && Boolean(state.guarantee[guaranteeKey(pool, featured)]);
            const progress = detail.hardLimit ? Math.min(100, (detail.pityCounter / detail.hardLimit) * 100) : 0;
            const overrideText = pityChipOverrides[detail.rarity];
            const tierColor = rarityColor(detail.rarity);
            const guaranteeText = featured?.guaranteeEnabled
              ? guaranteed
                ? '下次出该档必为 UP'
                : overrideText
                  ? overrideText
                  : featured.includeUpInOffBranch
                    ? `非必得综合 UP ${(
                        100 *
                        (featured.chance +
                          (1 - featured.chance) /
                            Math.max(1, pool.itemIds.filter((id) => itemMap.get(id)?.rarity === detail.rarity).length))
                      ).toFixed(2)}%`
                    : `${(featured.chance * 100).toFixed(featured.chance === 1 ? 0 : 1)}% UP · 歪后必中`
              : featured
                ? featured.selectable
                  ? '100% 自选指定目标'
                  : `${(featured.chance * 100).toFixed(0)}% UP · 无歪后必中`
                : '无定向 UP 规则';

            return (
              <div
                className="pity-card panel-card"
                key={`pity-${detail.rarity}`}
                style={{ ['--tier-color' as string]: tierColor }}
              >
                <div className="pity-card-head">
                  <span className="tier-chip" style={{ background: `${tierColor}22`, color: tierColor }}>
                    {pool.rarityLabels[String(detail.rarity)] || `${detail.rarity} 档`}
                  </span>
                  <span className={`guarantee-chip ${guaranteed ? 'guaranteed' : ''}`}>
                    <ShieldCheck size={13} />
                    {guaranteeText}
                  </span>
                </div>
                <div className="pity-numbers">
                  <strong>
                    {detail.pityCounter}
                    <small>垫刀</small>
                  </strong>
                  <div>
                    <span>下一抽约 {percent(detail.marginalProbability, 2)}</span>
                    <small>
                      {detail.hardLimit
                        ? `至多第 ${detail.hardLimit} 抽必出${pool.rarityLabels[String(detail.rarity)] || ''}或以上`
                        : '未设硬保底'}
                    </small>
                  </div>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progress}%`, background: tierColor }} />
                </div>
                <p className="pity-footnote">
                  基础 {percent(detail.baseRate, 2)}
                  {detail.softStartAt
                    ? ` · 软保底第 ${detail.softStartAt} 抽起 +${percent(detail.softStep || 0, 1)}`
                    : ' · 未配置软保底'}
                  {featured ? ` · ${featured.guaranteeScope === 'banner' ? 'UP 状态仅本池' : 'UP 状态按组共享'}` : ''}
                </p>
              </div>
            );
          })}

          {allCustomMetrics.map((metric) => {
            const accent = metric.accent || '#63d8ff';
            return (
              <div className="pity-card panel-card" key={metric.id}>
                <div className="pity-card-head">
                  <span className="tier-chip" style={{ background: `${accent}22`, color: accent }}>
                    {metric.title}
                  </span>
                  {metric.badge && (
                    <span className={`plugin-badge tone-${metric.badge.tone || 'neutral'}`}>
                      {metric.badge.label}
                    </span>
                  )}
                </div>
                <div className="pity-numbers">
                  <strong>
                    {metric.value}
                    {metric.unit && <small>{metric.unit}</small>}
                  </strong>
                  <div>
                    {metric.subtitle && <span>{metric.subtitle}</span>}
                    {metric.detail && <small>{metric.detail}</small>}
                  </div>
                </div>
                {metric.progress !== undefined && (
                  <div className="progress-track">
                    <div
                      className="progress-fill"
                      style={{ width: `${Math.min(100, Math.max(0, metric.progress))}%`, background: accent }}
                    />
                  </div>
                )}
                {metric.footnote && <p className="pity-footnote">{metric.footnote}</p>}
              </div>
            );
          })}
        </section>
      )}

      {hasSelectors && (
        <section className="selection-bar panel-card">
          {pool.featuredRules
            .filter((f) => f.selectable || pool.fate?.rarity === f.rarity)
            .map((rule) => {
              const key = selectionKey(pool, rule.rarity);
              const currentSelection = state.selections[key] || rule.upItemIds[0];
              const fPoints = state.fatePoints[fateKey(pool, rule.rarity)] || 0;
              return (
                <div className="fate-selector-row" key={rule.rarity}>
                  <div>
                    <strong>
                      {pool.fate?.rarity === rule.rarity
                        ? `定轨目标（命定值 ${fPoints} / ${pool.fate.maxPoints}）`
                        : `${pool.rarityLabels[String(rule.rarity)]} 自选 UP 目标`}
                    </strong>
                    <p>
                      {pool.fate
                        ? '更换定轨目标会立即清空当前命定值，命定值仅在本池实例生效。'
                        : '命中该档时必定获得所选目标，更换目标不清空已累计保底。'}
                    </p>
                  </div>
                  <select
                    aria-label={pool.fate?.rarity === rule.rarity ? '选择定轨目标' : '选择自选 UP 目标'}
                    value={currentSelection}
                    onChange={(e) => onSetSelection(rule.rarity, e.target.value)}
                  >
                    {rule.upItemIds.map((id) => (
                      <option key={id} value={id}>
                        {itemMap.get(id)?.name || id}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
        </section>
      )}

      {pluginControls.map((group) => (
        <section className="panel-card plugin-config-panel" key={group.id}>
          {group.layout === 'inline' && group.slots.length === 1 ? (
            <div className="plugin-inline-control">
              <div>
                <strong>{group.title}</strong>
                {group.description && <p>{group.description}</p>}
              </div>
              <select
                aria-label={group.slots[0].label}
                value={group.slots[0].value}
                onChange={(e) => onSetRawSelection(group.slots[0].key, e.target.value)}
              >
                {group.slots[0].options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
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
            </>
          )}
        </section>
      ))}
    </>
  );
}
