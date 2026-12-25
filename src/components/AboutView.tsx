import { ArrowRight, BookOpen, Cpu, HardDrive, Layers, ShieldCheck, Sparkles, Tag } from 'lucide-react';
import { GAME_MANIFEST } from '../presets/registry';
import { useGachaStore } from '../state/GachaStore';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
const DATA_VERSION_DATE = '2026-12-25';

const CHANGELOG = [
  {
    version: 'v1.0.0',
    date: '2026-12-25',
    badge: '当前版本',
    highlights: [
      '收录明日方舟、原神、崩坏：星穹铁道、鸣潮、绝区零、明日方舟：终末地、异环、白银之城共 8 款正式游戏卡包（按官方公测时间排序），全量配齐角色与武器/动机/弧盘游戏内贴图。',
      '内置 8 套游戏专属机制插件：捕获明光、星缘相邀 8 槽、150 定向选调、终末地 120 抽一次性大保底与武库申领、白银之城常驻不重置双轨保底、异环 70 抽棋盘变格与 60/80 弧盘研募等。',
      '全新玩家导向前端：顶部紧凑导航、一键清空当前卡池记录、抽到出金 / 抽到 UP 快捷抽取、双轴累计达成率统计图（含 0+1 跨池联算）及可视化规则工坊。',
      '支持纯本地离线持久化、JSON / CSV 存档与规则包导入导出，并提供 macOS 一键启动与安全退出脚本。',
    ],
  },
];

export function AboutView() {
  const { setTab, switchPack } = useGachaStore();
  const totalPools = GAME_MANIFEST.reduce((sum, g) => sum + g.poolCount, 0);

  return (
    <div className="about-view">
      <section className="panel-card about-hero">
        <div className="about-hero-main">
          <div className="about-brand-row">
            <div className="about-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 40 40">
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
              <div className="about-title-line">
                <h1>星轨工坊</h1>
                <span className="about-version-pill">v{APP_VERSION}</span>
                <span className="about-stage-pill">正式版</span>
              </div>
              <p className="about-tagline">
                面向玩家的纯本地二游抽卡模拟器、概率测算台与可视化机制实验工坊。
              </p>
            </div>
          </div>

          <div className="about-hero-actions">
            <button type="button" className="button primary" onClick={() => setTab('simulator')}>
              <Sparkles size={14} /> 返回抽卡台
            </button>
            <button type="button" className="button ghost" onClick={() => setTab('research')}>
              <BookOpen size={14} /> 官方概率出处与机制说明
            </button>
          </div>
        </div>

        <div className="about-meta-grid">
          <div className="about-meta-card">
            <Tag size={18} />
            <span>当前版本</span>
            <strong>v{APP_VERSION}</strong>
            <small>数据核对日期 {DATA_VERSION_DATE}</small>
          </div>
          <div className="about-meta-card">
            <Layers size={18} />
            <span>内置正式游戏</span>
            <strong>{GAME_MANIFEST.length} 款游戏</strong>
            <small>合计 {totalPools} 个独立卡池</small>
          </div>
          <div className="about-meta-card">
            <Cpu size={18} />
            <span>核心架构</span>
            <strong>纯前端 + Worker</strong>
            <small>React 19 · TypeScript · Vite · Zod</small>
          </div>
          <div className="about-meta-card">
            <HardDrive size={18} />
            <span>数据存储与隐私</span>
            <strong>100% 本地运行</strong>
            <small>零云端上报 · 支持 JSON/CSV 导出</small>
          </div>
        </div>
      </section>

      <section className="panel-card about-section">
        <div className="panel-title-row">
          <div>
            <h2>已收录正式游戏（按公测时间排序）</h2>
            <p className="muted small-text">点击任意卡片即可直接进入对应游戏的抽卡台。</p>
          </div>
        </div>
        <div className="about-games-grid">
          {GAME_MANIFEST.map((gp) => {
            const fitClass = gp.thumbFit && gp.thumbFit !== 'contain' ? `fit-${gp.thumbFit}` : '';
            return (
              <button
                key={gp.id}
                type="button"
                className="about-game-card"
                style={{ ['--game-color' as string]: gp.themeColor }}
                onClick={() => {
                  switchPack(gp.id);
                  setTab('simulator');
                }}
              >
                <span className="about-game-avatar">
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
                <span className="about-game-info">
                  <strong>{gp.gameShortName || gp.shortTitle}</strong>
                  <small>{gp.poolCount} 个卡池</small>
                </span>
                <ArrowRight size={14} className="about-game-arrow" />
              </button>
            );
          })}
        </div>
      </section>

      <section className="panel-card about-section">
        <h2>版本更新记录</h2>
        <div className="about-changelog">
          {CHANGELOG.map((entry) => (
            <article key={entry.version} className="changelog-item">
              <div className="changelog-head">
                <strong>{entry.version}</strong>
                {entry.badge && <span className="about-stage-pill">{entry.badge}</span>}
                <span className="muted small-text">{entry.date}</span>
              </div>
              <ul>
                {entry.highlights.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <div className="disclaimer-box about-disclaimer">
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2, color: 'var(--cyan)' }} />
        <span>
          <strong>非官方免责声明：</strong>
          星轨工坊为非商业、非官方的抽卡机制模拟与概率学习工具，与各游戏研发及发行厂商无任何关联；
          所涉游戏名称、角色/武器/动机/弧盘名称与美术素材版权均归原权利人所有。
          所有模拟与概率测算仅作数学期望参考，不构成任何消费建议，请理性游戏、适度消费。
        </span>
      </div>
    </div>
  );
}
