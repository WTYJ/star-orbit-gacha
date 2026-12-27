import { lazy, Suspense, useState } from 'react';
import { BarChart3, History, Info, Power, SlidersHorizontal, Sparkles, Undo2 } from 'lucide-react';
import { BrandMark } from './components/BrandMark';
import { GameSwitcherPopover } from './components/chrome/GameSwitcherPopover';
import { SettingsPopover } from './components/chrome/SettingsPopover';
import { WalletPopover } from './components/chrome/WalletPopover';
import { SimulatorView } from './components/SimulatorView';
import { useGachaStore } from './state/GachaStore';

const AnalyticsView = lazy(() => import('./components/AnalyticsView').then((m) => ({ default: m.AnalyticsView })));
const WorkshopView = lazy(() => import('./components/WorkshopView').then((m) => ({ default: m.WorkshopView })));
const ResearchView = lazy(() => import('./components/ResearchView').then((m) => ({ default: m.ResearchView })));
const AboutView = lazy(() => import('./components/AboutView').then((m) => ({ default: m.AboutView })));

const LOCAL_CONTROL_ENABLED = typeof __GACHA_LOCAL_CONTROL__ !== 'undefined' && __GACHA_LOCAL_CONTROL__;

export function App() {
  const {
    tab,
    setTab,
    activePack,
    isPackLoading,
    loadError,
    canUndo,
    undoCount,
    undo,
    toast,
    notify,
  } = useGachaStore();
  const [mobileSimPane, setMobileSimPane] = useState<'stage' | 'records'>('stage');
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);

  const handleShutdownServer = async () => {
    setShuttingDown(true);
    try {
      const res = await fetch('/__local/shutdown', {
        method: 'POST',
        headers: { 'X-Gacha-Local-Control': '1' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setServerStopped(true);
    } catch {
      setServerStopped(true);
    } finally {
      setShuttingDown(false);
      setConfirmShutdown(false);
    }
  };

  if (serverStopped) {
    return (
      <div className="error-boundary-shell">
        <div className="error-boundary-card panel-card">
          <Power size={32} style={{ color: '#67e3ad', marginBottom: 10 }} />
          <h1>本地服务已安全关闭</h1>
          <p className="muted">
            你的抽卡记录、保底进度与自定义卡包均已保存在当前浏览器本地，现在可以直接关闭此标签页。
          </p>
          <p className="muted small-text" style={{ marginBottom: 0 }}>
            下次使用时，双击项目目录中的「一键启动.command」或在终端运行 <code>./start.sh</code> 即可重新启动。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-left">
          <button
            type="button"
            className="brand-compact"
            onClick={() => {
              setTab('simulator');
              setMobileSimPane('stage');
            }}
            title="回到抽卡台"
          >
            <div className="brand-mark">
              <BrandMark />
            </div>
            <strong className="brand-title">星轨工坊</strong>
          </button>

          <GameSwitcherPopover />
        </div>

        <nav className="main-nav" aria-label="主导航">
          <button
            type="button"
            className={tab === 'simulator' ? 'active' : ''}
            onClick={() => {
              setTab('simulator');
              setMobileSimPane('stage');
            }}
          >
            <Sparkles size={16} /> 抽卡
          </button>
          <button
            type="button"
            className={tab === 'analytics' ? 'active' : ''}
            onClick={() => setTab('analytics')}
          >
            <BarChart3 size={16} /> 概率测算
          </button>
          <button
            type="button"
            className={tab === 'workshop' ? 'active' : ''}
            onClick={() => setTab('workshop')}
          >
            <SlidersHorizontal size={16} /> 自定义规则
          </button>
          <button
            type="button"
            className={tab === 'about' ? 'active' : ''}
            onClick={() => setTab('about')}
          >
            <Info size={16} /> 关于
          </button>
        </nav>

        <div className="header-actions">
          <WalletPopover />

          <button
            type="button"
            className="icon-button header-icon-btn undo-btn"
            disabled={!canUndo}
            onClick={undo}
            title={canUndo ? `撤销上一步（快捷键 Z，可撤销 ${undoCount} 步）` : '暂无可撤销操作'}
            aria-label="撤销上一步"
          >
            <Undo2 size={16} />
            {undoCount > 0 && <span className="undo-badge">{undoCount > 9 ? '9+' : undoCount}</span>}
          </button>

          <SettingsPopover />

          {LOCAL_CONTROL_ENABLED &&
            (confirmShutdown ? (
              <div className="shutdown-confirm-group">
                <button
                  type="button"
                  className="button danger small"
                  disabled={shuttingDown}
                  onClick={handleShutdownServer}
                >
                  {shuttingDown ? '退出中…' : '确认退出'}
                </button>
                <button
                  type="button"
                  className="button ghost small"
                  disabled={shuttingDown}
                  onClick={() => {
                    setConfirmShutdown(false);
                    notify('已取消退出');
                  }}
                >
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="icon-button header-icon-btn danger-icon-btn"
                onClick={() => setConfirmShutdown(true)}
                title="一键关闭本地后台服务"
                aria-label="退出本地服务"
              >
                <Power size={16} />
              </button>
            ))}
        </div>
      </header>

      <div className="page-container">
        {loadError && <div className="error-banner">卡包加载失败：{loadError}</div>}
        {tab === 'simulator' && <SimulatorView mobilePane={mobileSimPane} />}
        {tab !== 'simulator' && (
          <Suspense
            fallback={
              <div className="loading-shell">
                <div className="loading-spinner" />
                <span>正在按需加载视图…</span>
              </div>
            }
          >
            {tab === 'analytics' && <AnalyticsView />}
            {tab === 'workshop' && <WorkshopView />}
            {tab === 'research' && <ResearchView />}
            {tab === 'about' && <AboutView />}
          </Suspense>
        )}
        {isPackLoading && !activePack && (
          <div className="loading-shell">
            <div className="loading-spinner" />
            <span>正在按需加载卡包…</span>
          </div>
        )}
      </div>

      <footer className="app-footer">
        <span>
          星轨工坊 v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.2.0'} · 非官方抽卡模拟工具 · 数据仅保存在本地浏览器
        </span>
        <div className="footer-links">
          <button type="button" className="link-button" onClick={() => setTab('about')}>
            关于
          </button>
          <span className="footer-sep">·</span>
          <button type="button" className="link-button" onClick={() => setTab('research')}>
            官方概率出处与机制说明
          </button>
        </div>
      </footer>

      <nav className="mobile-bottom-nav" aria-label="移动端底部导航">
        <button
          type="button"
          className={tab === 'simulator' && mobileSimPane === 'stage' ? 'active' : ''}
          onClick={() => {
            setTab('simulator');
            setMobileSimPane('stage');
          }}
        >
          <Sparkles size={20} />
          <span>抽卡</span>
        </button>
        <button
          type="button"
          className={tab === 'simulator' && mobileSimPane === 'records' ? 'active' : ''}
          onClick={() => {
            setTab('simulator');
            setMobileSimPane('records');
          }}
        >
          <History size={20} />
          <span>记录</span>
        </button>
        <button
          type="button"
          className={tab === 'analytics' ? 'active' : ''}
          onClick={() => setTab('analytics')}
        >
          <BarChart3 size={20} />
          <span>测算</span>
        </button>
        <button
          type="button"
          className={tab === 'workshop' ? 'active' : ''}
          onClick={() => setTab('workshop')}
        >
          <SlidersHorizontal size={20} />
          <span>改规则</span>
        </button>
      </nav>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
