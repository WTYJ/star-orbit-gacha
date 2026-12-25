import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, FileJson, Plus, Save, Trash2, Upload } from 'lucide-react';
import { listMechanicPlugins } from '../engine/plugins';
import type { BannerConfig, BannerPack, PoolCategory } from '../engine/types';
import { validateBannerPack, type ValidationResult } from '../engine/validation';
import { useGachaStore } from '../state/GachaStore';
import { downloadJson } from '../storage';

const ITEMS_PER_PAGE = 40;

function PluginOptionsEditor({
  value,
  onChange,
}: {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value));
  const [bad, setBad] = useState(false);

  useEffect(() => {
    setText(JSON.stringify(value));
    setBad(false);
  }, [value]);

  return (
    <div className="plugin-options-editor">
      <input
        value={text}
        className={bad ? 'invalid-input' : ''}
        onChange={(e) => {
          setText(e.target.value);
          try {
            const parsed = JSON.parse(e.target.value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
            setBad(false);
            onChange(parsed);
          } catch {
            setBad(true);
          }
        }}
      />
      {bad && <small className="field-error">需输入合法 JSON 对象（如 {"{"}"rarity":5{"}"}）</small>}
    </div>
  );
}

export function WorkshopView() {
  const { activePack: pack, customPacks, saveCustomPack, deleteCustomPack } = useGachaStore();

  // 表单直接操作内存对象 draftObj，JSON 文本与全量 Zod 校验做 220ms 防抖，彻底消除大卡包按键卡顿。
  const [draftObj, setDraftObj] = useState<BannerPack | null>(() => (pack ? structuredClone(pack) : null));
  const [jsonText, setJsonText] = useState<string>(() => (pack ? JSON.stringify(pack, null, 2) : ''));
  const [jsonParseError, setJsonParseError] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationResult>(() =>
    pack ? validateBannerPack(pack) : { success: false, issues: [] },
  );

  const [poolId, setPoolId] = useState(pack?.defaultPoolId || '');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemRarity, setNewItemRarity] = useState(5);
  const [newItemCategory, setNewItemCategory] = useState('角色');
  const [itemSearch, setItemSearch] = useState('');
  const [itemRarityFilter, setItemRarityFilter] = useState('all');
  const [itemPage, setItemPage] = useState(0);
  const [selectedPluginToAdd, setSelectedPluginToAdd] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const syncTimer = useRef<number | null>(null);
  const lastPackKey = useRef<string>('');

  const registeredPlugins = useMemo(() => listMechanicPlugins(), []);

  useEffect(() => {
    if (!pack) return;
    const key = `${pack.id}:${pack.updatedAt}`;
    if (lastPackKey.current === key && draftObj?.id === pack.id) return;
    lastPackKey.current = key;
    const cloned = structuredClone(pack);
    setDraftObj(cloned);
    setJsonText(JSON.stringify(cloned, null, 2));
    setJsonParseError(null);
    setValidation(validateBannerPack(cloned));
    setPoolId(pack.defaultPoolId);
    setItemPage(0);
    setFeedback(null);
  }, [pack, draftObj?.id]);

  useEffect(() => {
    return () => {
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    };
  }, []);

  if (!pack) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <span>正在载入规则工作台…</span>
      </div>
    );
  }

  const currentPool = draftObj?.pools.find((p) => p.id === poolId) || draftObj?.pools[0];

  const scheduleFromObj = (next: BannerPack) => {
    setDraftObj(next);
    setJsonParseError(null);
    setFeedback(null);
    if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      setJsonText(JSON.stringify(next, null, 2));
      setValidation(validateBannerPack(next));
    }, 220);
  };

  const handleJsonEdit = (raw: string) => {
    setJsonText(raw);
    setFeedback(null);
    if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    syncTimer.current = window.setTimeout(() => {
      try {
        const parsed = JSON.parse(raw) as BannerPack;
        setJsonParseError(null);
        setDraftObj(parsed);
        setValidation(validateBannerPack(parsed));
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        setJsonParseError(msg);
        setValidation({ success: false, issues: [{ path: 'JSON 语法', message: msg }] });
      }
    }, 260);
  };

  const applyDraft = (mutator: (draft: BannerPack) => void) => {
    if (!draftObj) return;
    const next = structuredClone(draftObj);
    mutator(next);
    scheduleFromObj(next);
  };

  const mutatePool = (mutator: (pool: BannerConfig) => void) => {
    if (!currentPool) return;
    applyDraft((next) => {
      const target = next.pools.find((p) => p.id === currentPool.id);
      if (target) mutator(target);
    });
  };

  const save = () => {
    // 保存前立即做一次同步校验，确保无未落盘的防抖状态
    const toCheck = jsonParseError ? null : draftObj;
    if (!toCheck) {
      setFeedback('请先修复 JSON 语法错误后再保存。');
      return;
    }
    const fresh = validateBannerPack(toCheck);
    setValidation(fresh);
    if (!fresh.success || !fresh.data) {
      setFeedback(`请先修正 ${fresh.issues.length} 处配置校验错误再保存。`);
      return;
    }
    const payload = structuredClone(fresh.data);
    payload.kind = 'custom';
    if (pack.kind !== 'custom') {
      payload.title = `${pack.title} · 自定义`;
      payload.shortTitle = `${pack.shortTitle}·改`;
    }
    const result = saveCustomPack(payload);
    setFeedback(result.message);
    if (result.ok && result.packId) {
      payload.id = result.packId;
      setDraftObj(payload);
      setJsonText(JSON.stringify(payload, null, 2));
    }
  };

  const normalizeRates = () => {
    mutatePool((pool) => {
      const sum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      if (sum <= 0) return;
      for (const key of Object.keys(pool.baseRates)) {
        pool.baseRates[key] = Number((pool.baseRates[key] / sum).toFixed(6));
      }
      const adjustedSum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      const lowest = Object.keys(pool.baseRates).map(Number).sort((a, b) => a - b)[0];
      pool.baseRates[String(lowest)] = Number((pool.baseRates[String(lowest)] + (1 - adjustedSum)).toFixed(6));
    });
  };

  const unusedPityRarity = currentPool
    ? Object.keys(currentPool.baseRates)
        .map(Number)
        .sort((a, b) => b - a)
        .find((r) => !currentPool.pityRules.some((pr) => pr.rarity === r))
    : undefined;

  const unusedFeaturedRarity = currentPool
    ? Object.keys(currentPool.baseRates)
        .map(Number)
        .sort((a, b) => b - a)
        .find((r) => !currentPool.featuredRules.some((fr) => fr.rarity === r))
    : undefined;

  const filteredPoolItemIds = useMemo(() => {
    if (!draftObj || !currentPool) return [];
    const q = itemSearch.trim().toLowerCase();
    const map = new Map(draftObj.items.map((i) => [i.id, i]));
    return currentPool.itemIds.filter((id) => {
      const it = map.get(id);
      if (!it) return false;
      if (itemRarityFilter !== 'all' && String(it.rarity) !== itemRarityFilter) return false;
      if (q && !it.name.toLowerCase().includes(q) && !it.id.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [draftObj, currentPool, itemSearch, itemRarityFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPoolItemIds.length / ITEMS_PER_PAGE));
  const safePage = Math.min(itemPage, totalPages - 1);
  const pagedItemIds = filteredPoolItemIds.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE);

  const effectiveValidation = jsonParseError
    ? { success: false, issues: [{ path: 'JSON 语法', message: jsonParseError }] }
    : validation;

  return (
    <div className="workshop-view">
      <section className="section-intro">
        <div>
          <span className="eyebrow">规则工作台</span>
          <h1>把任何二游卡池翻译成配置</h1>
          <p>
            当前载入：{pack.title}。表单实时编辑已防抖解耦（支持 300+ 物品无卡顿编辑）；保存后会生成独立自定义卡包，不覆盖内置模板。
          </p>
        </div>
        <div className="workshop-top-actions">
          <button
            className="button ghost"
            onClick={() => {
              const cloned = structuredClone(pack);
              setDraftObj(cloned);
              setJsonText(JSON.stringify(cloned, null, 2));
              setJsonParseError(null);
              setValidation(validateBannerPack(cloned));
              setFeedback('已重新载入当前卡包原始模板');
            }}
          >
            放弃未保存修改
          </button>
          <button
            className="button ghost"
            onClick={() => downloadJson(`${(draftObj || pack).shortTitle}-config.json`, draftObj || pack)}
          >
            <Download size={15} /> 导出草稿
          </button>
          <button className="button secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> 导入 JSON
          </button>
          <button className="button primary" disabled={!effectiveValidation.success} onClick={save}>
            <Save size={15} /> 保存并载入模拟器
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            handleJsonEdit(text);
            setFeedback('已载入 JSON 文件，通过校验后点击保存');
            e.target.value = '';
          }}
        />
      </section>

      <section className={`validation-banner ${effectiveValidation.success ? 'valid' : 'invalid'}`}>
        {effectiveValidation.success ? (
          <>
            <Check size={17} />
            <span>配置校验通过（JSON 结构、概率和、跨表引用、权重键、重复 ID 与插件注册均已通过）</span>
          </>
        ) : (
          <div className="validation-issues">
            <strong>
              <FileJson size={16} /> 当前有 {effectiveValidation.issues.length} 处待修正
            </strong>
            <ul>
              {effectiveValidation.issues.slice(0, 8).map((issue, i) => (
                <li key={i}>
                  <code>{issue.path}</code>：{issue.message}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
      {feedback && <div className="inline-feedback">{feedback}</div>}

      <div className="workshop-layout">
        <div className="workshop-forms">
          {!draftObj || !currentPool || jsonParseError ? (
            <div className="panel-card empty-state">JSON 语法修复后即可恢复可视化表单编辑</div>
          ) : (
            <>
              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <h2>卡包与当前卡池</h2>
                  {pack.kind === 'custom' && customPacks.some((p) => p.id === pack.id) && (
                    <button className="button danger-ghost small" onClick={() => deleteCustomPack(pack.id)}>
                      <Trash2 size={13} /> 删除此自定义包
                    </button>
                  )}
                </div>
                <label className="field-block">
                  <span>选择要编辑的卡池</span>
                  <select
                    value={currentPool.id}
                    onChange={(e) => {
                      setPoolId(e.target.value);
                      setItemPage(0);
                    }}
                  >
                    {draftObj.pools.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="field-grid-2">
                  <label className="field-block">
                    <span>卡池名称</span>
                    <input value={currentPool.name} onChange={(e) => mutatePool((p) => { p.name = e.target.value; })} />
                  </label>
                  <label className="field-block">
                    <span>共享保底组 carryGroup</span>
                    <input
                      value={currentPool.carryGroup || ''}
                      placeholder={currentPool.id}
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
                    <span>按钮动词（祈愿/寻访…）</span>
                    <input
                      value={currentPool.pullActionLabel || ''}
                      placeholder="抽取"
                      onChange={(e) => mutatePool((p) => { p.pullActionLabel = e.target.value || undefined; })}
                    />
                  </label>
                  <label className="field-block">
                    <span>单次单位件数 / 名称</span>
                    <div className="seed-row">
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={currentPool.itemsPerUnit ?? 1}
                        onChange={(e) =>
                          mutatePool((p) => {
                            const v = Math.max(1, Math.min(100, Number(e.target.value) || 1));
                            p.itemsPerUnit = v === 1 ? undefined : v;
                          })
                        }
                      />
                      <input
                        value={currentPool.unitLabel || ''}
                        placeholder="抽"
                        onChange={(e) => mutatePool((p) => { p.unitLabel = e.target.value || undefined; })}
                      />
                    </div>
                  </label>
                </div>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <div>
                    <h2>基础概率</h2>
                    <p>概率之和必须为 100%，最低档承接分配后的剩余概率。</p>
                  </div>
                  <button className="button ghost small" onClick={normalizeRates}>
                    按比例归一到 100%
                  </button>
                </div>
                <div className="rates-editor-grid">
                  {Object.keys(currentPool.baseRates)
                    .map(Number)
                    .sort((a, b) => b - a)
                    .map((rarity) => (
                      <label className="field-block" key={rarity}>
                        <span>{currentPool.rarityLabels[String(rarity)] || `${rarity} 档`} 基础概率（%）</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={Number(((currentPool.baseRates[String(rarity)] || 0) * 100).toFixed(4))}
                          onChange={(e) =>
                            mutatePool((p) => {
                              p.baseRates[String(rarity)] = Math.max(0, Number(e.target.value) || 0) / 100;
                            })
                          }
                        />
                      </label>
                    ))}
                </div>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <h2>抽数保底、软保底与前 N 抽保底</h2>
                  <span className="muted small-text">按“连续未出该档或以上”计数</span>
                </div>
                {currentPool.pityRules.map((rule, index) => (
                  <div className="sub-rule-card" key={rule.rarity}>
                    <div className="sub-rule-title">
                      <strong>{currentPool.rarityLabels[String(rule.rarity)] || rule.rarity} 保底规则</strong>
                      <button
                        className="link-button danger-text"
                        onClick={() => mutatePool((p) => { p.pityRules.splice(index, 1); })}
                      >
                        删除规则
                      </button>
                    </div>
                    <div className="field-grid-3">
                      <label className="field-block">
                        <span>硬保底（第几抽）</span>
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
                        <span>每抽增加（百分点）</span>
                        <input
                          type="number"
                          step="0.1"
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
                    <div className="sub-rule-foot">
                      <label className="field-inline">
                        独立计数键（可覆盖组）：
                        <input
                          value={rule.carryGroup || ''}
                          placeholder={currentPool.carryGroup || currentPool.id}
                          onChange={(e) =>
                            mutatePool((p) => {
                              p.pityRules[index].carryGroup = e.target.value || undefined;
                            })
                          }
                        />
                      </label>
                    </div>
                  </div>
                ))}
                <button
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
                    ? `添加 ${currentPool.rarityLabels[String(unusedPityRarity)] || unusedPityRarity} 保底`
                    : '所有档位均已配置保底'}
                </button>

                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div>
                      <strong>前 N 抽限一次高档保底（firstTenFloor）</strong>
                      <small>如明日方舟每池前 10 抽内必得 5★+，每池仅触发一次</small>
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
                        <span>保底最低稀有度</span>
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
                                {currentPool.rarityLabels[String(r)] || r}
                              </option>
                            ))}
                        </select>
                      </label>
                      <label className="field-block">
                        <span>窗口抽数（withinPulls）</span>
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
                <div className="panel-title-row">
                  <h2>UP、大小保底与自选</h2>
                  <span className="muted small-text">chance 是“抽中该档后属于 UP 分支”的条件概率</span>
                </div>
                {currentPool.featuredRules.map((rule, index) => {
                  const itemsOfTier = draftObj.items.filter(
                    (item) => currentPool.itemIds.includes(item.id) && item.rarity === rule.rarity,
                  );
                  return (
                    <div className="sub-rule-card" key={rule.rarity}>
                      <div className="sub-rule-title">
                        <strong>{currentPool.rarityLabels[String(rule.rarity)] || rule.rarity} UP 规则</strong>
                        <button
                          className="link-button danger-text"
                          onClick={() => mutatePool((p) => { p.featuredRules.splice(index, 1); })}
                        >
                          删除
                        </button>
                      </div>
                      <div className="field-grid-3">
                        <label className="field-block">
                          <span>UP 组概率（%）</span>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={100}
                            value={Number((rule.chance * 100).toFixed(4))}
                            disabled={rule.selectable}
                            onChange={(e) =>
                              mutatePool((p) => {
                                p.featuredRules[index].chance = Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100;
                              })
                            }
                          />
                        </label>
                        <label className="field-block">
                          <span>保底状态作用域</span>
                          <select
                            value={rule.guaranteeScope || 'carryGroup'}
                            onChange={(e) =>
                              mutatePool((p) => {
                                p.featuredRules[index].guaranteeScope = e.target.value as 'banner' | 'carryGroup';
                              })
                            }
                          >
                            <option value="carryGroup">同 carryGroup 共享</option>
                            <option value="banner">仅当前池实例</option>
                          </select>
                        </label>
                        <div className="checkbox-stack-compact">
                          <label className="checkbox-inline">
                            <input
                              type="checkbox"
                              checked={rule.guaranteeEnabled}
                              onChange={(e) =>
                                mutatePool((p) => {
                                  p.featuredRules[index].guaranteeEnabled = e.target.checked;
                                })
                              }
                            />
                            开启歪后必中
                          </label>
                          <label className="checkbox-inline">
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
                          <label className="checkbox-inline">
                            <input
                              type="checkbox"
                              disabled={rule.chance >= 1 || rule.selectable}
                              checked={Boolean(rule.includeUpInOffBranch)}
                              onChange={(e) =>
                                mutatePool((p) => {
                                  p.featuredRules[index].includeUpInOffBranch = e.target.checked || undefined;
                                })
                              }
                            />
                            非 UP 分支含 UP
                          </label>
                        </div>
                      </div>
                      <div className="up-check-list">
                        {itemsOfTier.slice(0, 40).map((item) => (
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
                    </div>
                  );
                })}
                <button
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
                          guaranteeEnabled: false,
                        });
                      });
                    }
                  }}
                >
                  <Plus size={14} />{' '}
                  {unusedFeaturedRarity !== undefined
                    ? `添加 ${currentPool.rarityLabels[String(unusedFeaturedRarity)] || unusedFeaturedRarity} UP`
                    : '所有档位均已配置 UP'}
                </button>
              </section>

              <section className="panel-card form-section">
                <h2>定轨、折扣、井与生命周期</h2>
                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div>
                      <strong>武器/双 UP 定轨（命定值）</strong>
                      <small>切换定轨清零命定值</small>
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
                      <strong>井 / 招募点数直接兑换</strong>
                      <small>分档 targetCosts 与过期转化可在右侧 JSON 微调</small>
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
                        <span>默认兑换点数</span>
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
                        <span>每抽点数</span>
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
                        <span>点数作用域</span>
                        <select
                          value={currentPool.spark.scope}
                          onChange={(e) =>
                            mutatePool((p) => {
                              if (p.spark) p.spark.scope = e.target.value as 'banner' | 'carryGroup';
                            })
                          }
                        >
                          <option value="banner">仅当前池</option>
                          <option value="carryGroup">共享组累计</option>
                        </select>
                      </label>
                    </div>
                  )}
                </div>

                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div>
                      <strong>前十连折扣</strong>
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
                        <span>折扣货币</span>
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
                        <span>前几次十连</span>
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
                        <span>折后每次消耗</span>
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
                  <strong>生命周期（关池 / 次数上限）</strong>
                  <div className="field-grid-2">
                    <label className="field-block">
                      <span>池总抽数上限（可空）</span>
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
                      <span>获得该稀有度后关池（可空）</span>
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
                  <div className="inline-toggles">
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={currentPool.lifecycle?.allowedBatchSizes?.includes(10) ?? true}
                        onChange={(e) =>
                          mutatePool((p) => {
                            const cur = p.lifecycle?.allowedBatchSizes || [1, 10];
                            const next = e.target.checked ? [...new Set([...cur, 10])] : cur.filter((x) => x !== 10);
                            p.lifecycle = { ...(p.lifecycle || {}), allowedBatchSizes: next.length ? next : undefined };
                          })
                        }
                      />
                      允许十连
                    </label>
                    <label className="checkbox-inline">
                      <input
                        type="checkbox"
                        checked={currentPool.lifecycle?.allowedBatchSizes?.includes(1) ?? true}
                        onChange={(e) =>
                          mutatePool((p) => {
                            const cur = p.lifecycle?.allowedBatchSizes || [1, 10];
                            const next = e.target.checked ? [...new Set([...cur, 1])] : cur.filter((x) => x !== 1);
                            p.lifecycle = { ...(p.lifecycle || {}), allowedBatchSizes: next.length ? next : undefined };
                          })
                        }
                      />
                      允许单抽
                    </label>
                  </div>
                </div>
              </section>

              <section className="panel-card form-section">
                <h2>机制插件</h2>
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
                            className="icon-button small"
                            title="移除插件"
                            onClick={() => mutatePool((p) => { p.plugins?.splice(index, 1); })}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                      <PluginOptionsEditor
                        value={pluginConfig.options || {}}
                        onChange={(options) =>
                          mutatePool((p) => {
                            if (p.plugins?.[index]) p.plugins[index].options = options;
                          })
                        }
                      />
                      {meta?.optionsDescription && (
                        <small className="muted">
                          参数参考：<code>{meta.optionsDescription}</code>
                        </small>
                      )}
                    </div>
                  );
                })}
                <div className="plugin-add-row">
                  <select
                    value={selectedPluginToAdd}
                    onChange={(e) => setSelectedPluginToAdd(e.target.value)}
                    aria-label="选择要挂载的插件"
                  >
                    <option value="">选择内置机制插件…</option>
                    {registeredPlugins.map((pl) => (
                      <option key={pl.id} value={pl.id}>
                        {pl.name}（{pl.id}）
                      </option>
                    ))}
                  </select>
                  <button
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
                    <Plus size={14} /> 挂载插件
                  </button>
                </div>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <div>
                    <h2>物品池、改名与池级权值</h2>
                    <p>右侧权重直接写入本池 <code>itemWeights</code>，修改对全部六游戏正式包立即生效。</p>
                  </div>
                  <span className="muted small-text">共 {currentPool.itemIds.length} 项</span>
                </div>

                <div className="add-item-row">
                  <input placeholder="新物品名称" value={newItemName} onChange={(e) => setNewItemName(e.target.value)} />
                  <select value={newItemCategory} onChange={(e) => setNewItemCategory(e.target.value)}>
                    <option value="角色">角色</option>
                    <option value="武器">武器</option>
                    <option value="光锥">光锥</option>
                    <option value="音擎">音擎</option>
                    <option value="干员">干员</option>
                  </select>
                  <select value={newItemRarity} onChange={(e) => setNewItemRarity(Number(e.target.value))}>
                    {Object.keys(currentPool.baseRates)
                      .sort((a, b) => Number(b) - Number(a))
                      .map((r) => (
                        <option key={r} value={r}>
                          {currentPool.rarityLabels[r] || r}
                        </option>
                      ))}
                  </select>
                  <button
                    className="button secondary small"
                    disabled={!newItemName.trim()}
                    onClick={() => {
                      const id = `custom-item-${Date.now().toString(36)}`;
                      applyDraft((next) => {
                        next.items.push({
                          id,
                          name: newItemName.trim(),
                          rarity: newItemRarity,
                          category: 'item',
                          categoryLabel: newItemCategory,
                          weight: 1,
                        });
                        const target = next.pools.find((p) => p.id === currentPool.id);
                        target?.itemIds.push(id);
                      });
                      setNewItemName('');
                    }}
                  >
                    <Plus size={14} /> 加入本池
                  </button>
                </div>

                <div className="item-filter-bar">
                  <input
                    type="search"
                    placeholder="按名称或 ID 筛选池内物品…"
                    value={itemSearch}
                    onChange={(e) => {
                      setItemSearch(e.target.value);
                      setItemPage(0);
                    }}
                  />
                  <select
                    value={itemRarityFilter}
                    onChange={(e) => {
                      setItemRarityFilter(e.target.value);
                      setItemPage(0);
                    }}
                  >
                    <option value="all">全部星级 ({currentPool.itemIds.length})</option>
                    {Object.keys(currentPool.baseRates)
                      .sort((a, b) => Number(b) - Number(a))
                      .map((r) => (
                        <option key={r} value={r}>
                          {currentPool.rarityLabels[r] || r}
                        </option>
                      ))}
                  </select>
                </div>

                <div className="item-editor-scroll">
                  {pagedItemIds.map((id) => {
                    const item = draftObj.items.find((i) => i.id === id);
                    if (!item) return null;
                    const effectiveWeight = currentPool.itemWeights?.[id] ?? item.weight ?? 1;
                    return (
                      <div className="item-editor-row" key={id}>
                        <span className="item-edit-rarity">{currentPool.rarityLabels[String(item.rarity)] || item.rarity}</span>
                        <input
                          value={item.name}
                          onChange={(e) =>
                            applyDraft((next) => {
                              const target = next.items.find((i) => i.id === item.id);
                              if (target) target.name = e.target.value;
                            })
                          }
                        />
                        <input
                          className="weight-input"
                          title="本池组内相对权重（优先写入 pool.itemWeights）"
                          type="number"
                          min="0.01"
                          step="0.5"
                          value={effectiveWeight}
                          onChange={(e) => {
                            const w = Math.max(0.01, Number(e.target.value) || 1);
                            mutatePool((p) => {
                              p.itemWeights = { ...(p.itemWeights || {}), [id]: w };
                            });
                          }}
                        />
                        <button
                          className="icon-button small"
                          title="从本池移除"
                          onClick={() =>
                            mutatePool((p) => {
                              p.itemIds = p.itemIds.filter((x) => x !== id);
                              if (p.itemWeights) delete p.itemWeights[id];
                              p.featuredRules = p.featuredRules
                                .filter((f) => !(f.upItemIds.length === 1 && f.upItemIds[0] === id))
                                .map((f) => ({ ...f, upItemIds: f.upItemIds.filter((x) => x !== id) }));
                              if (p.spark) p.spark.targetItemIds = p.spark.targetItemIds.filter((x) => x !== id);
                            })
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                  {!pagedItemIds.length && <div className="empty-state">没有匹配的池内物品</div>}
                </div>

                {totalPages > 1 && (
                  <div className="item-pagination">
                    <span>
                      显示 {safePage * ITEMS_PER_PAGE + 1}–{Math.min((safePage + 1) * ITEMS_PER_PAGE, filteredPoolItemIds.length)} / 共{' '}
                      {filteredPoolItemIds.length} 项
                    </span>
                    <div className="inline-actions">
                      <button
                        className="button ghost tiny"
                        disabled={safePage === 0}
                        onClick={() => setItemPage((p) => Math.max(0, p - 1))}
                      >
                        上一页
                      </button>
                      <button
                        className="button ghost tiny"
                        disabled={safePage >= totalPages - 1}
                        onClick={() => setItemPage((p) => Math.min(totalPages - 1, p + 1))}
                      >
                        下一页
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        <aside className="json-editor-panel panel-card">
          <div className="sticky-json-header">
            <div>
              <h2>完整 JSON 配置</h2>
              <p>支持直接编辑里程碑、分档井价、副产物规则、头像裁剪模式与来源链接</p>
            </div>
            <span className={`status-dot-label ${effectiveValidation.success ? 'ok' : 'bad'}`}>
              {effectiveValidation.success ? '有效' : `${effectiveValidation.issues.length} 处问题`}
            </span>
          </div>
          <textarea
            className="json-textarea"
            spellCheck={false}
            value={jsonText}
            onChange={(e) => handleJsonEdit(e.target.value)}
          />
          <div className="schema-cheatsheet">
            <h3>高级字段速查</h3>
            <ul>
              <li><code>pityRules[]</code>：rarity, hardLimit, softStartAt, softStep, carryGroup</li>
              <li><code>firstTenFloor</code>：rarity, withinPulls（每池前 N 抽保底一次）</li>
              <li><code>featuredRules[]</code>：chance, guaranteeEnabled, guaranteeScope, selectable, includeUpInOffBranch</li>
              <li><code>itemsPerUnit / unitLabel</code>：包型池一次操作产出的物品件数与单位名</li>
              <li><code>spark</code>：cost, targetCosts, currencyId, scope, expiryConversion</li>
              <li><code>milestones[]</code>：at, scope, label, rewardItemId / rewardRarity + rewardCategory</li>
              <li><code>rewardRules[]</code>：rarity/minRarity/category/isUp/ownedBeforeMin/Max → give</li>
            </ul>
          </div>
          {!effectiveValidation.success && (
            <div className="all-validation-errors">
              <h3>全部校验问题</h3>
              {effectiveValidation.issues.map((issue, i) => (
                <p key={i}>
                  <code>{issue.path}</code>：{issue.message}
                </p>
              ))}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
