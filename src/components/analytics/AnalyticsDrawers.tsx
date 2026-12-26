import { BarChart3, Play, SlidersHorizontal } from 'lucide-react';
import type { MonteCarloResult } from '../../engine/analytics';
import { freeBonusCurrencyId } from '../../engine/engine';
import type { BannerConfig, EngineState } from '../../engine/types';
import { integer, percent, rarityColor } from '../../utils/format';

export function AnalyticsDrawers({
  pool,
  state,
  result,
  running,
  isComboActive,
  trials,
  seed,
  autoSpark,
  autoMilestones,
  autoUseFreePulls,
  onTrialsChange,
  onSeedChange,
  onAutoSparkChange,
  onAutoMilestonesChange,
  onAutoUseFreePullsChange,
  onRunDeepLongRunCheck,
}: {
  pool: BannerConfig;
  state: EngineState;
  result: MonteCarloResult | null;
  running: boolean;
  isComboActive: boolean;
  trials: number;
  seed: string;
  autoSpark: boolean;
  autoMilestones: boolean;
  autoUseFreePulls: boolean;
  onTrialsChange: (n: number) => void;
  onSeedChange: (s: string) => void;
  onAutoSparkChange: (v: boolean) => void;
  onAutoMilestonesChange: (v: boolean) => void;
  onAutoUseFreePullsChange: (v: boolean) => void;
  onRunDeepLongRunCheck: () => void;
}) {
  return (
    <>
      <details className="panel-card planner-drawer">
        <summary>
          <SlidersHorizontal size={14} /> 高级模拟设置（样本数：{integer(trials)} · 随机种子）
        </summary>
        <div className="planner-drawer-body">
          <div className="field-grid-2">
            <label className="field-block">
              <span>模拟样本数</span>
              <select value={trials} onChange={(e) => onTrialsChange(Number(e.target.value))}>
                {[5000, 10000, 50000, 100000].map((n) => (
                  <option key={n} value={n}>
                    {integer(n)} 次{n === 10000 ? '（推荐 · 约 0.1 秒）' : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>随机种子（相同种子结果可复现）</span>
              <input value={seed} onChange={(e) => onSeedChange(e.target.value)} />
            </label>
          </div>
          <div className="drawer-switches">
            {pool.spark && (
              <label className="checkbox-inline compact-label">
                <input
                  type="checkbox"
                  checked={autoSpark}
                  onChange={(e) => onAutoSparkChange(e.target.checked)}
                />
                满额自动用井票兑换目标
              </label>
            )}
            {Boolean(pool.milestones?.length) && (
              <label className="checkbox-inline compact-label">
                <input
                  type="checkbox"
                  checked={autoMilestones}
                  onChange={(e) => onAutoMilestonesChange(e.target.checked)}
                />
                里程碑赠送自动领取
              </label>
            )}
            {freeBonusCurrencyId(pool) && (
              <label className="checkbox-inline compact-label">
                <input
                  type="checkbox"
                  checked={autoUseFreePulls}
                  onChange={(e) => onAutoUseFreePullsChange(e.target.checked)}
                />
                自动使用加急免费十连
              </label>
            )}
          </div>
        </div>
      </details>

      <details className="panel-card planner-drawer">
        <summary>
          <BarChart3 size={14} /> 官方公示概率对照与 20 万抽深度校验
        </summary>
        <div className="planner-drawer-body">
          <div className="section-heading-inline">
            <p className="muted small-text" style={{ margin: 0 }}>
              对比配置基础概率、官方综合公示率与 20 万抽连续采样稳态结果，验证卡池模型准确度。
            </p>
            <button
              type="button"
              className="button secondary small"
              disabled={running || isComboActive}
              title={isComboActive ? '请先切到单池目标后再运行单池 20 万抽校验' : ''}
              onClick={onRunDeepLongRunCheck}
            >
              <Play size={14} /> 运行 20 万抽校验
            </button>
          </div>

          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>星级</th>
                  <th>基础概率</th>
                  <th>官方公示综合率</th>
                  <th>20 万抽模拟综合率</th>
                  <th>20 万抽 UP 率</th>
                  <th>你当前手动占比</th>
                </tr>
              </thead>
              <tbody>
                {Object.keys(pool.baseRates)
                  .sort((a, b) => Number(b) - Number(a))
                  .map((r) => (
                    <tr key={r}>
                      <td>
                        <span className="rarity-dot-label" style={{ color: rarityColor(Number(r)) }}>
                          ●
                        </span>
                        {pool.rarityLabels[r] || `${r}★`}
                      </td>
                      <td>{percent(pool.baseRates[r], 2)}</td>
                      <td>
                        {pool.officialReferenceRates?.[r]?.consolidated !== undefined ? (
                          percent(pool.officialReferenceRates[r].consolidated!, 2)
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>{result?.longRun ? percent(result.longRun.rarityRates[r] || 0, 3) : '—'}</td>
                      <td>
                        {result?.longRun && pool.featuredRules.some((f) => String(f.rarity) === r) ? (
                          percent(result.longRun.upGroupRates[r] || 0, 3)
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>{percent((state.rarityCounts[r] || 0) / Math.max(1, state.totalPulls), 2)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </details>
    </>
  );
}
