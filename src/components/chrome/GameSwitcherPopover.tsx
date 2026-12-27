import { useCallback, useRef, useState } from 'react';
import { ChevronDown, Sparkles, Trash2 } from 'lucide-react';
import { useDismissableLayer } from '../../hooks/useDismissableLayer';
import { useGachaStore } from '../../state/GachaStore';

export function GameSwitcherPopover() {
  const {
    packManifest,
    activePackId,
    activePack,
    switchPack,
    deleteCustomPack,
  } = useGachaStore();
  const [open, setOpen] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setConfirmDeleteId(null);
  }, []);
  useDismissableLayer(wrapRef, open, close);

  const activeEntry = packManifest.find((p) => p.id === activePackId);
  const gameEntries = packManifest.filter((p) => p.kind === 'game');
  const customEntries = packManifest.filter((p) => p.kind === 'custom');

  const displayName =
    activeEntry?.gameShortName ||
    activeEntry?.shortTitle ||
    activePack?.gameShortName ||
    activePack?.shortTitle ||
    '选择游戏';
  const accentColor = activeEntry?.themeColor || '#63d8ff';
  const fitClass = activeEntry?.thumbFit && activeEntry.thumbFit !== 'contain' ? `fit-${activeEntry.thumbFit}` : '';

  return (
    <div className="popover-anchor" ref={wrapRef}>
      <button
        type="button"
        className={`header-pill game-switcher-btn ${open ? 'open' : ''}`}
        style={{ ['--game-color' as string]: accentColor }}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="切换游戏或规则包"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="switcher-avatar">
          {activeEntry?.thumbUrl ? (
            <img
              src={activeEntry.thumbUrl}
              alt=""
              referrerPolicy="no-referrer"
              className={fitClass}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : null}
          {displayName.slice(0, 1)}
        </span>
        <span className="switcher-name">{displayName}</span>
        {activeEntry?.kind === 'custom' && <span className="switcher-tag">改</span>}
        <ChevronDown size={14} className={`chevron-icon ${open ? 'rotated' : ''}`} />
      </button>

      {open && (
        <div className="header-popover game-popover" role="dialog" aria-label="选择游戏">
          <div className="popover-section-title">选择游戏</div>
          <div className="game-popover-grid">
            {gameEntries.map((gp) => {
              const gpFit = gp.thumbFit && gp.thumbFit !== 'contain' ? `fit-${gp.thumbFit}` : '';
              const active = gp.id === activePackId;
              return (
                <button
                  key={gp.id}
                  type="button"
                  className={`game-popover-tile ${active ? 'active' : ''}`}
                  style={{ ['--game-color' as string]: gp.themeColor }}
                  onClick={() => {
                    switchPack(gp.id);
                    setOpen(false);
                  }}
                >
                  <span className="game-tile-avatar">
                    {gp.thumbUrl ? (
                      <img
                        src={gp.thumbUrl}
                        alt=""
                        referrerPolicy="no-referrer"
                        className={gpFit}
                        onError={(e) => {
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : null}
                    {(gp.gameShortName || gp.shortTitle).slice(0, 1)}
                  </span>
                  <span className="game-tile-text">
                    <strong>{gp.gameShortName || gp.shortTitle}</strong>
                    <small>{gp.poolCount} 个卡池</small>
                  </span>
                </button>
              );
            })}
          </div>

          {customEntries.length > 0 && (
            <div className="popover-section">
              <div className="popover-section-title">
                <Sparkles size={12} /> 我的自定义规则
              </div>
              <div className="popover-list">
                {customEntries.map((cp) => (
                  <div key={cp.id} className={`popover-list-row ${cp.id === activePackId ? 'active' : ''}`}>
                    <button
                      type="button"
                      className="popover-list-main"
                      onClick={() => {
                        switchPack(cp.id);
                        setOpen(false);
                      }}
                    >
                      <strong>{cp.shortTitle}</strong>
                      <small>{cp.poolCount} 池</small>
                    </button>
                    {confirmDeleteId === cp.id ? (
                      <div className="inline-actions">
                        <button
                          type="button"
                          className="button danger tiny"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                            deleteCustomPack(cp.id);
                          }}
                        >
                          确认
                        </button>
                        <button
                          type="button"
                          className="button ghost tiny"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(null);
                          }}
                        >
                          取消
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="icon-button small"
                        title="删除自定义规则"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(cp.id);
                        }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
