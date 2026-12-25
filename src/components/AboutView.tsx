import { ArrowRight, BookOpen, Cpu, ExternalLink, HardDrive, Layers, ShieldCheck, Sparkles, Tag } from 'lucide-react';
import { GAME_MANIFEST } from '../presets/registry';
import { useGachaStore } from '../state/GachaStore';

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
const DATA_VERSION_DATE = '2026-12-25';
const REPO_URL = 'https://github.com/WTYJ/star-orbit-gacha';
const RELEASES_URL = `${REPO_URL}/releases`;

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
            <a className="button ghost" href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub 仓库 <ExternalLink size={13} />
            </a>
          </div>
        </div>

        <div className="about-meta-grid">
          <div className="about-meta-card">
            <Tag size={18} />
            <span>当前版本</span>
            <strong>v{APP_VERSION}</strong>
            <small>
              数据核对 {DATA_VERSION_DATE} ·{' '}
              <a className="about-inline-link" href={RELEASES_URL} target="_blank" rel="noreferrer">
                更新日志
              </a>
            </small>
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
