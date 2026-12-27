import { useEffect, useRef, useState } from 'react';
import { BarChart3, Check, Code2, Download, FileJson, Save, SlidersHorizontal, Sparkles, Trash2, Upload } from 'lucide-react';
import type { BannerConfig, BannerPack } from '../engine/types';
import { validateBannerPack, type ValidationResult } from '../engine/validation';
import { useGachaStore, type AppTab } from '../state/GachaStore';
import { downloadJson } from '../storage';
import { WorkshopAdvancedTab } from './workshop/WorkshopAdvancedTab';
import { WorkshopItemsTab } from './workshop/WorkshopItemsTab';
import { WorkshopQuickTab } from './workshop/WorkshopQuickTab';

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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const syncTimer = useRef<number | null>(null);
  const lastPackKey = useRef<string>('');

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
    setFeedback(null);
    setConfirmDelete(false);
  }, [pack, selectedPoolId, draftObj?.id]);

  useEffect(() => {
    return () => {
      if (syncTimer.current !== null) window.clearTimeout(syncTimer.current);
    };
  }, []);

  const currentPool = draftObj?.pools.find((p) => p.id === poolId) || draftObj?.pools[0];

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

  const effectiveValidation = jsonParseError
    ? { success: false, issues: [{ path: 'JSON 语法', message: jsonParseError }] }
    : validation;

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
              onChange={(e) => setPoolId(e.target.value)}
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
            confirmDelete ? (
              <div className="inline-actions">
                <button
                  type="button"
                  className="button danger small"
                  onClick={() => {
                    setConfirmDelete(false);
                    deleteCustomPack(pack.id);
                  }}
                >
                  确认删除
                </button>
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setConfirmDelete(false)}
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="button danger-ghost small"
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={14} /> 删除
              </button>
            )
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

          {subTab === 'quick' && (
            <WorkshopQuickTab
              draftObj={draftObj}
              currentPool={currentPool}
              autoBalanceLowest={autoBalanceLowest}
              onToggleAutoBalance={setAutoBalanceLowest}
              onRateChange={handleRateChange}
              onNormalizeRates={normalizeRates}
              applyDraft={applyDraft}
              mutatePool={mutatePool}
            />
          )}

          {subTab === 'items' && (
            <WorkshopItemsTab
              draftObj={draftObj}
              currentPool={currentPool}
              applyDraft={applyDraft}
              mutatePool={mutatePool}
            />
          )}

          {subTab === 'advanced' && (
            <WorkshopAdvancedTab
              draftObj={draftObj}
              currentPool={currentPool}
              mutatePool={mutatePool}
            />
          )}
        </div>
      )}
    </div>
  );
}
