import { Plus } from 'lucide-react';
import type { BannerConfig, BannerPack } from '../../engine/types';

export function WorkshopQuickTab({
  draftObj,
  currentPool,
  autoBalanceLowest,
  onToggleAutoBalance,
  onRateChange,
  onNormalizeRates,
  applyDraft,
  mutatePool,
}: {
  draftObj: BannerPack;
  currentPool: BannerConfig;
  autoBalanceLowest: boolean;
  onToggleAutoBalance: (next: boolean) => void;
  onRateChange: (rarity: number, nextPercent: number) => void;
  onNormalizeRates: () => void;
  applyDraft: (mutator: (draft: BannerPack) => void) => void;
  mutatePool: (mutator: (pool: BannerConfig) => void) => void;
}) {
  const unusedPityRarity = Object.keys(currentPool.baseRates)
    .map(Number)
    .sort((a, b) => b - a)
    .find((r) => !currentPool.pityRules.some((pr) => pr.rarity === r));

  const unusedFeaturedRarity = Object.keys(currentPool.baseRates)
    .map(Number)
    .sort((a, b) => b - a)
    .find((r) => !currentPool.featuredRules.some((fr) => fr.rarity === r));

  const rateSumPercent = Object.values(currentPool.baseRates).reduce((a, b) => a + b, 0) * 100;

  return (
    <div className="workshop-quick-grid">
      {/* 1. 当期 UP 与大小保底 */}
      <section className="panel-card form-section">
        <div className="panel-title-row">
          <div>
            <h2>当期 UP 与不歪概率</h2>
            <p>直接修改当期 UP 名称、UP 概率，以及是否启用“歪后下次必中”。</p>
          </div>
          <label className="inline-pool-name">
            <span className="muted small-text">卡池名</span>
            <input
              value={currentPool.name}
              onChange={(e) => mutatePool((p) => { p.name = e.target.value; })}
            />
          </label>
        </div>

        {currentPool.featuredRules.map((rule, index) => {
          const itemsOfTier = draftObj.items.filter(
            (item) => currentPool.itemIds.includes(item.id) && item.rarity === rule.rarity,
          );
          return (
            <div className="sub-rule-card" key={rule.rarity}>
              <div className="sub-rule-title">
                <strong>{currentPool.rarityLabels[String(rule.rarity)] || `${rule.rarity}★`} UP 设置</strong>
                <button
                  type="button"
                  className="link-button danger-text"
                  onClick={() => mutatePool((p) => { p.featuredRules.splice(index, 1); })}
                >
                  移除此 UP
                </button>
              </div>

              {/* 当期 UP 物品直接改名 */}
              <div className="up-rename-list">
                {rule.upItemIds.map((upId) => {
                  const upItem = draftObj.items.find((i) => i.id === upId);
                  if (!upItem) return null;
                  return (
                    <label className="up-rename-row" key={upId}>
                      <span className="up-tag-pill">UP</span>
                      <input
                        value={upItem.name}
                        aria-label="修改 UP 名称"
                        onChange={(e) =>
                          applyDraft((next) => {
                            const target = next.items.find((i) => i.id === upId);
                            if (target) target.name = e.target.value;
                          })
                        }
                      />
                    </label>
                  );
                })}
              </div>

              <div className="up-rate-controls">
                <div className="quick-rate-chips">
                  {[50, 75, 100].map((pct) => (
                    <button
                      type="button"
                      key={pct}
                      className={`chip ${Math.round(rule.chance * 100) === pct && !rule.selectable ? 'active-chip' : ''}`}
                      disabled={rule.selectable}
                      onClick={() =>
                        mutatePool((p) => {
                          p.featuredRules[index].chance = pct / 100;
                        })
                      }
                    >
                      {pct}% UP
                    </button>
                  ))}
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={100}
                    style={{ width: 76, padding: '4px 8px', fontSize: 'var(--fs-xs)' }}
                    value={Number((rule.chance * 100).toFixed(2))}
                    disabled={rule.selectable}
                    onChange={(e) =>
                      mutatePool((p) => {
                        p.featuredRules[index].chance =
                          Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100;
                      })
                    }
                  />
                  <span className="muted small-text">%</span>
                </div>

                <div className="inline-toggles">
                  <label className="checkbox-inline compact-label">
                    <input
                      type="checkbox"
                      checked={rule.guaranteeEnabled}
                      onChange={(e) =>
                        mutatePool((p) => {
                          p.featuredRules[index].guaranteeEnabled = e.target.checked;
                        })
                      }
                    />
                    歪后下次必中 UP
                  </label>
                  <label className="checkbox-inline compact-label">
                    <input
                      type="checkbox"
                      checked={Boolean(rule.selectable)}
                      onChange={(e) =>
                        mutatePool((p) => {
                          p.featuredRules[index].selectable = e.target.checked;
                        })
                      }
                    />
                    玩家自选必得
                  </label>
                </div>
              </div>

              <details className="compact-sub-details">
                <summary>更换本档 UP 名单（已选 {rule.upItemIds.length} 个）</summary>
                <div className="up-check-list" style={{ marginTop: 8 }}>
                  {itemsOfTier.slice(0, 50).map((item) => (
                    <label key={item.id} className="checkbox-pill">
                      <input
                        type="checkbox"
                        checked={rule.upItemIds.includes(item.id)}
                        onChange={(e) =>
                          mutatePool((p) => {
                            const list = p.featuredRules[index].upItemIds;
                            p.featuredRules[index].upItemIds = e.target.checked
                              ? [...new Set([...list, item.id])]
                              : list.filter((id) => id !== item.id);
                          })
                        }
                      />
                      {item.name}
                    </label>
                  ))}
                </div>
              </details>
            </div>
          );
        })}

        <button
          type="button"
          className="button ghost small"
          disabled={unusedFeaturedRarity === undefined}
          onClick={() => {
            if (unusedFeaturedRarity === undefined) return;
            const upId = currentPool.itemIds.find(
              (id) => draftObj.items.find((i) => i.id === id)?.rarity === unusedFeaturedRarity,
            );
            if (upId) {
              mutatePool((p) => {
                p.featuredRules.push({
                  rarity: unusedFeaturedRarity,
                  upItemIds: [upId],
                  chance: 0.5,
                  guaranteeEnabled: true,
                });
              });
            }
          }}
        >
          <Plus size={14} />{' '}
          {unusedFeaturedRarity !== undefined
            ? `添加 ${currentPool.rarityLabels[String(unusedFeaturedRarity)] || `${unusedFeaturedRarity}★`} UP`
            : '各星级均已配置 UP'}
        </button>
      </section>

      {/* 2. 基础出货概率 */}
      <section className="panel-card form-section">
        <div className="panel-title-row">
          <div>
            <h2>各星级基础出率</h2>
            <p>
              当前合计：
              <strong style={{ color: Math.abs(rateSumPercent - 100) < 0.01 ? '#67e3ad' : '#ff7789' }}>
                {rateSumPercent.toFixed(2)}%
              </strong>
            </p>
          </div>
          <div className="inline-actions">
            <label className="checkbox-inline compact-label">
              <input
                type="checkbox"
                checked={autoBalanceLowest}
                onChange={(e) => onToggleAutoBalance(e.target.checked)}
              />
              自动用最低星补足 100%
            </label>
            {!autoBalanceLowest && (
              <button type="button" className="button ghost tiny" onClick={onNormalizeRates}>
                归一到 100%
              </button>
            )}
          </div>
        </div>
        <div className="rates-editor-grid">
          {Object.keys(currentPool.baseRates)
            .map(Number)
            .sort((a, b) => b - a)
            .map((rarity) => {
              const lowest = Math.min(...Object.keys(currentPool.baseRates).map(Number));
              return (
                <label className="field-block" key={rarity}>
                  <span>
                    {currentPool.rarityLabels[String(rarity)] || `${rarity}★`}（%）
                    {autoBalanceLowest && rarity === lowest ? ' · 自动补足' : ''}
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="100"
                    disabled={autoBalanceLowest && rarity === lowest}
                    value={Number(((currentPool.baseRates[String(rarity)] || 0) * 100).toFixed(4))}
                    onChange={(e) => onRateChange(rarity, Number(e.target.value) || 0)}
                  />
                </label>
              );
            })}
        </div>
      </section>

      {/* 3. 核心抽数保底 */}
      <section className="panel-card form-section">
        <div className="panel-title-row">
          <div>
            <h2>硬保底与软保底递增</h2>
            <p>配置多少抽必出，以及从第几抽开始逐步提升出金率。</p>
          </div>
        </div>

        {currentPool.pityRules.map((rule, index) => (
          <div className="sub-rule-card" key={rule.rarity}>
            <div className="sub-rule-title">
              <strong>{currentPool.rarityLabels[String(rule.rarity)] || `${rule.rarity}★`} 保底</strong>
              <button
                type="button"
                className="link-button danger-text"
                onClick={() => mutatePool((p) => { p.pityRules.splice(index, 1); })}
              >
                删除
              </button>
            </div>
            <div className="field-grid-3">
              <label className="field-block">
                <span>硬保底（第几抽必出）</span>
                <input
                  type="number"
                  min={1}
                  value={rule.hardLimit ?? ''}
                  placeholder="无"
                  onChange={(e) =>
                    mutatePool((p) => {
                      p.pityRules[index].hardLimit = e.target.value ? Number(e.target.value) : undefined;
                    })
                  }
                />
              </label>
              <label className="field-block">
                <span>软保底起始抽</span>
                <input
                  type="number"
                  min={1}
                  value={rule.softStartAt ?? ''}
                  placeholder="未开启"
                  onChange={(e) =>
                    mutatePool((p) => {
                      p.pityRules[index].softStartAt = e.target.value ? Number(e.target.value) : undefined;
                    })
                  }
                />
              </label>
              <label className="field-block">
                <span>每抽增加（%）</span>
                <input
                  type="number"
                  step="0.5"
                  min={0.01}
                  value={rule.softStep !== undefined ? Number((rule.softStep * 100).toFixed(4)) : ''}
                  placeholder="如 6"
                  onChange={(e) =>
                    mutatePool((p) => {
                      p.pityRules[index].softStep = e.target.value ? Number(e.target.value) / 100 : undefined;
                    })
                  }
                />
              </label>
            </div>
          </div>
        ))}

        <button
          type="button"
          className="button ghost small"
          disabled={unusedPityRarity === undefined}
          onClick={() => {
            if (unusedPityRarity === undefined) return;
            mutatePool((p) => {
              p.pityRules.push({ rarity: unusedPityRarity, hardLimit: 90 });
            });
          }}
        >
          <Plus size={14} />{' '}
          {unusedPityRarity !== undefined
            ? `添加 ${currentPool.rarityLabels[String(unusedPityRarity)] || `${unusedPityRarity}★`} 保底`
            : '所有星级均已配置保底'}
        </button>
      </section>
    </div>
  );
}
