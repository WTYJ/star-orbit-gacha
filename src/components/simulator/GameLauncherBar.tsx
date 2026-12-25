import { useState } from 'react';
import { BarChart3, Info, Settings2, Undo2 } from 'lucide-react';
import { useGachaStore } from '../../state/GachaStore';

export function GameLauncherBar() {
  const {
    packManifest,
    activePackId,
    activePack,
    prefs,
    canUndo,
    switchPack,
    updatePrefs,
    undo,
    setTab,
  } = useGachaStore();
  const [showAssumption, setShowAssumption] = useState(false);

  const gameEntries = packManifest.filter((p) => p.kind === 'game');
  const templateEntries = packManifest.filter((p) => p.kind !== 'game' && p.kind !== 'custom');
  const customEntries = packManifest.filter((p) => p.kind === 'custom');

  return (
    <section className="launcher-dock" aria-label="游戏与规则切换">
      <div className="launcher-top-row">
        {gameEntries.map((gp) => {
          const fitClass = gp.thumbFit && gp.thumbFit !== 'contain' ? `fit-${gp.thumbFit}` : '';
          return (
            <button
              key={gp.id}
              className={`game-tile ${gp.id === activePackId ? 'active' : ''}`}
              style={{ ['--game-color' as string]: gp.themeColor }}
              onClick={() => switchPack(gp.id)}
              title={`${gp.title}（${gp.poolCount} 个卡池）`}
            >
              <span className="game-tile-avatar">
                {gp.thumbUrl ? (
                  <img
                    src={gp.thumbUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    className={fitClass}
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : null}
                {(gp.gameShortName || gp.shortTitle).slice(0, 1)}
              </span>
              <span className="game-tile-text">
                <strong>{gp.gameShortName || gp.shortTitle}</strong>
                <small>{gp.poolCount} 池{gp.id === activePackId ? ' · 进行中' : ''}</small>
              </span>
            </button>
          );
        })}
      </div>

      <div className="control-strip">
        <div className="control-strip-left">
          <select
            className="template-select"
            aria-label="切换正式游戏、参考模板或自定义卡包"
            value={activePackId}
            onChange={(e) => switchPack(e.target.value)}
          >
            <optgroup label="六款正式游戏">
              {gameEntries.map((p) => (
                <option key={p.id} value={p.id}>{p.gameShortName || p.shortTitle}</option>
              ))}
            </optgroup>
            <optgroup label="机制参考与原创实验模板">
              {templateEntries.map((p) => (
                <option key={p.id} value={p.id}>{p.shortTitle}</option>
              ))}
            </optgroup>
            {customEntries.length > 0 && (
              <optgroup label="我的自定义卡包">
                {customEntries.map((p) => (
                  <option key={p.id} value={p.id}>{p.shortTitle}</option>
                ))}
              </optgroup>
            )}
          </select>
          {activePack && <span className={`kind-badge kind-${activePack.kind}`}>{activePack.gameLabel}</span>}
        </div>

        <div className="control-strip-right">
          <label className={`mode-pill ${prefs.freeMode ? 'active' : ''}`} title="开启后不扣钱包货币，仅统计理论消耗">
            <input
              type="checkbox"
              checked={prefs.freeMode}
              onChange={(e) => updatePrefs({ freeMode: e.target.checked })}
            />
            无限资源
          </label>
          {!prefs.freeMode && (
            <label className="mode-pill" title="票券不足时按兑换规则自动用基础货币补票">
              <input
                type="checkbox"
                checked={prefs.autoConvert}
                onChange={(e) => updatePrefs({ autoConvert: e.target.checked })}
              />
              自动补票
            </label>
          )}
          {activePack?.supportsRadianceFitToggle && activePack.kind !== 'custom' && (
            <label
              className={`mode-pill ${prefs.simplifiedRadianceFit ? 'active' : ''}`}
              title="开启后合并 3 连歪保护使非必得 5★ 综合 UP 精确为 55%；关闭则仅启用确定性 3 连歪保护（~53.33%）"
            >
              <input
                type="checkbox"
                checked={prefs.simplifiedRadianceFit}
                onChange={(e) => updatePrefs({ simplifiedRadianceFit: e.target.checked })}
              />
              明光 55% 拟合
            </label>
          )}
          <button
            className={`mode-pill ${showAssumption ? 'info-active' : ''}`}
            onClick={() => setShowAssumption((v) => !v)}
            aria-expanded={showAssumption}
          >
            <Info size={13} /> 口径说明
          </button>
          <button className="button ghost small" onClick={undo} disabled={!canUndo} title="撤销上一步操作（快捷键 Z）">
            <Undo2 size={14} /> 撤销
          </button>
          <button className="button ghost small" onClick={() => setTab('workshop')}>
            <Settings2 size={14} /> 改规则
          </button>
          <button className="button ghost small" onClick={() => setTab('analytics')}>
            <BarChart3 size={14} /> 概率分析
          </button>
        </div>
      </div>

      {showAssumption && activePack && (
        <div className="assumption-drawer">
          <Info size={15} />
          <div>
            <strong>参数口径：</strong>
            {activePack.assumptionNote}
          </div>
          <button className="link-button" onClick={() => setTab('research')}>
            查看完整调研与来源 →
          </button>
        </div>
      )}
    </section>
  );
}
