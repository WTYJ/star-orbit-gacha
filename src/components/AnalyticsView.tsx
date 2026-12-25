import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Play, Square, Target, TrendingUp } from 'lucide-react';
import { computeTierCurve, type MonteCarloTarget } from '../engine/analytics';
import { freeBonusCurrencyId } from '../engine/engine';
import { useMonteCarlo } from '../hooks/useMonteCarlo';
import { useGachaStore } from '../state/GachaStore';
import { integer, percent, rarityColor } from '../utils/format';
import { MonteCarloHistogram } from './MonteCarloHistogram';
import { TierCurveChart } from './TierCurveChart';

export function AnalyticsView() {
  const { activePack: pack, currentPool: pool, state, packManifest, switchPack, selectPool } = useGachaStore();

  const pityRarities = useMemo(() => {
    if (!pool) return [];
    const fromPity = pool.pityRules.map((r) => r.rarity);
    if (fromPity.length) return [...new Set(fromPity)].sort((a, b) => b - a);
    return Object.keys(pool.baseRates).map(Number).sort((a, b) => b - a).slice(0, 2);
  }, [pool]);

  const defaultTier = pityRarities[0] ?? 5;
  const [curveRarity, setCurveRarity] = useState(defaultTier);
  const [curveFromCurrent, setCurveFromCurrent] = useState(true);

  const defaultTarget = useMemo(() => {
    if (!pack || !pool) return '';
    const featured = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
    if (featured?.upItemIds[0]) return `item:${featured.upItemIds[0]}`;
    const highestItem = pool.itemIds
      .map((id) => pack.items.find((i) => i.id === id))
      .filter((i): i is NonNullable<typeof i> => Boolean(i))
      .sort((a, b) => b.rarity - a.rarity)[0];
    return `item:${highestItem?.id || pack.items[0]?.id || ''}`;
  }, [pool, pack]);

  const [targetValue, setTargetValue] = useState(defaultTarget);
  const [copies, setCopies] = useState(1);
  const [trials, setTrials] = useState(10000);
  const [maxPulls, setMaxPulls] = useState(360);
  const [seed, setSeed] = useState('analysis-2026');
  const [useCurrentState, setUseCurrentState] = useState(true);
  const [autoSpark, setAutoSpark] = useState(true);
  const [autoMilestones, setAutoMilestones] = useState(true);
  const [autoUseFreePulls, setAutoUseFreePulls] = useState(true);
  const [ranKey, setRanKey] = useState<string | null>(null);
  const [budgetQuery, setBudgetQuery] = useState(180);

  useEffect(() => {
    if (!pool) return;
    setCurveRarity(defaultTier);
    setTargetValue(defaultTarget);
    setCopies(1);
    const isBundle = (pool.itemsPerUnit || 1) > 1;
    const nextCap = isBundle
      ? 40
      : pool.lifecycle?.maxPulls ?? (pool.spark ? Math.max(240, Math.ceil(pool.spark.cost * 1.2)) : 360);
    setMaxPulls(nextCap);
    setBudgetQuery(isBundle ? 8 : Math.min(nextCap, 180));
  }, [pack?.id, pool?.id, defaultTier, defaultTarget, pool?.lifecycle?.maxPulls, pool?.spark, pool?.itemsPerUnit]);

  const curve = useMemo(() => {
    if (!pool || !state) return null;
    return computeTierCurve(pool, state, curveRarity, curveFromCurrent);
  }, [pool, state, curveRarity, curveFromCurrent]);

  const { running, progress, completed, result, error, run, cancel } = useMonteCarlo();
  const currentRunKey = pack && pool ? `${pack.id}::${pool.id}` : '';
  const visibleResult = result && ranKey === currentRunKey ? result : null;

  useEffect(() => {
    if (visibleResult) {
      setBudgetQuery((prev) => Math.min(visibleResult.maxPulls, Math.max(1, prev)));
    }
  }, [visibleResult]);

  const budgetSuccessRate = useMemo(() => {
    if (!visibleResult?.cdf.length) return 0;
    let rate = 0;
    for (const pt of visibleResult.cdf) {
      if (pt.units <= budgetQuery) rate = pt.rate;
      else break;
    }
    return rate;
  }, [visibleResult, budgetQuery]);

  const targetOptions = useMemo(() => {
    if (!pack || !pool) return [];
    const options: Array<{ value: string; label: string }> = [];
    for (const rule of [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)) {
      for (const id of rule.upItemIds) {
        const item = pack.items.find((i) => i.id === id);
        options.push({
          value: `item:${id}`,
          label: `${pool.rarityLabels[String(rule.rarity)] || rule.rarity} UP：${item?.name || id}`,
        });
      }
    }
    for (const rule of pool.featuredRules) {
      options.push({
        value: `up:${rule.rarity}`,
        label: `任一 ${pool.rarityLabels[String(rule.rarity)] || rule.rarity} UP 物品`,
      });
    }
    for (const rarityText of Object.keys(pool.baseRates).sort((a, b) => Number(b) - Number(a))) {
      options.push({
        value: `rarity:${rarityText}`,
        label: `任一 ${pool.rarityLabels[rarityText] || rarityText} 物品`,
      });
    }
    return options;
  }, [pool, pack]);

  if (!pack || !pool || !state || !curve) {
    return (
      <div className="loading-shell">
        <div className="loading-spinner" />
        <span>正在加载卡包概率模型…</span>
      </div>
    );
  }

  const buildTarget = (): MonteCarloTarget => {
    const [kind, value] = targetValue.split(':');
    if (kind === 'item') return { kind: 'item', itemId: value, copies };
    if (kind === 'up') return { kind: 'up', rarity: Number(value) };
    return { kind: 'rarity', rarity: Number(value) };
  };

  const startSimulation = () => {
    setRanKey(currentRunKey);
    run(pack, pool.id, {
      target: buildTarget(),
      trials,
      maxPulls,
      seed: seed || 'default-seed',
      initialState: useCurrentState ? structuredClone(state) : undefined,
      autoSpark,
      autoMilestones,
      autoUseFreePulls,
    });
  };

  const effectivePricingCid =
    visibleResult?.currency.currencyId || pool.pricingEquivalent?.currencyId || pack.pricing.currencyId;
  const pricingCurrency = pack.currencies.find((c) => c.id === effectivePricingCid);
  const perUnitCost = visibleResult?.currency.perPull ?? pool.pricingEquivalent?.perUnit ?? pack.pricing.perPull;
  const unitLabel = pool.unitLabel || '抽';
  const itemsPerUnit = pool.itemsPerUnit || 1;
  const curveUnit = curve.unitLabel || unitLabel;
  const nextRate = curve.points[0]?.targetRate ?? 0;

  return (
    <div className="analytics-view">
      <section className="section-intro">
        <div>
          <span className="eyebrow">概率实验室</span>
          <h1>精确解析曲线 + 蒙特卡洛沙盘</h1>
          <p>
            解析曲线按当前保底（含终末地武库包型保底）直接递推；蒙特卡洛在独立 Web Worker 中逐件执行真实引擎，并提供实时预算达成率反查。
          </p>
        </div>

        <div className="analytics-context-bar" style={{ borderColor: `${pool.accent}66` }}>
          <span className="ctx-dot" style={{ background: pool.accent }} />
          <select
            aria-label="切换游戏或卡包"
            value={pack.id}
            onChange={(e) => switchPack(e.target.value)}
          >
            <optgroup label="六款正式游戏">
              {packManifest
                .filter((p) => p.kind === 'game')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.gameShortName || p.shortTitle}
                  </option>
                ))}
            </optgroup>
            <optgroup label="模板与自定义卡包">
              {packManifest
                .filter((p) => p.kind !== 'game')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.shortTitle}
                  </option>
                ))}
            </optgroup>
          </select>
          <select aria-label="切换当前卡池" value={pool.id} onChange={(e) => selectPool(e.target.value)}>
            {pack.pools.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="panel-card curve-panel">
        <div className="panel-title-row">
          <div>
            <h2>
              <TrendingUp size={18} /> 距离下一次「{curve.label} 或以上」还需几{curveUnit}
            </h2>
            <p>
              精确离散分布（非随机模拟）：包含软硬保底及插件包型保底规则。
            </p>
          </div>
          <div className="inline-controls">
            {pityRarities.length > 1 && (
              <select value={curveRarity} onChange={(e) => setCurveRarity(Number(e.target.value))}>
                {pityRarities.map((r) => (
                  <option key={r} value={r}>
                    {pool.rarityLabels[String(r)] || `${r} 档`} 或以上
                  </option>
                ))}
              </select>
            )}
            <div className="segmented compact">
              <button className={curveFromCurrent ? 'active' : ''} onClick={() => setCurveFromCurrent(true)}>
                从当前进度 ({curveFromCurrent ? curve.startCounter : '实时'})
              </button>
              <button className={!curveFromCurrent ? 'active' : ''} onClick={() => setCurveFromCurrent(false)}>
                从零垫刀
              </button>
            </div>
          </div>
        </div>

        <div className="curve-kpi-grid">
          <div className="kpi-box">
            <span>下一{curveUnit}命中概率</span>
            <strong>{percent(nextRate, 2)}</strong>
            <small>
              起始垫刀 {curve.startCounter} {curveUnit}
            </small>
          </div>
          <div className="kpi-box">
            <span>平均还需{curveUnit}数 E[T]</span>
            <strong>{curve.expectedFuturePulls.toFixed(2)}</strong>
            <small>{curve.guaranteedWithinCap ? '含保底精确收敛' : '无硬保底截尾期望'}</small>
          </div>
          <div className="kpi-box">
            <span>50% 玩家在此之前</span>
            <strong>
              {curve.quantiles.p50 ?? '—'}
              <small> {curveUnit}</small>
            </strong>
            <small>累计概率 ≥ 50%</small>
          </div>
          <div className="kpi-box highlight">
            <span>90% 玩家在此之前</span>
            <strong>
              {curve.quantiles.p90 ?? '—'}
              <small> {curveUnit}</small>
            </strong>
            <small>
              P90 分位 · P99：{curve.quantiles.p99 ?? '—'} {curveUnit}
            </small>
          </div>
        </div>

        <TierCurveChart curve={curve} />
      </section>

      <div className="mc-layout">
        <section className="panel-card mc-config-card">
          <h2>
            <Target size={18} /> 蒙特卡洛目标设置
          </h2>
          <label className="field-block">
            <span>抽取目标</span>
            <select value={targetValue} onChange={(e) => setTargetValue(e.target.value)}>
              {targetOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {targetValue.startsWith('item:') && (
            <label className="field-block">
              <span>需要累计获得数量（含重复与井兑换）</span>
              <input
                type="number"
                min={1}
                max={20}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              />
            </label>
          )}
          <div className="field-grid-2">
            <label className="field-block">
              <span>模拟样本数</span>
              <select value={trials} onChange={(e) => setTrials(Number(e.target.value))}>
                {[1000, 5000, 10000, 50000, 100000].map((n) => (
                  <option key={n} value={n}>
                    {integer(n)} 次
                  </option>
                ))}
              </select>
            </label>
            <label className="field-block">
              <span>单轮最大{unitLabel}数上限</span>
              <input
                type="number"
                min={1}
                max={100000}
                value={maxPulls}
                onChange={(e) => setMaxPulls(Math.max(1, Math.min(100000, Number(e.target.value) || 1)))}
              />
            </label>
          </div>
          <label className="field-block">
            <span>随机种子（同配置与种子结果可复现）</span>
            <input value={seed} onChange={(e) => setSeed(e.target.value)} />
          </label>
          <div className="mc-options-box">
            <label className="switch-row compact-switch">
              <span>继承当前垫刀 / UP 保底 / 插件进度</span>
              <input type="checkbox" checked={useCurrentState} onChange={(e) => setUseCurrentState(e.target.checked)} />
            </label>
            <label className="switch-row compact-switch">
              <span>自动用井兑换目标物品</span>
              <input
                type="checkbox"
                checked={autoSpark}
                onChange={(e) => setAutoSpark(e.target.checked)}
                disabled={!pool.spark}
              />
            </label>
            <label className="switch-row compact-switch">
              <span>里程碑奖励达成即自动领取</span>
              <input
                type="checkbox"
                checked={autoMilestones}
                onChange={(e) => setAutoMilestones(e.target.checked)}
                disabled={!pool.milestones?.length}
              />
            </label>
            {freeBonusCurrencyId(pool) && (
              <label className="switch-row compact-switch">
                <span>自动使用加急招募免费十连（不占保底）</span>
                <input
                  type="checkbox"
                  checked={autoUseFreePulls}
                  onChange={(e) => setAutoUseFreePulls(e.target.checked)}
                />
              </label>
            )}
          </div>
          <p className="field-hint">
            计价折算：每 {unitLabel}（{itemsPerUnit} 件）≈ {integer(perUnitCost)}{' '}
            {pricingCurrency?.name || effectivePricingCid}。有限生命周期池关池样本单独统计。
          </p>
          <div className="mc-run-buttons">
            {!running ? (
              <button className="button primary full-width" onClick={startSimulation}>
                <Play size={15} /> 开始蒙特卡洛模拟
              </button>
            ) : (
              <button className="button danger full-width" onClick={cancel}>
                <Square size={14} /> 取消模拟（{Math.round(progress * 100)}%）
              </button>
            )}
          </div>
          {running && (
            <div className="mc-progress">
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress * 100}%`, background: '#63d8ff' }} />
              </div>
              <small>
                已完成 {integer(completed)} / {integer(trials)} 轮
              </small>
            </div>
          )}
          {error && <div className="error-banner">{error}</div>}
        </section>

        <section className="panel-card mc-result-card">
          <div className="panel-title-row">
            <div>
              <h2>
                <BarChart3 size={18} /> 目标达成结果
              </h2>
              <p>
                {visibleResult
                  ? visibleResult.targetLabel
                  : ranKey && ranKey !== currentRunKey
                    ? '已切换卡池：点击左侧重新运行模拟'
                    : '运行后将展示分位数、路线占比、预算达成率反查与交互式直方图'}
              </p>
            </div>
          </div>

          {visibleResult ? (
            <>
              <div className="mc-kpi-grid">
                <div className="kpi-box highlight">
                  <span>上限内目标达成率</span>
                  <strong>{percent(visibleResult.achievedRate, 2)}</strong>
                  <small>
                    达上限 {percent(visibleResult.capRate, 1)} · 关池 {percent(visibleResult.closedRate, 1)}
                  </small>
                </div>
                <div className="kpi-box">
                  <span>平均完成{visibleResult.unitLabel}数</span>
                  <strong>{visibleResult.meanAchievedPulls.toFixed(1)}</strong>
                  <small>
                    {visibleResult.unitLabel} · 标准差 ±{visibleResult.stdAchievedPulls.toFixed(1)}
                  </small>
                </div>
                <div className="kpi-box">
                  <span>P50 / P90</span>
                  <strong>
                    {visibleResult.quantiles.p50 ?? '—'} / {visibleResult.quantiles.p90 ?? '—'}
                  </strong>
                  <small>
                    P95：{visibleResult.quantiles.p95 ?? '—'} {visibleResult.unitLabel}（成功样本内）
                  </small>
                </div>
                <div className="kpi-box">
                  <span>P90 预算（{pricingCurrency?.name || visibleResult.currency.currencyId}）</span>
                  <strong>{integer(visibleResult.currency.p90)}</strong>
                  <small>均值约 {integer(visibleResult.currency.mean)}</small>
                </div>
              </div>

              <div className="route-breakdown">
                <span>
                  直接抽出 <strong>{percent(visibleResult.directFinishRate, 2)}</strong>
                </span>
                {visibleResult.freeFinishRate > 0 && (
                  <span>
                    靠加急免费十连 <strong>{percent(visibleResult.freeFinishRate, 2)}</strong>
                  </span>
                )}
                {pool.spark && (
                  <span>
                    靠井兑换 <strong>{percent(visibleResult.sparkFinishRate, 2)}</strong>
                  </span>
                )}
                {!!pool.milestones?.length && (
                  <span>
                    靠里程碑赠送 <strong>{percent(visibleResult.milestoneFinishRate, 2)}</strong>
                  </span>
                )}
                <span className="muted">
                  {integer(visibleResult.totalSimulatedPulls)} 件样本 · {visibleResult.durationMs.toFixed(0)} ms · 种子{' '}
                  {visibleResult.seed}
                </span>
              </div>

              <div className="budget-checker">
                <div className="budget-checker-head">
                  <strong>
                    我有 {budgetQuery} {visibleResult.unitLabel}，达成目标的概率：
                  </strong>
                  <span className="budget-checker-prob">{percent(budgetSuccessRate, 2)}</span>
                </div>
                <div className="budget-slider-row">
                  <input
                    type="range"
                    min={1}
                    max={visibleResult.maxPulls}
                    value={budgetQuery}
                    aria-label="预算滑块"
                    onChange={(e) => setBudgetQuery(Number(e.target.value))}
                  />
                  <input
                    type="number"
                    min={1}
                    max={visibleResult.maxPulls}
                    value={budgetQuery}
                    aria-label="预算数值"
                    onChange={(e) =>
                      setBudgetQuery(Math.max(1, Math.min(visibleResult.maxPulls, Number(e.target.value) || 1)))
                    }
                  />
                </div>
                <div className="budget-checker-meta">
                  <span>
                    折合预算约 {integer(budgetQuery * visibleResult.currency.perPull)}{' '}
                    {pricingCurrency?.name || visibleResult.currency.currencyId}
                  </span>
                  <span>
                    未达成风险 {percent(Math.max(0, 1 - budgetSuccessRate), 2)}
                  </span>
                </div>
              </div>

              {visibleResult.longRun && (
                <div className="long-run-strip">
                  <strong>
                    长期稳态（预热 {integer(visibleResult.longRun.burnInPulls)} + 采样{' '}
                    {integer(visibleResult.longRun.samplePulls)} 件普通抽）：
                  </strong>
                  {visibleResult.longRun.targetItemRate !== undefined && (
                    <span>
                      「{visibleResult.longRun.targetItemName}」长期单物品出率约{' '}
                      <b>{percent(visibleResult.longRun.targetItemRate, 3)}</b>
                    </span>
                  )}
                </div>
              )}

              <MonteCarloHistogram result={visibleResult} />
            </>
          ) : (
            <div className="empty-state mc-empty">
              <Activity size={40} />
              <strong>准备一个可复现的模拟实验</strong>
              <p>建议先跑 10,000 次查看轮廓，再用上方预算滑块直接估算你手里抽数的把握；精细对照时可切到 50,000–100,000 次。</p>
            </div>
          )}
        </section>
      </div>

      <section className="panel-card">
        <div className="panel-title-row">
          <div>
            <h2>各稀有档位概率对照</h2>
            <p>
              “长期模拟综合率”来自独立 20 万件连续抽取样本，不含目标模拟提前停止造成的截尾偏差，可直接对照官方综合概率。
            </p>
          </div>
        </div>
        {visibleResult && !visibleResult.longRun && (
          <div className="field-hint" style={{ marginBottom: 10 }}>
            当前卡池为有限生命周期池（配置了总上限或出金关池），不适用无限期稳态综合概率。
          </div>
        )}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>档位</th>
                <th>配置基础概率</th>
                <th>官方公示综合率</th>
                <th>长期模拟综合率（20万件）</th>
                <th>长期模拟 UP 组率</th>
                <th>当前手动会话占比</th>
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
                      {pool.rarityLabels[r] || `${r} 档`}
                    </td>
                    <td>{percent(pool.baseRates[r], 2)}</td>
                    <td>
                      {pool.officialReferenceRates?.[r]?.consolidated !== undefined ? (
                        percent(pool.officialReferenceRates[r].consolidated!, 2)
                      ) : (
                        <span className="muted">未填参考值</span>
                      )}
                    </td>
                    <td>{visibleResult?.longRun ? percent(visibleResult.longRun.rarityRates[r] || 0, 3) : '—'}</td>
                    <td>
                      {visibleResult?.longRun && pool.featuredRules.some((f) => String(f.rarity) === r) ? (
                        percent(visibleResult.longRun.upGroupRates[r] || 0, 3)
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>{percent((state.rarityCounts[r] || 0) / Math.max(1, state.totalPulls), 3)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
