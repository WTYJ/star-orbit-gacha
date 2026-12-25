import { useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Check, Code2, Download, FileJson, Plus, Save, SlidersHorizontal, Sparkles, Trash2, Upload } from 'lucide-react';
import { listMechanicPlugins } from '../engine/plugins';
import type { BannerConfig, BannerPack, PoolCategory } from '../engine/types';
import { validateBannerPack, type ValidationResult } from '../engine/validation';
import { useGachaStore, type AppTab } from '../state/GachaStore';
import { downloadJson } from '../storage';

const ITEMS_PER_PAGE = 40;

function PluginOptionsEditor({
  pluginId,
  value,
  onChange,
}: {
  pluginId: string;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const [text, setText] = useState(() => JSON.stringify(value));
  const [bad, setBad] = useState(false);

  useEffect(() => {
    setText(JSON.stringify(value));
    setBad(false);
  }, [value]);

  // 为常见内置插件提供可视化数字表单，参数键与引擎插件 100% 一致
  if (pluginId === 'capturing-radiance') {
    const streak = typeof value.consecutiveDelayedCycles === 'number' ? value.consecutiveDelayedCycles : 3;
    const chance = typeof value.randomChance === 'number' ? value.randomChance : 0;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>连歪几次后下次小保底必触发明光</span>
          <input
            type="number"
            min={1}
            max={10}
            value={streak}
            onChange={(e) =>
              onChange({ ...value, consecutiveDelayedCycles: Math.max(1, Number(e.target.value) || 1) })
            }
          />
        </label>
        <label className="field-block">
          <span>每次小保底随机触发明光概率（%）</span>
          <input
            type="number"
            step="0.1"
            min={0}
            max={100}
            value={Number((chance * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, randomChance: Math.min(1, Math.max(0, (Number(e.target.value) || 0) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'ak-selector-pity') {
    const atCount = typeof value.atCount === 'number' ? value.atCount : 150;
    return (
      <label className="field-block">
        <span>连续多少抽未出 UP 后，下一只高星必为 UP</span>
        <input
          type="number"
          min={1}
          max={1000}
          value={atCount}
          onChange={(e) => onChange({ ...value, atCount: Math.max(1, Number(e.target.value) || 150) })}
        />
      </label>
    );
  }

  if (pluginId === 'ef-headhunt-guarantees') {
    const upLimit = typeof value.upLimit === 'number' ? value.upLimit : 120;
    return (
      <label className="field-block">
        <span>多少抽触发首次 UP 大保底（默认 120，每池/系列限一次）</span>
        <input
          type="number"
          min={1}
          max={1000}
          value={upLimit}
          onChange={(e) => onChange({ ...value, upLimit: Math.max(1, Number(e.target.value) || 120) })}
        />
      </label>
    );
  }

  if (pluginId === 'sp-non-reset-pity') {
    const hardLimit = typeof value.hardLimit === 'number' ? value.hardLimit : 100;
    const softStartAt = typeof value.softStartAt === 'number' ? value.softStartAt : 66;
    const penult = typeof value.penultimateRate === 'number' ? value.penultimateRate : 0.3;
    const exponent = typeof value.exponent === 'number' ? value.exponent : 2.0;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>限定硬保底抽数</span>
          <input
            type="number"
            min={2}
            max={500}
            value={hardLimit}
            onChange={(e) => onChange({ ...value, hardLimit: Math.max(2, Number(e.target.value) || 100) })}
          />
        </label>
        <label className="field-block">
          <span>软保底递增起始抽</span>
          <input
            type="number"
            min={1}
            max={hardLimit - 1}
            value={softStartAt}
            onChange={(e) => onChange({ ...value, softStartAt: Math.max(1, Number(e.target.value) || 66) })}
          />
        </label>
        <label className="field-block">
          <span>硬保底前一抽限定概率（%）</span>
          <input
            type="number"
            step="0.5"
            min={0.4}
            max={100}
            value={Number((penult * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, penultimateRate: Math.min(1, Math.max(0.004, (Number(e.target.value) || 30) / 100)) })
            }
          />
        </label>
        <label className="field-block">
          <span>递增曲线指数（1=线性，2=二次递增）</span>
          <input
            type="number"
            step="0.1"
            min={0.2}
            max={5}
            value={exponent}
            onChange={(e) => onChange({ ...value, exponent: Math.min(5, Math.max(0.2, Number(e.target.value) || 2)) })}
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'nte-board-pity') {
    const hardLimit = typeof value.hardLimit === 'number' ? value.hardLimit : 90;
    const transformAt = typeof value.transformAt === 'number' ? value.transformAt : 71;
    const baseRate = typeof value.baseRate === 'number' ? value.baseRate : 0.0099;
    const transformRate = typeof value.transformRate === 'number' ? value.transformRate : 0.1959;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>硬保底抽数</span>
          <input
            type="number"
            min={2}
            max={500}
            value={hardLimit}
            onChange={(e) => onChange({ ...value, hardLimit: Math.max(2, Number(e.target.value) || 90) })}
          />
        </label>
        <label className="field-block">
          <span>触发变格棋盘起始抽</span>
          <input
            type="number"
            min={2}
            max={hardLimit}
            value={transformAt}
            onChange={(e) => onChange({ ...value, transformAt: Math.max(2, Number(e.target.value) || 71) })}
          />
        </label>
        <label className="field-block">
          <span>基准棋盘 S 级单抽概率（%）</span>
          <input
            type="number"
            step="0.01"
            min={0.01}
            max={100}
            value={Number((baseRate * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, baseRate: Math.min(1, Math.max(0.0001, (Number(e.target.value) || 0.99) / 100)) })
            }
          />
        </label>
        <label className="field-block">
          <span>变格棋盘 S 级单抽概率（%）</span>
          <input
            type="number"
            step="0.1"
            min={0.1}
            max={100}
            value={Number((transformRate * 100).toFixed(2))}
            onChange={(e) =>
              onChange({ ...value, transformRate: Math.min(1, Math.max(0.001, (Number(e.target.value) || 19.59) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

  if (pluginId === 'nte-arc-research') {
    const sHardLimit = typeof value.sHardLimit === 'number' ? value.sHardLimit : 60;
    const upHardLimit = typeof value.upHardLimit === 'number' ? value.upHardLimit : 80;
    const upChance = typeof value.upChance === 'number' ? value.upChance : 0.25;
    return (
      <div className="field-grid-2">
        <label className="field-block">
          <span>S 级弧盘小保底抽数</span>
          <input
            type="number"
            min={10}
            max={500}
            value={sHardLimit}
            onChange={(e) => onChange({ ...value, sHardLimit: Math.max(10, Number(e.target.value) || 60) })}
          />
        </label>
        <label className="field-block">
          <span>当期限定弧盘大保底抽数</span>
          <input
            type="number"
            min={sHardLimit}
            max={500}
            value={upHardLimit}
            onChange={(e) => onChange({ ...value, upHardLimit: Math.max(sHardLimit, Number(e.target.value) || 80) })}
          />
        </label>
        <label className="field-block">
          <span>出 S 弧盘时当期 UP 占比（%）</span>
          <input
            type="number"
            step="1"
            min={1}
            max={100}
            value={Number((upChance * 100).toFixed(1))}
            onChange={(e) =>
              onChange({ ...value, upChance: Math.min(1, Math.max(0.01, (Number(e.target.value) || 25) / 100)) })
            }
          />
        </label>
      </div>
    );
  }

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
      {bad && <small className="field-error">请输入合法 JSON 对象</small>}
    </div>
  );
}

export function WorkshopView() {
  const { activePack: pack, selectedPoolId, customPacks, saveCustomPack, deleteCustomPack } = useGachaStore();

  const [viewMode, setViewMode] = useState<'visual' | 'json'>('visual');
  const [subTab, setSubTab] = useState<'quick' | 'items' | 'advanced'>('quick');
  const [autoBalanceLowest, setAutoBalanceLowest] = useState(true);

  const [draftObj, setDraftObj] = useState<BannerPack | null>(() => (pack ? structuredClone(pack) : null));
  const [jsonText, setJsonText] = useState<string>(() => (pack ? JSON.stringify(pack, null, 2) : ''));
  const [jsonParseError, setJsonParseError] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationResult>(() =>
    pack ? validateBannerPack(pack) : { success: false, issues: [] },
  );

  const [poolId, setPoolId] = useState(selectedPoolId || pack?.defaultPoolId || '');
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
    setPoolId(selectedPoolId && cloned.pools.some((p) => p.id === selectedPoolId) ? selectedPoolId : pack.defaultPoolId);
    setItemPage(0);
    setFeedback(null);
  }, [pack, selectedPoolId, draftObj?.id]);

  useEffect(() => {
    return () => {
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    };
  }, []);

  const currentPool = draftObj?.pools.find((p) => p.id === poolId) || draftObj?.pools[0];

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

  if (!pack) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <span>正在载入自定义规则…</span>
      </div>
    );
  }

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

  const handleRateChange = (rarity: number, nextPercent: number) => {
    mutatePool((pool) => {
      const clamped = Math.min(100, Math.max(0, nextPercent)) / 100;
      const lowest = Math.min(...Object.keys(pool.baseRates).map(Number));
      pool.baseRates[String(rarity)] = Number(clamped.toFixed(6));

      if (autoBalanceLowest && rarity !== lowest) {
        const otherSum = Object.entries(pool.baseRates)
          .filter(([k]) => Number(k) !== lowest)
          .reduce((acc, [, v]) => acc + v, 0);
        pool.baseRates[String(lowest)] = Number(Math.max(0, 1 - otherSum).toFixed(6));
      }
    });
  };

  const normalizeRates = () => {
    mutatePool((pool) => {
      const sum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      if (sum <= 0) return;
      for (const key of Object.keys(pool.baseRates)) {
        pool.baseRates[key] = Number((pool.baseRates[key] / sum).toFixed(6));
      }
      const adjustedSum = Object.values(pool.baseRates).reduce((a, b) => a + b, 0);
      const lowest = Math.min(...Object.keys(pool.baseRates).map(Number));
      pool.baseRates[String(lowest)] = Number((pool.baseRates[String(lowest)] + (1 - adjustedSum)).toFixed(6));
    });
  };

  const save = (targetTab: AppTab) => {
    const toCheck = jsonParseError ? null : draftObj;
    if (!toCheck) {
      setFeedback('请先修复 JSON 语法错误后再保存。');
      return;
    }
    const fresh = validateBannerPack(toCheck);
    setValidation(fresh);
    if (!fresh.success || !fresh.data) {
      setFeedback(`请先修正 ${fresh.issues.length} 处配置问题后再保存。`);
      return;
    }
    const payload = structuredClone(fresh.data);
    payload.kind = 'custom';
    if (pack.kind !== 'custom') {
      payload.title = `${pack.title} · 自定义`;
      payload.shortTitle = `${pack.shortTitle}·改`;
    }
    const result = saveCustomPack(payload, targetTab);
    setFeedback(result.message);
    if (result.ok && result.packId) {
      payload.id = result.packId;
      setDraftObj(payload);
      setJsonText(JSON.stringify(payload, null, 2));
    }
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

  const totalPages = Math.max(1, Math.ceil(filteredPoolItemIds.length / ITEMS_PER_PAGE));
  const safePage = Math.min(itemPage, totalPages - 1);
  const pagedItemIds = filteredPoolItemIds.slice(safePage * ITEMS_PER_PAGE, (safePage + 1) * ITEMS_PER_PAGE);

  const effectiveValidation = jsonParseError
    ? { success: false, issues: [{ path: 'JSON 语法', message: jsonParseError }] }
    : validation;

  const rateSumPercent = currentPool
    ? Object.values(currentPool.baseRates).reduce((a, b) => a + b, 0) * 100
    : 100;

  return (
    <div className="workshop-view">
      {/* 顶部控制条 */}
      <div className="workshop-header-bar">
        <div>
          <h1>自定义卡池规则</h1>
          <p className="muted small-text">
            基于「{pack.gameShortName || pack.shortTitle}」微调概率、保底或 UP 名称，保存后保留你的垫刀进度，不修改原版预设。
          </p>
        </div>

        <div className="workshop-header-controls">
          {draftObj && currentPool && (
            <select
              aria-label="选择要编辑的卡池"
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
          )}

          <div className="segmented">
            <button
              type="button"
              className={viewMode === 'visual' ? 'active' : ''}
              onClick={() => setViewMode('visual')}
            >
              <SlidersHorizontal size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              可视化编辑
            </button>
            <button
              type="button"
              className={viewMode === 'json' ? 'active' : ''}
              onClick={() => setViewMode('json')}
            >
              <Code2 size={14} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              JSON 源码
            </button>
          </div>
        </div>
      </div>

      {/* 校验状态与快捷操作 */}
      <div className={`validation-strip ${effectiveValidation.success ? 'valid' : 'invalid'}`}>
        <div className="validation-strip-left">
          {effectiveValidation.success ? (
            <>
              <Check size={16} />
              <span>规则校验通过，可以随时保存体验</span>
            </>
          ) : (
            <div className="validation-issues">
              <strong>
                <FileJson size={16} /> 有 {effectiveValidation.issues.length} 处需要修正：
              </strong>
              <ul>
                {effectiveValidation.issues.slice(0, 5).map((issue, i) => (
                  <li key={i}>
                    {issue.message}（<code>{issue.path}</code>）
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="validation-strip-actions">
          <button
            type="button"
            className="button ghost small"
            onClick={() => {
              const cloned = structuredClone(pack);
              setDraftObj(cloned);
              setJsonText(JSON.stringify(cloned, null, 2));
              setJsonParseError(null);
              setValidation(validateBannerPack(cloned));
              setFeedback('已还原为当前卡包原始规则');
            }}
          >
            还原
          </button>
          <button type="button" className="button ghost small" onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> 导入
          </button>
          <button
            type="button"
            className="button ghost small"
            onClick={() => downloadJson(`${(draftObj || pack).shortTitle}-config.json`, draftObj || pack)}
          >
            <Download size={14} /> 导出
          </button>
          {pack.kind === 'custom' && customPacks.some((p) => p.id === pack.id) && (
            <button
              type="button"
              className="button danger-ghost small"
              onClick={() => deleteCustomPack(pack.id)}
            >
              <Trash2 size={14} /> 删除
            </button>
          )}
          <button
            type="button"
            className="button secondary small"
            disabled={!effectiveValidation.success}
            onClick={() => save('analytics')}
          >
            <BarChart3 size={14} /> 保存并测概率
          </button>
          <button
            type="button"
            className="button primary small"
            disabled={!effectiveValidation.success}
            onClick={() => save('simulator')}
          >
            <Save size={14} /> 保存并去抽卡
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
            setFeedback('已导入 JSON，校验通过后点击保存即可');
            e.target.value = '';
          }}
        />
      </div>

      {feedback && <div className="inline-feedback">{feedback}</div>}

      {viewMode === 'json' ? (
        <section className="panel-card json-fullscreen-panel">
          <div className="sticky-json-header">
            <div>
              <h2>完整规则 JSON 源码</h2>
              <p>适合批量导入导出、编辑里程碑或高级自定义字段</p>
            </div>
            <span className={`status-dot-label ${effectiveValidation.success ? 'ok' : 'bad'}`}>
              {effectiveValidation.success ? '格式有效' : `${effectiveValidation.issues.length} 处问题`}
            </span>
          </div>
          <textarea
            className="json-textarea"
            spellCheck={false}
            value={jsonText}
            onChange={(e) => handleJsonEdit(e.target.value)}
          />
          {!effectiveValidation.success && (
            <div className="all-validation-errors">
              <h3>校验详情</h3>
              {effectiveValidation.issues.map((issue, i) => (
                <p key={i}>
                  <code>{issue.path}</code>：{issue.message}
                </p>
              ))}
            </div>
          )}
        </section>
      ) : !draftObj || !currentPool || jsonParseError ? (
        <div className="panel-card empty-state">
          JSON 存在语法错误，请切到「JSON 源码」修正后再使用可视化编辑。
        </div>
      ) : (
        <div className="workshop-visual-body">
          <div className="workshop-subtabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'quick'}
              className={subTab === 'quick' ? 'active' : ''}
              onClick={() => setSubTab('quick')}
            >
              <Sparkles size={14} /> 快速微调（UP / 概率 / 保底）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'items'}
              className={subTab === 'items' ? 'active' : ''}
              onClick={() => setSubTab('items')}
            >
              卡池物品与权重（{currentPool.itemIds.length}）
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'advanced'}
              className={subTab === 'advanced' ? 'active' : ''}
              onClick={() => setSubTab('advanced')}
            >
              进阶机制（定轨 / 井 / 折扣 / 插件）
            </button>
          </div>

          {/* 子页 1：快速微调 */}
          {subTab === 'quick' && (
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
                        onChange={(e) => setAutoBalanceLowest(e.target.checked)}
                      />
                      自动用最低星补足 100%
                    </label>
                    {!autoBalanceLowest && (
                      <button type="button" className="button ghost tiny" onClick={normalizeRates}>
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
                            onChange={(e) => handleRateChange(rarity, Number(e.target.value) || 0)}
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
          )}

          {/* 子页 2：卡池物品 */}
          {subTab === 'items' && (
            <section className="panel-card form-section">
              <div className="panel-title-row">
                <div>
                  <h2>卡池物品名单、改名与池内权重</h2>
                  <p>可随时添加新角色/武器，或调整某项物品在本池同星级中的相对权重。</p>
                </div>
                <span className="muted small-text">共 {currentPool.itemIds.length} 项</span>
              </div>

              <div className="add-item-row">
                <input placeholder="输入新角色或武器名称…" value={newItemName} onChange={(e) => setNewItemName(e.target.value)} />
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
                        {currentPool.rarityLabels[r] || `${r}★`}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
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
                  <Plus size={14} /> 加入卡池
                </button>
              </div>

              <div className="item-filter-bar">
                <input
                  type="search"
                  placeholder="搜索池内名称…"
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
                        {currentPool.rarityLabels[r] || `${r}★`}
                      </option>
                    ))}
                </select>
              </div>

              <div className="item-editor-header">
                <span>星级</span>
                <span>名称（可直接改名）</span>
                <span>池内权重</span>
                <span />
              </div>

              <div className="item-editor-scroll">
                {pagedItemIds.map((id) => {
                  const item = draftObj.items.find((i) => i.id === id);
                  if (!item) return null;
                  const effectiveWeight = currentPool.itemWeights?.[id] ?? item.weight ?? 1;
                  return (
                    <div className="item-editor-row" key={id}>
                      <span className="item-edit-rarity">{currentPool.rarityLabels[String(item.rarity)] || `${item.rarity}★`}</span>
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
                        title="同星级组内相对权重（如 5 表示 5 倍权值）"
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
                        type="button"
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
                        <Trash2 size={14} />
                      </button>
                    </div>
                  );
                })}
                {!pagedItemIds.length && <div className="empty-state">没有匹配的池内物品</div>}
              </div>

              {totalPages > 1 && (
                <div className="item-pagination">
                  <span>
                    第 {safePage * ITEMS_PER_PAGE + 1}–{Math.min((safePage + 1) * ITEMS_PER_PAGE, filteredPoolItemIds.length)} / 共{' '}
                    {filteredPoolItemIds.length} 项
                  </span>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="button ghost tiny"
                      disabled={safePage === 0}
                      onClick={() => setItemPage((p) => Math.max(0, p - 1))}
                    >
                      上一页
                    </button>
                    <button
                      type="button"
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
          )}

          {/* 子页 3：进阶机制 */}
          {subTab === 'advanced' && (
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
          )}
        </div>
      )}
    </div>
  );
}
