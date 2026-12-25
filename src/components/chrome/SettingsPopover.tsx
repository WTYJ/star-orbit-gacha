import { useEffect, useRef, useState } from 'react';
import { BookOpen, Download, Info, Settings, Upload } from 'lucide-react';
import { useGachaStore } from '../../state/GachaStore';
import { downloadJson, normalizeEngineState } from '../../storage';

export function SettingsPopover() {
  const {
    activePack: pack,
    state,
    prefs,
    updatePrefs,
    setSeed,
    replaceState,
    setTab,
    notify,
  } = useGachaStore();

  const [open, setOpen] = useState(false);
  const [seedInput, setSeedInput] = useState(() => `seed-${Math.random().toString(36).slice(2, 8)}`);
  const wrapRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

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

  return (
    <div className="popover-anchor" ref={wrapRef}>
      <button
        type="button"
        className={`icon-button header-icon-btn ${open ? 'active' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="设置与存档"
        title="抽卡偏好与存档管理"
        onClick={() => setOpen((v) => !v)}
      >
        <Settings size={16} />
      </button>

      {open && (
        <div className="header-popover settings-popover" role="dialog" aria-label="偏好设置">
          <div className="popover-section-title">抽卡体验</div>
          <div className="settings-toggle-list">
            <label className="popover-switch">
              <span>抽卡后自动弹出结果</span>
              <input
                type="checkbox"
                checked={prefs.autoOpenResults}
                onChange={(e) => updatePrefs({ autoOpenResults: e.target.checked })}
              />
            </label>
            <label className="popover-switch">
              <span>跳过光效与入场动画</span>
              <input
                type="checkbox"
                checked={prefs.skipAnimations}
                onChange={(e) => updatePrefs({ skipAnimations: e.target.checked })}
              />
            </label>
            <label className="popover-switch">
              <span>默认卡背盲抽（点击翻牌）</span>
              <input
                type="checkbox"
                checked={prefs.blindMode}
                onChange={(e) => updatePrefs({ blindMode: e.target.checked })}
              />
            </label>
            <label className="popover-switch">
              <span>结果卡片显示序号与当抽概率</span>
              <input
                type="checkbox"
                checked={prefs.showCardRates}
                onChange={(e) => updatePrefs({ showCardRates: e.target.checked })}
              />
            </label>
            {pack?.supportsRadianceFitToggle && pack.kind !== 'custom' && (
              <label
                className="popover-switch"
                title="开启后合并 3 连歪保护使小保底综合 UP 精确为 55%；关闭则仅启用确定性 3 连歪必中（~53.33%）"
              >
                <span>捕获明光 55% 综合拟合</span>
                <input
                  type="checkbox"
                  checked={prefs.simplifiedRadianceFit}
                  onChange={(e) => updatePrefs({ simplifiedRadianceFit: e.target.checked })}
                />
              </label>
            )}
          </div>

          <div className="popover-section">
            <div className="popover-section-title">随机种子</div>
            <div className="seed-row">
              <input
                value={seedInput}
                onChange={(e) => setSeedInput(e.target.value)}
                placeholder="输入种子文本"
              />
              <button
                type="button"
                className="button ghost small"
                onClick={() => {
                  setSeed(seedInput);
                  notify(`已应用随机种子：${seedInput}`);
                }}
              >
                应用
              </button>
            </div>
          </div>

          {pack && state && (
            <div className="popover-section">
              <div className="popover-section-title">存档与规则</div>
              <div className="button-pair">
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => downloadJson(`${pack.id}-session.json`, { packId: pack.id, state })}
                >
                  <Download size={13} /> 导出存档
                </button>
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={13} /> 导入存档
                </button>
              </div>
              <button
                type="button"
                className="button ghost small full-width"
                style={{ marginTop: 6 }}
                onClick={() => downloadJson(`${pack.shortTitle}-pack.json`, pack)}
              >
                <Download size={13} /> 导出当前规则 JSON
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const parsed = JSON.parse(await file.text());
                    replaceState(normalizeEngineState(parsed.state ?? parsed, pack));
                    notify('存档已导入当前游戏');
                    setOpen(false);
                  } catch {
                    notify('文件不是有效的 JSON 存档');
                  }
                  e.target.value = '';
                }}
              />
            </div>
          )}

          <div className="popover-section">
            <button
              type="button"
              className="popover-link-row"
              onClick={() => {
                setTab('research');
                setOpen(false);
              }}
            >
              <BookOpen size={14} />
              <span>概率数据来源与机制说明</span>
            </button>
            <button
              type="button"
              className="popover-link-row"
              style={{ marginTop: 6 }}
              onClick={() => {
                setTab('about');
                setOpen(false);
              }}
            >
              <Info size={14} />
              <span>关于星轨工坊（v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0'}）</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
