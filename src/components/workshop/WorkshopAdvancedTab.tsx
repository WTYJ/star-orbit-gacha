import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { listMechanicPlugins } from '../../engine/plugins';
import type { BannerConfig, BannerPack, PoolCategory } from '../../engine/types';
import { PluginOptionsEditor } from './PluginOptionsEditor';

export function WorkshopAdvancedTab({
  draftObj,
  currentPool,
  mutatePool,
}: {
  draftObj: BannerPack;
  currentPool: BannerConfig;
  mutatePool: (mutator: (pool: BannerConfig) => void) => void;
}) {
  const [selectedPluginToAdd, setSelectedPluginToAdd] = useState('');
  const registeredPlugins = useMemo(() => listMechanicPlugins(), []);

  return (
    <div className="workshop-quick-grid">
      <section className="panel-card form-section">
        <h2>基础属性与保底继承</h2>
        <div className="field-grid-3">
          <label className="field-block">
            <span>卡池分类</span>
            <select
              value={currentPool.poolCategory || 'limited'}
              onChange={(e) => mutatePool((p) => { p.poolCategory = e.target.value as PoolCategory; })}
            >
              <option value="limited">限定/活动</option>
              <option value="collab">联动</option>
              <option value="weapon">武器/装备</option>
              <option value="special">特别/庆典</option>
              <option value="standard">常驻</option>
              <option value="newbie">新手</option>
            </select>
          </label>
          <label className="field-block">
            <span>抽卡按钮动词</span>
            <input
              value={currentPool.pullActionLabel || ''}
              placeholder="如 祈愿 / 跃迁 / 寻访"
              onChange={(e) => mutatePool((p) => { p.pullActionLabel = e.target.value || undefined; })}
            />
          </label>
          <label className="field-block">
            <span>共享保底分组标识</span>
            <input
              value={currentPool.carryGroup || ''}
              placeholder="留空表示独立保底"
              onChange={(e) => mutatePool((p) => { p.carryGroup = e.target.value || undefined; })}
              list="carry-groups"
            />
            <datalist id="carry-groups">
              {draftObj.pools.map((p) => (
                <option key={p.id} value={p.carryGroup || p.id} />
              ))}
            </datalist>
          </label>
        </div>

        <div className="sub-rule-card">
          <div className="switch-row">
            <div>
              <strong>每池前 N 抽保底（仅触发一次）</strong>
              <small>例如明日方舟每池前 10 抽内必得 5★ 或以上</small>
            </div>
            <input
              type="checkbox"
              checked={Boolean(currentPool.firstTenFloor)}
              onChange={(e) =>
                mutatePool((p) => {
                  if (!e.target.checked) delete p.firstTenFloor;
                  else {
                    const rarities = Object.keys(p.baseRates).map(Number).sort((a, b) => b - a);
                    p.firstTenFloor = { rarity: rarities[1] ?? rarities[0] ?? 5, withinPulls: 10 };
                  }
                })
              }
            />
          </div>
          {currentPool.firstTenFloor && (
            <div className="field-grid-2">
              <label className="field-block">
                <span>最低保底星级</span>
                <select
                  value={currentPool.firstTenFloor.rarity}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.firstTenFloor) p.firstTenFloor.rarity = Number(e.target.value);
                    })
                  }
                >
                  {Object.keys(currentPool.baseRates)
                    .map(Number)
                    .sort((a, b) => b - a)
                    .map((r) => (
                      <option key={r} value={r}>
                        {currentPool.rarityLabels[String(r)] || `${r}★`}
                      </option>
                    ))}
                </select>
              </label>
              <label className="field-block">
                <span>前多少抽内触发</span>
                <input
                  type="number"
                  min={1}
                  value={currentPool.firstTenFloor.withinPulls}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.firstTenFloor) {
                        p.firstTenFloor.withinPulls = Math.max(1, Number(e.target.value) || 1);
                      }
                    })
                  }
                />
              </label>
            </div>
          )}
        </div>
      </section>

      <section className="panel-card form-section">
        <h2>定轨、井兑换、折扣与限次</h2>

        <div className="sub-rule-card">
          <div className="switch-row">
            <div>
              <strong>双 UP 武器定轨（命定值）</strong>
              <small>未抽中定轨目标时累计命定值，满值下金必得</small>
            </div>
            <input
              type="checkbox"
              checked={Boolean(currentPool.fate)}
              onChange={(e) =>
                mutatePool((p) => {
                  if (!e.target.checked) delete p.fate;
                  else {
                    const top = [...p.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
                    p.fate = { rarity: top?.rarity ?? 5, maxPoints: 1 };
                  }
                })
              }
            />
          </div>
          {currentPool.fate && (
            <label className="field-block">
              <span>命定值满值</span>
              <input
                type="number"
                min={1}
                value={currentPool.fate.maxPoints}
                onChange={(e) =>
                  mutatePool((p) => {
                    if (p.fate) p.fate.maxPoints = Math.max(1, Number(e.target.value) || 1);
                  })
                }
              />
            </label>
          )}
        </div>

        <div className="sub-rule-card">
          <div className="switch-row">
            <div>
              <strong>井 / 兑换点数</strong>
              <small>满额可直接兑换指定角色</small>
            </div>
            <input
              type="checkbox"
              checked={Boolean(currentPool.spark)}
              onChange={(e) =>
                mutatePool((p) => {
                  if (!e.target.checked) delete p.spark;
                  else {
                    const topRule = [...p.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
                    const topItem = topRule?.upItemIds[0] || p.itemIds[0];
                    p.spark = { cost: 200, pointsPerPull: 1, targetItemIds: [topItem], scope: 'banner' };
                  }
                })
              }
            />
          </div>
          {currentPool.spark && (
            <div className="field-grid-3">
              <label className="field-block">
                <span>兑换所需点数</span>
                <input
                  type="number"
                  min={1}
                  value={currentPool.spark.cost}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.spark) p.spark.cost = Math.max(1, Number(e.target.value) || 1);
                    })
                  }
                />
              </label>
              <label className="field-block">
                <span>每抽获得点数</span>
                <input
                  type="number"
                  step="0.5"
                  min={0.1}
                  value={currentPool.spark.pointsPerPull}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.spark) p.spark.pointsPerPull = Math.max(0.1, Number(e.target.value) || 1);
                    })
                  }
                />
              </label>
              <label className="field-block">
                <span>点数范围</span>
                <select
                  value={currentPool.spark.scope}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.spark) p.spark.scope = e.target.value as 'banner' | 'carryGroup';
                    })
                  }
                >
                  <option value="banner">仅当前池</option>
                  <option value="carryGroup">同组卡池共享</option>
                </select>
              </label>
            </div>
          )}
        </div>

        <div className="sub-rule-card">
          <div className="switch-row">
            <div>
              <strong>前几次十连打折</strong>
            </div>
            <input
              type="checkbox"
              checked={Boolean(currentPool.tenPullDiscount)}
              onChange={(e) =>
                mutatePool((p) => {
                  if (!e.target.checked) delete p.tenPullDiscount;
                  else {
                    const cid = Object.keys(p.cost.ten || p.cost.single)[0];
                    p.tenPullDiscount = { currencyId: cid, count: 5, costPerTen: 8, scope: 'banner' };
                  }
                })
              }
            />
          </div>
          {currentPool.tenPullDiscount && (
            <div className="field-grid-3">
              <label className="field-block">
                <span>消耗货币</span>
                <select
                  value={currentPool.tenPullDiscount.currencyId}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.tenPullDiscount) p.tenPullDiscount.currencyId = e.target.value;
                    })
                  }
                >
                  {draftObj.currencies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-block">
                <span>优惠次数</span>
                <input
                  type="number"
                  min={1}
                  value={currentPool.tenPullDiscount.count}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.tenPullDiscount) p.tenPullDiscount.count = Math.max(1, Number(e.target.value) || 1);
                    })
                  }
                />
              </label>
              <label className="field-block">
                <span>折后单次十连花费</span>
                <input
                  type="number"
                  min={0}
                  value={currentPool.tenPullDiscount.costPerTen}
                  onChange={(e) =>
                    mutatePool((p) => {
                      if (p.tenPullDiscount) {
                        p.tenPullDiscount.costPerTen = Math.max(0, Number(e.target.value) || 0);
                      }
                    })
                  }
                />
              </label>
            </div>
          )}
        </div>

        <div className="sub-rule-card">
          <strong>新手池上限与关池条件</strong>
          <div className="field-grid-2">
            <label className="field-block">
              <span>总抽数上限（留空不限）</span>
              <input
                type="number"
                min={1}
                value={currentPool.lifecycle?.maxPulls ?? ''}
                onChange={(e) =>
                  mutatePool((p) => {
                    p.lifecycle = {
                      ...(p.lifecycle || {}),
                      maxPulls: e.target.value ? Number(e.target.value) : undefined,
                    };
                  })
                }
              />
            </label>
            <label className="field-block">
              <span>出该星级后立即关池（留空不关）</span>
              <input
                type="number"
                min={1}
                value={currentPool.lifecycle?.closeOnRarity ?? ''}
                onChange={(e) =>
                  mutatePool((p) => {
                    p.lifecycle = {
                      ...(p.lifecycle || {}),
                      closeOnRarity: e.target.value ? Number(e.target.value) : undefined,
                    };
                  })
                }
              />
            </label>
          </div>
        </div>
      </section>

      <section className="panel-card form-section">
        <h2>专属机制插件</h2>
        {(currentPool.plugins || []).map((pluginConfig, index) => {
          const meta = registeredPlugins.find((p) => p.id === pluginConfig.id);
          return (
            <div className="sub-rule-card" key={`${pluginConfig.id}-${index}`}>
              <div className="switch-row">
                <div>
                  <strong>{meta?.name || pluginConfig.id}</strong>
                  <small>{meta?.description}</small>
                </div>
                <div className="inline-actions">
                  <input
                    type="checkbox"
                    checked={pluginConfig.enabled !== false}
                    onChange={(e) =>
                      mutatePool((p) => {
                        if (p.plugins?.[index]) p.plugins[index].enabled = e.target.checked;
                      })
                    }
                  />
                  <button
                    type="button"
                    className="icon-button small"
                    title="移除插件"
                    onClick={() => mutatePool((p) => { p.plugins?.splice(index, 1); })}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <PluginOptionsEditor
                pluginId={pluginConfig.id}
                value={pluginConfig.options || {}}
                onChange={(options) =>
                  mutatePool((p) => {
                    if (p.plugins?.[index]) p.plugins[index].options = options;
                  })
                }
              />
            </div>
          );
        })}
        <div className="plugin-add-row">
          <select
            value={selectedPluginToAdd}
            onChange={(e) => setSelectedPluginToAdd(e.target.value)}
            aria-label="选择要添加的专属机制"
          >
            <option value="">添加内置特殊机制…</option>
            {registeredPlugins.map((pl) => (
              <option key={pl.id} value={pl.id}>
                {pl.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="button ghost small"
            disabled={!selectedPluginToAdd}
            onClick={() => {
              if (!selectedPluginToAdd) return;
              mutatePool((p) => {
                p.plugins = [...(p.plugins || []), { id: selectedPluginToAdd, enabled: true, scope: 'banner', options: {} }];
              });
              setSelectedPluginToAdd('');
            }}
          >
            <Plus size={14} /> 添加
          </button>
        </div>
      </section>
    </div>
  );
}
