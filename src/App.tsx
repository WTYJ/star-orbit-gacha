import { BarChart3, BookOpen, Download, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnalyticsView } from './components/AnalyticsView';
import { ResearchView } from './components/ResearchView';
import { SimulatorView } from './components/SimulatorView';
import { WorkshopView } from './components/WorkshopView';
import { useGachaStore } from './state/GachaStore';
import { downloadJson } from './storage';

export function App() {
  const { tab, setTab, activePack, isPackLoading, loadError, toast } = useGachaStore();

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
            className="button ghost small"
            disabled={!activePack}
            onClick={() => activePack && downloadJson(`${activePack.shortTitle}-pack.json`, activePack)}
            title="导出当前生效的完整规则配置"
          >
            <Download size={14} /> 导出规则
          </button>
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
