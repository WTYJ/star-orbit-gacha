import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Download, FileJson, Plus, Save, Trash2, Upload } from 'lucide-react';
import { listMechanicPlugins } from '../engine/plugins';
import type { BannerConfig, BannerPack } from '../engine/types';
import { validateBannerPack } from '../engine/validation';
import { downloadJson } from '../storage';

interface WorkshopViewProps {
  pack: BannerPack;
  customPacks: BannerPack[];
  onSaveCustomPack: (draft: BannerPack) => { ok: boolean; message: string; packId?: string };
  onDeleteCustomPack: (packId: string) => void;
}

function PluginOptionsEditor({
  value,
  onChange,
}: {
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setText(JSON.stringify(value)); setBad(false); }, [value]);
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

export function WorkshopView({ pack, customPacks, onSaveCustomPack, onDeleteCustomPack }: WorkshopViewProps) {
  const [draftText, setDraftText] = useState(() => JSON.stringify(pack, null, 2));
  const [poolId, setPoolId] = useState(pack.defaultPoolId);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [newItemName, setNewItemName] = useState('');
  const [newItemRarity, setNewItemRarity] = useState(5);
  const [newItemCategory, setNewItemCategory] = useState('角色');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraftText(JSON.stringify(pack, null, 2));
    setPoolId(pack.defaultPoolId);
    setFeedback(null);
  }, [pack.id]);

  const parsedResult = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(draftText) as BannerPack };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : String(error) };
    }
  }, [draftText]);

  const validation = useMemo(() => {
    if (!parsedResult.ok) {
      return { success: false, issues: [{ path: 'JSON 语法', message: parsedResult.error }], data: undefined };
    }
    return validateBannerPack(parsedResult.value);
  }, [parsedResult]);

  const draft = parsedResult.ok ? parsedResult.value : null;
  const currentPool = draft?.pools.find((p) => p.id === poolId) || draft?.pools[0];

  const applyDraft = (mutator: (draft: BannerPack) => void) => {
    if (!draft) return;
    const next = structuredClone(draft);
    mutator(next);
    setDraftText(JSON.stringify(next, null, 2));
    setFeedback(null);
  };

  const mutatePool = (mutator: (pool: BannerConfig) => void) => {
    if (!currentPool) return;
    applyDraft((next) => {
      const target = next.pools.find((p) => p.id === currentPool.id);
      if (target) mutator(target);
    });
  };

  const save = () => {
    if (!validation.data) {
      setFeedback('请先修正配置校验错误再保存。');
      return;
    }
    const payload = structuredClone(validation.data);
    payload.kind = 'custom';
    if (pack.kind !== 'custom') {
      payload.title = `${pack.title} · 自定义`;
      payload.shortTitle = `${pack.shortTitle}·改`;
    }
    const result = onSaveCustomPack(payload);
    setFeedback(result.message);
    if (result.ok && result.packId) {
      // 已保存为新 id 时把新 id 同步进草稿，后续保存沿用同一自定义包
      payload.id = result.packId;
      setDraftText(JSON.stringify(payload, null, 2));
    }
  };

  const normalizeRates = () => {
    mutatePool((pool) => {
      const sum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      if (sum <= 0) return;
      for (const key of Object.keys(pool.baseRates)) {
        pool.baseRates[key] = Number((pool.baseRates[key] / sum).toFixed(6));
      }
      // 修正四舍五入尾差
      const adjustedSum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      const lowest = Object.keys(pool.baseRates).map(Number).sort((a, b) => a - b)[0];
      pool.baseRates[String(lowest)] = Number((pool.baseRates[String(lowest)] + (1 - adjustedSum)).toFixed(6));
    });
  };

  return (
    <div className="workshop-view">
      <section className="section-intro">
        <div>
          <span className="eyebrow">规则工作台</span>
          <h1>把任何二游卡池翻译成配置</h1>
          <p>当前载入：{pack.title}。在这里改参数、替换占位物品或粘贴完整 JSON；保存后会成为独立自定义卡包，不覆盖内置模板。</p>
        </div>
        <div className="workshop-top-actions">
          <button className="button ghost" onClick={() => { setDraftText(JSON.stringify(pack, null, 2)); setFeedback('已重新载入当前卡包原始模板'); }}>放弃未保存修改</button>
          <button className="button ghost" onClick={() => downloadJson(`${(draft || pack).shortTitle}-config.json`, draft || pack)}><Download size={16} /> 导出草稿</button>
          <button className="button secondary" onClick={() => fileRef.current?.click()}><Upload size={16} /> 导入 JSON</button>
          <button className="button primary" disabled={!validation.success} onClick={save}><Save size={16} /> 保存并载入模拟器</button>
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
            setDraftText(text);
            setFeedback('已载入 JSON 文件，通过校验后点击保存');
            e.target.value = '';
          }}
        />
      </section>

      <section className={`validation-banner ${validation.success ? 'valid' : 'invalid'}`}>
        {validation.success ? (
          <><Check size={18} /><span>配置校验通过（JSON 结构、概率和、跨表引用、UP 候选、插件注册均已检查）</span></>
        ) : (
          <div className="validation-issues">
            <strong><FileJson size={17} /> 当前有 {validation.issues.length} 处待修正</strong>
            <ul>{validation.issues.slice(0, 8).map((issue, i) => <li key={i}><code>{issue.path}</code>：{issue.message}</li>)}</ul>
            {validation.issues.length > 8 && <small>其余错误请查看下方完整列表或缩小修改范围</small>}
          </div>
        )}
      </section>
      {feedback && <div className="inline-feedback">{feedback}</div>}

      <div className="workshop-layout">
        <div className="workshop-forms">
          {!draft || !currentPool ? (
            <div className="panel-card empty-state">JSON 语法修复后即可使用可视化表单</div>
          ) : (
            <>
              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <h2>卡包与当前卡池</h2>
                  {pack.kind === 'custom' && customPacks.some((p) => p.id === pack.id) && (
                    <button className="button danger-ghost small" onClick={() => { onDeleteCustomPack(pack.id); }}><Trash2 size={14} /> 删除此自定义包</button>
                  )}
                </div>
                <label className="field-block">
                  <span>选择要编辑的卡池</span>
                  <select value={currentPool.id} onChange={(e) => setPoolId(e.target.value)}>
                    {draft.pools.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <div className="field-grid-2">
                  <label className="field-block"><span>卡池名称</span><input value={currentPool.name} onChange={(e) => mutatePool((p) => { p.name = e.target.value; })} /></label>
                  <label className="field-block">
                    <span>共享保底组 carryGroup</span>
                    <input value={currentPool.carryGroup || ''} placeholder={currentPool.id} onChange={(e) => mutatePool((p) => { p.carryGroup = e.target.value || undefined; })} list="carry-groups" />
                    <datalist id="carry-groups">{draft.pools.map((p) => <option key={p.id} value={p.carryGroup || p.id} />)}</datalist>
                  </label>
                </div>
                <p className="field-hint">多个卡池把 carryGroup 设成同一个字符串即可共享该组 pityRules 的计数（如角色活动池 A / 池 2）。不填则默认使用当前池 ID，池间独立。</p>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row">
                  <div><h2>基础概率</h2><p>概率之和必须为 100%，最低档会自动承接分配后的剩余概率。</p></div>
                  <button className="button ghost small" onClick={normalizeRates}>按比例归一到 100%</button>
                </div>
                <div className="rates-editor-grid">
                  {Object.keys(currentPool.baseRates).map(Number).sort((a, b) => b - a).map((rarity) => (
                    <label className="field-block" key={rarity}>
                      <span>{currentPool.rarityLabels[String(rarity)] || `${rarity} 档`} 基础概率（%）</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={Number(((currentPool.baseRates[String(rarity)] || 0) * 100).toFixed(4))}
                        onChange={(e) => mutatePool((p) => { p.baseRates[String(rarity)] = Math.max(0, Number(e.target.value) || 0) / 100; })}
                      />
                    </label>
                  ))}
                </div>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row"><h2>抽数保底与软保底</h2><span className="muted small-text">按“连续未出该档或以上”计数</span></div>
                {currentPool.pityRules.map((rule, index) => (
                  <div className="sub-rule-card" key={rule.rarity}>
                    <div className="sub-rule-title">
                      <strong>{currentPool.rarityLabels[String(rule.rarity)] || rule.rarity} 保底规则</strong>
                      <button className="link-button danger-text" onClick={() => mutatePool((p) => { p.pityRules.splice(index, 1); })}>删除规则</button>
                    </div>
                    <div className="field-grid-3">
                      <label className="field-block">
                        <span>硬保底（第几抽）</span>
                        <input type="number" min={1} value={rule.hardLimit ?? ''} placeholder="无" onChange={(e) => mutatePool((p) => { p.pityRules[index].hardLimit = e.target.value ? Number(e.target.value) : undefined; })} />
                      </label>
                      <label className="field-block">
                        <span>软保底从第几抽起</span>
                        <input type="number" min={1} value={rule.softStartAt ?? ''} placeholder="未开启" onChange={(e) => mutatePool((p) => { p.pityRules[index].softStartAt = e.target.value ? Number(e.target.value) : undefined; })} />
                      </label>
                      <label className="field-block">
                        <span>每抽增加（百分点）</span>
                        <input type="number" step="0.1" min={0.01} value={rule.softStep !== undefined ? Number((rule.softStep * 100).toFixed(4)) : ''} placeholder="如 6" onChange={(e) => mutatePool((p) => { p.pityRules[index].softStep = e.target.value ? Number(e.target.value) / 100 : undefined; })} />
                      </label>
                    </div>
                    <div className="sub-rule-foot">
                      <label className="field-inline">独立计数键（可覆盖组）：<input value={rule.carryGroup || ''} placeholder={currentPool.carryGroup || currentPool.id} onChange={(e) => mutatePool((p) => { p.pityRules[index].carryGroup = e.target.value || undefined; })} /></label>
                    </div>
                  </div>
                ))}
                <button className="button ghost small" onClick={() => {
                  const unused = Object.keys(currentPool.baseRates).map(Number).find((r) => !currentPool.pityRules.some((pr) => pr.rarity === r)) ?? 99;
                  mutatePool((p) => { p.pityRules.push({ rarity: unused, hardLimit: 90 }); });
                }}><Plus size={14} /> 添加档位保底</button>
              </section>

              <section className="panel-card form-section">
                <div className="panel-title-row"><h2>UP、大小保底与自选</h2><span className="muted small-text">chance 是“抽中该档后属于 UP 组”的概率</span></div>
                {currentPool.featuredRules.map((rule, index) => {
                  const itemsOfTier = draft.items.filter((item) => currentPool.itemIds.includes(item.id) && item.rarity === rule.rarity);
                  return (
                    <div className="sub-rule-card" key={rule.rarity}>
                      <div className="sub-rule-title">
                        <strong>{currentPool.rarityLabels[String(rule.rarity)] || rule.rarity} UP 规则</strong>
                        <button className="link-button danger-text" onClick={() => mutatePool((p) => { p.featuredRules.splice(index, 1); })}>删除</button>
                      </div>
                      <div className="field-grid-3">
                        <label className="field-block">
                          <span>UP 组概率（%）</span>
                          <input type="number" step="0.1" min={0} max={100} value={Number((rule.chance * 100).toFixed(4))} disabled={rule.selectable} onChange={(e) => mutatePool((p) => { p.featuredRules[index].chance = Math.min(100, Math.max(0, Number(e.target.value) || 0)) / 100; })} />
                        </label>
                        <label className="field-block">
                          <span>保底状态作用域</span>
                          <select value={rule.guaranteeScope || 'carryGroup'} onChange={(e) => mutatePool((p) => { p.featuredRules[index].guaranteeScope = e.target.value as 'banner' | 'carryGroup'; })}>
                            <option value="carryGroup">同 carryGroup 共享</option>
                            <option value="banner">仅当前池实例</option>
                          </select>
                        </label>
                        <div className="checkbox-stack-compact">
                          <label className="checkbox-inline"><input type="checkbox" checked={rule.guaranteeEnabled} onChange={(e) => mutatePool((p) => { p.featuredRules[index].guaranteeEnabled = e.target.checked; })} />开启歪后必中</label>
                          <label className="checkbox-inline"><input type="checkbox" checked={Boolean(rule.selectable)} onChange={(e) => mutatePool((p) => { p.featuredRules[index].selectable = e.target.checked; })} />玩家自选必得</label>
                        </div>
                      </div>
                      <div className="up-check-list">
                        {itemsOfTier.map((item) => (
                          <label key={item.id} className="checkbox-pill">
                            <input
                              type="checkbox"
                              checked={rule.upItemIds.includes(item.id)}
                              onChange={(e) => mutatePool((p) => {
                                const list = p.featuredRules[index].upItemIds;
                                p.featuredRules[index].upItemIds = e.target.checked ? [...new Set([...list, item.id])] : list.filter((id) => id !== item.id);
                              })}
                            />
                            {item.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  );
                })}
                <button className="button ghost small" onClick={() => {
                  const unused = Object.keys(currentPool.baseRates).map(Number).find((r) => !currentPool.featuredRules.some((fr) => fr.rarity === r));
                  const upId = currentPool.itemIds.find((id) => draft.items.find((i) => i.id === id)?.rarity === unused);
                  if (unused && upId) mutatePool((p) => { p.featuredRules.push({ rarity: unused, upItemIds: [upId], chance: 0.5, guaranteeEnabled: false }); });
                }}><Plus size={14} /> 添加档位 UP</button>
              </section>

              <section className="panel-card form-section">
                <h2>定轨、折扣、井与生命周期</h2>
                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div><strong>武器/双 UP 定轨（命定值）</strong><small>绑定 fate.rarity 的 UP 规则；切换定轨清零命定值</small></div>
                    <input type="checkbox" checked={Boolean(currentPool.fate)} onChange={(e) => mutatePool((p) => {
                      if (!e.target.checked) delete p.fate;
                      else {
                        const top = [...p.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
                        p.fate = { rarity: top?.rarity ?? 5, maxPoints: 1 };
                      }
                    })} />
                  </div>
                  {currentPool.fate && (
                    <label className="field-block"><span>命定值满值（当前米系上限为 1，旧机制为 2）</span><input type="number" min={1} value={currentPool.fate.maxPoints} onChange={(e) => mutatePool((p) => { if (p.fate) p.fate.maxPoints = Math.max(1, Number(e.target.value) || 1); })} /></label>
                  )}
                </div>

                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div><strong>井 / 招募点数直接兑换</strong><small>详细多档 targetCosts、过期转化可在右侧 JSON 修改</small></div>
                    <input type="checkbox" checked={Boolean(currentPool.spark)} onChange={(e) => mutatePool((p) => {
                      if (!e.target.checked) delete p.spark;
                      else {
                        const topRule = [...p.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
                        const topItem = topRule?.upItemIds[0] || p.itemIds[0];
                        p.spark = { cost: 200, pointsPerPull: 1, targetItemIds: [topItem], scope: 'banner' };
                      }
                    })} />
                  </div>
                  {currentPool.spark && (
                    <div className="field-grid-3">
                      <label className="field-block"><span>默认兑换点数</span><input type="number" min={1} value={currentPool.spark.cost} onChange={(e) => mutatePool((p) => { if (p.spark) p.spark.cost = Math.max(1, Number(e.target.value) || 1); })} /></label>
                      <label className="field-block"><span>每抽点数</span><input type="number" step="0.5" min={0.1} value={currentPool.spark.pointsPerPull} onChange={(e) => mutatePool((p) => { if (p.spark) p.spark.pointsPerPull = Math.max(0.1, Number(e.target.value) || 1); })} /></label>
                      <label className="field-block"><span>点数作用域</span><select value={currentPool.spark.scope} onChange={(e) => mutatePool((p) => { if (p.spark) p.spark.scope = e.target.value as 'banner' | 'carryGroup'; })}><option value="banner">仅当前池（期）</option><option value="carryGroup">共享组累计</option></select></label>
                    </div>
                  )}
                </div>

                <div className="sub-rule-card">
                  <div className="switch-row">
                    <div><strong>前十连折扣（如新手池 / 常驻池）</strong></div>
                    <input type="checkbox" checked={Boolean(currentPool.tenPullDiscount)} onChange={(e) => mutatePool((p) => {
                      if (!e.target.checked) delete p.tenPullDiscount;
                      else {
                        const cid = Object.keys(p.cost.ten || p.cost.single)[0];
                        p.tenPullDiscount = { currencyId: cid, count: 5, costPerTen: 8, scope: 'banner' };
                      }
                    })} />
                  </div>
                  {currentPool.tenPullDiscount && (
                    <div className="field-grid-3">
                      <label className="field-block"><span>折扣货币</span><select value={currentPool.tenPullDiscount.currencyId} onChange={(e) => mutatePool((p) => { if (p.tenPullDiscount) p.tenPullDiscount.currencyId = e.target.value; })}>{draft.currencies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
                      <label className="field-block"><span>前几次十连</span><input type="number" min={1} value={currentPool.tenPullDiscount.count} onChange={(e) => mutatePool((p) => { if (p.tenPullDiscount) p.tenPullDiscount.count = Math.max(1, Number(e.target.value) || 1); })} /></label>
                      <label className="field-block"><span>折后每次消耗</span><input type="number" min={0} value={currentPool.tenPullDiscount.costPerTen} onChange={(e) => mutatePool((p) => { if (p.tenPullDiscount) p.tenPullDiscount.costPerTen = Math.max(0, Number(e.target.value) || 0); })} /></label>
                    </div>
                  )}
                </div>

                <div className="sub-rule-card">
                  <strong>生命周期（新手池关池 / 次数上限）</strong>
                  <div className="field-grid-2">
                    <label className="field-block"><span>池总抽数上限（可空）</span><input type="number" min={1} value={currentPool.lifecycle?.maxPulls ?? ''} onChange={(e) => mutatePool((p) => { p.lifecycle = { ...(p.lifecycle || {}), maxPulls: e.target.value ? Number(e.target.value) : undefined }; })} /></label>
                    <label className="field-block"><span>获得该稀有度后关池（可空）</span><input type="number" min={1} value={currentPool.lifecycle?.closeOnRarity ?? ''} onChange={(e) => mutatePool((p) => { p.lifecycle = { ...(p.lifecycle || {}), closeOnRarity: e.target.value ? Number(e.target.value) : undefined }; })} /></label>
                  </div>
                  <div className="inline-toggles">
                    <label className="checkbox-inline"><input type="checkbox" checked={currentPool.lifecycle?.allowedBatchSizes?.includes(10) ?? true} onChange={(e) => mutatePool((p) => {
                      const cur = p.lifecycle?.allowedBatchSizes || [1, 10];
                      const next = e.target.checked ? [...new Set([...cur, 10])] : cur.filter((x) => x !== 10);
                      p.lifecycle = { ...(p.lifecycle || {}), allowedBatchSizes: next.length ? next : undefined };
                    })} />允许十连</label>
                    <label className="checkbox-inline"><input type="checkbox" checked={currentPool.lifecycle?.allowedBatchSizes?.includes(1) ?? true} onChange={(e) => mutatePool((p) => {
                      const cur = p.lifecycle?.allowedBatchSizes || [1, 10];
                      const next = e.target.checked ? [...new Set([...cur, 1])] : cur.filter((x) => x !== 1);
                      p.lifecycle = { ...(p.lifecycle || {}), allowedBatchSizes: next.length ? next : undefined };
                    })} />允许单抽</label>
                  </div>
                </div>
              </section>

              <section className="panel-card form-section">
                <h2>插件与特殊机制</h2>
                <p className="field-hint">已注册插件：{listMechanicPlugins().map((p) => p.name).join('、')}</p>
                {(currentPool.plugins || []).map((pluginConfig, index) => {
                  const meta = listMechanicPlugins().find((p) => p.id === pluginConfig.id);
                  return (
                    <div className="sub-rule-card" key={`${pluginConfig.id}-${index}`}>
                      <div className="switch-row">
                        <div><strong>{meta?.name || pluginConfig.id}</strong><small>{meta?.description}</small></div>
                        <input type="checkbox" checked={pluginConfig.enabled !== false} onChange={(e) => mutatePool((p) => { if (p.plugins?.[index]) p.plugins[index].enabled = e.target.checked; })} />
                      </div>
                      <PluginOptionsEditor value={pluginConfig.options || {}} onChange={(options) => mutatePool((p) => { if (p.plugins?.[index]) p.plugins[index].options = options; })} />
                      {meta?.optionsDescription && <small className="muted">参数示例：<code>{meta.optionsDescription}</code></small>}
                    </div>
                  );
                })}
              </section>

              <section className="panel-card form-section">
                <h2>物品池、占位改名与权值</h2>
                <p className="field-hint">把“（占位）”名字直接改成目标游戏的真实角色/武器名即可用于正式模拟。weight 用于非 UP 候选组内的相对权重（如往期限定 5 倍权值）。</p>
                <div className="add-item-row">
                  <input placeholder="新物品名称" value={newItemName} onChange={(e) => setNewItemName(e.target.value)} />
                  <select value={newItemCategory} onChange={(e) => setNewItemCategory(e.target.value)}><option value="角色">角色</option><option value="武器">武器</option><option value="光锥">光锥</option><option value="音擎">音擎</option><option value="学生">学生</option></select>
                  <select value={newItemRarity} onChange={(e) => setNewItemRarity(Number(e.target.value))}>{Object.keys(currentPool.baseRates).sort((a, b) => Number(b) - Number(a)).map((r) => <option key={r} value={r}>{currentPool.rarityLabels[r] || r}</option>)}</select>
                  <button className="button secondary small" disabled={!newItemName.trim()} onClick={() => {
                    const id = `custom-item-${Date.now().toString(36)}`;
                    applyDraft((next) => {
                      next.items.push({ id, name: newItemName.trim(), rarity: newItemRarity, category: 'item', categoryLabel: newItemCategory, weight: 1 });
                      const target = next.pools.find((p) => p.id === currentPool.id);
                      target?.itemIds.push(id);
                    });
                    setNewItemName('');
                  }}><Plus size={14} /> 加入本池</button>
                </div>
                <div className="item-editor-scroll">
                  {currentPool.itemIds.map((id) => {
                    const item = draft.items.find((i) => i.id === id);
                    if (!item) return null;
                    return (
                      <div className="item-editor-row" key={id}>
                        <span className="item-edit-rarity">{currentPool.rarityLabels[String(item.rarity)] || item.rarity}</span>
                        <input value={item.name} onChange={(e) => applyDraft((next) => { const target = next.items.find((i) => i.id === item.id); if (target) target.name = e.target.value; })} />
                        <input className="weight-input" title="组内相对权重" type="number" min="0.01" step="0.5" value={item.weight ?? 1} onChange={(e) => applyDraft((next) => { const target = next.items.find((i) => i.id === item.id); if (target) target.weight = Math.max(0.01, Number(e.target.value) || 1); })} />
                        <button className="icon-button small" title="从本池移除" onClick={() => mutatePool((p) => {
                          p.itemIds = p.itemIds.filter((x) => x !== id);
                          p.featuredRules = p.featuredRules.filter((f) => !(f.upItemIds.length === 1 && f.upItemIds[0] === id)).map((f) => ({ ...f, upItemIds: f.upItemIds.filter((x) => x !== id) }));
                          if (p.spark) p.spark.targetItemIds = p.spark.targetItemIds.filter((x) => x !== id);
                        })}><Trash2 size={14} /></button>
                      </div>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </div>

        <aside className="json-editor-panel panel-card">
          <div className="sticky-json-header">
            <div><h2>完整 JSON 配置</h2><p>所有高级机制（里程碑、targetCosts、过期转化、副产物条件、来源链接）都在这里直接编辑</p></div>
            <span className={`status-dot-label ${validation.success ? 'ok' : 'bad'}`}>{validation.success ? '有效' : `${validation.issues.length} 处问题`}</span>
          </div>
          <textarea
            className="json-textarea"
            spellCheck={false}
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
          />
          <div className="schema-cheatsheet">
            <h3>常用高级字段速查</h3>
            <ul>
              <li><code>pityRules[]</code>：rarity, hardLimit, softStartAt（第几抽起）, softStep（绝对概率）, carryGroup</li>
              <li><code>featuredRules[]</code>：chance（条件 UP 率）, guaranteeEnabled, guaranteeScope, upItemIds, selectable</li>
              <li><code>spark</code>：cost, targetCosts（按物品覆盖价格）, currencyId（绑定钱包货币）, scope, expiryConversion</li>
              <li><code>milestones[]</code>：at, scope, label, rewardItemId, rewardWallet —— 达成后手动/自动领取，不改变保底</li>
              <li><code>rewardRules[]</code>：rarity/minRarity/category/isUp/ownedBeforeMin/ownedBeforeMax → give（多种条件同时命中会叠加）</li>
              <li><code>fate</code>：rarity, maxPoints；<code>tenPullDiscount</code>：currencyId, count, costPerTen, scope</li>
              <li><code>lifecycle</code>：maxPulls, closeOnRarity, allowedBatchSizes, finishCurrentBatchOnClose</li>
            </ul>
          </div>
          {!validation.success && (
            <div className="all-validation-errors">
              <h3>全部校验问题</h3>
              {validation.issues.map((issue, i) => <p key={i}><code>{issue.path}</code>：{issue.message}</p>)}
            </div>
          )}
          <p className="field-hint">概率输入提示：软保底 step 在表单中按百分点填写（6 代表 +6%），在 JSON 中写小数（0.06）。</p>
        </aside>
      </div>
    </div>
  );
}
