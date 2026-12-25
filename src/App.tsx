import { useState } from 'react';
import { BarChart3, BookOpen, Download, Power, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { ResearchView } from './components/ResearchView';
import { SimulatorView } from './components/SimulatorView';
import { WorkshopView } from './components/WorkshopView';
import { useGachaStore } from './state/GachaStore';
import { downloadJson } from './storage';

const LOCAL_CONTROL_ENABLED = typeof __GACHA_LOCAL_CONTROL__ !== 'undefined' && __GACHA_LOCAL_CONTROL__;

export function App() {
  const { tab, setTab, activePack, isPackLoading, loadError, toast, notify } = useGachaStore();
  const [confirmShutdown, setConfirmShutdown] = useState(false);
  const [shuttingDown, setShuttingDown] = useState(false);
  const [serverStopped, setServerStopped] = useState(false);

  const handleShutdownServer = async () => {
    setShuttingDown(true);
    try {
      const res = await fetch('/__local/shutdown', { method: 'POST' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setServerStopped(true);
    } catch {
      // 若服务已迅速退出导致连接断开，同样视为退出成功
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
          <Power size={34} style={{ color: '#67e3ad', marginBottom: 10 }} />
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
        <button className="brand-block" onClick={() => setTab('simulator')}>
          <div className="brand-mark">
            <svg viewBox="0 0 40 40" aria-hidden="true">
              <circle cx="20" cy="20" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
              <ellipse
                cx="20"
                cy="20"
                rx="18"
                ry="6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                transform="rotate(-28 20 20)"
              />
              <circle cx="33" cy="12" r="2.5" fill="#f6c453" />
            </svg>
          </div>
          <div>
            <strong>星轨工坊</strong>
            <span>GACHA LAB · 抽卡机制框架</span>
          </div>
        </button>

        <nav className="main-nav" aria-label="主导航">
          <button className={tab === 'simulator' ? 'active' : ''} onClick={() => setTab('simulator')}>
            <Sparkles size={16} /> 模拟抽卡
          </button>
          <button className={tab === 'analytics' ? 'active' : ''} onClick={() => setTab('analytics')}>
            <BarChart3 size={16} /> 概率与统计
          </button>
          <button className={tab === 'workshop' ? 'active' : ''} onClick={() => setTab('workshop')}>
            <SlidersHorizontal size={16} /> 规则工作台
          </button>
          <button className={tab === 'research' ? 'active' : ''} onClick={() => setTab('research')}>
            <BookOpen size={16} /> 调研与架构
          </button>
        </nav>

        <div className="header-actions">
          <button
            className="button ghost small hide-on-mobile"
            disabled={!activePack}
            onClick={() => activePack && downloadJson(`${activePack.shortTitle}-pack.json`, activePack)}
            title="导出当前生效的完整规则配置"
          >
            <Download size={14} /> 导出规则
          </button>

          {LOCAL_CONTROL_ENABLED &&
            (confirmShutdown ? (
              <div className="shutdown-confirm-group">
                <button
                  className="button danger small"
                  disabled={shuttingDown}
                  onClick={handleShutdownServer}
                >
                  {shuttingDown ? '退出中…' : '确认退出'}
                </button>
                <button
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
                className="button danger-ghost small"
                onClick={() => setConfirmShutdown(true)}
                title="一键关闭本地后台服务"
              >
                <Power size={14} /> 退出服务
              </button>
            ))}
        </div>
      </header>

      <div className="page-container">
        {loadError && <div className="error-banner">卡包加载失败：{loadError}</div>}
        {tab === 'simulator' && <SimulatorView />}
        {tab === 'analytics' && <AnalyticsView />}
        {tab === 'workshop' && <WorkshopView />}
        {tab === 'research' && <ResearchView />}
        {isPackLoading && !activePack && (
          <div className="loading-shell">
            <div className="loading-spinner" />
            <span>正在按需加载卡包…</span>
          </div>
        )}
      </div>

      <footer className="app-footer">
        <span>星轨工坊 · 与具体游戏解耦的二游抽卡模拟框架</span>
        <span>数据仅保存在当前浏览器 localStorage · 非官方模拟工具 · 请理性消费</span>
      </footer>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
