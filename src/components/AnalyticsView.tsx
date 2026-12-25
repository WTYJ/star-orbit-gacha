import { useEffect, useMemo, useState } from 'react';
import { Activity, BarChart3, Play, Square, Target, TrendingUp } from 'lucide-react';
import { computeTierCurve, type MonteCarloTarget } from '../engine/analytics';
import { freeBonusCurrencyId, pityKey, resolveTierDetails } from '../engine/engine';
import type { BannerConfig, BannerPack, EngineState } from '../engine/types';
import { useMonteCarlo } from '../hooks/useMonteCarlo';
import { integer, percent, rarityColor } from '../utils/format';
import { TierCurveChart } from './TierCurveChart';

export function AnalyticsView({
  pack,
  pool,
  state,
  packs = [],
  onChangePack,
}: {
  pack: BannerPack;
  pool: BannerConfig;
  state: EngineState;
  packs?: BannerPack[];
  onChangePack?: (packId: string) => void;
}) {
  const pityRarities = useMemo(() => pool.pityRules.map((r) => r.rarity).sort((a, b) => b - a), [pool]);
  const defaultTier = pityRarities[0] ?? Math.max(...Object.keys(pool.baseRates).map(Number));
  const [curveRarity, setCurveRarity] = useState(defaultTier);
  const [curveFromCurrent, setCurveFromCurrent] = useState(true);

  const defaultTarget = useMemo(() => {
    const featured = [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)[0];
    if (featured?.upItemIds[0]) return `item:${featured.upItemIds[0]}`;
    const highestItem = pool.itemIds
      .map((id) => pack.items.find((i) => i.id === id))
      .filter((i): i is NonNullable<typeof i> => Boolean(i))
      .sort((a, b) => b.rarity - a.rarity)[0];
    return `item:${highestItem?.id || pack.items[0]?.id}`;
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
  const [ranPoolId, setRanPoolId] = useState<string | null>(null);

  useEffect(() => {
    setCurveRarity(defaultTier);
    setTargetValue(defaultTarget);
    setCopies(1);
    setMaxPulls(
      pool.lifecycle?.maxPulls
        ?? (pool.spark ? Math.max(240, Math.ceil(pool.spark.cost * 1.2)) : 360),
    );
  }, [pool.id, defaultTier, defaultTarget, pool.lifecycle?.maxPulls, pool.spark]);

  const curve = useMemo(() => {
    const nextPity = { ...state.pity };
    if (!curveFromCurrent) {
      const rule = pool.pityRules.find((r) => r.rarity === curveRarity);
      if (rule) nextPity[pityKey(pool, rule)] = 0;
    }
    return computeTierCurve(pool, { ...state, pity: nextPity }, curveRarity);
  }, [pool, state, curveRarity, curveFromCurrent]);

  const { running, progress, completed, result, error, run, cancel } = useMonteCarlo();
  const visibleResult = result && ranPoolId === pool.id ? result : null;

  const targetOptions = useMemo(() => {
    const options: Array<{ value: string; label: string }> = [];
    for (const rule of [...pool.featuredRules].sort((a, b) => b.rarity - a.rarity)) {
      for (const id of rule.upItemIds) {
        const item = pack.items.find((i) => i.id === id);
        options.push({ value: `item:${id}`, label: `${pool.rarityLabels[String(rule.rarity)] || rule.rarity} UP：${item?.name || id}` });
      }
    }
    for (const rule of pool.featuredRules) {
      options.push({ value: `up:${rule.rarity}`, label: `任一 ${pool.rarityLabels[String(rule.rarity)] || rule.rarity} UP 物品` });
    }
    for (const rarityText of Object.keys(pool.baseRates).sort((a, b) => Number(b) - Number(a))) {
      options.push({ value: `rarity:${rarityText}`, label: `任一 ${pool.rarityLabels[rarityText] || rarityText} 物品` });
    }
    return options;
  }, [pool, pack]);

  const buildTarget = (): MonteCarloTarget => {
    const [kind, value] = targetValue.split(':');
    if (kind === 'item') return { kind: 'item', itemId: value, copies };
    if (kind === 'up') return { kind: 'up', rarity: Number(value) };
    return { kind: 'rarity', rarity: Number(value) };
  };

  const startSimulation = () => {
    setRanPoolId(pool.id);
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

  const effectivePricingCid = result?.currency.currencyId || pool.pricingEquivalent?.currencyId || pack.pricing.currencyId;
  const pricingCurrency = pack.currencies.find((c) => c.id === effectivePricingCid);
  const nextDetail = resolveTierDetails(pool, state).find((d) => d.rarity === curve.rarity);
  const unitLabel = pool.unitLabel || '抽';
  const itemsPerUnit = pool.itemsPerUnit || 1;

  return (
    <div className="analytics-view">
      <section className="section-intro">
        <div>
          <span className="eyebrow">概率实验室</span>
          <h1>精确解析曲线 + 蒙特卡洛沙盘</h1>
          <p>解析部分直接按当前保底计数递推；蒙特卡洛在独立 Web Worker 中逐抽执行真实引擎逻辑，包含定轨、大小保底、井与额外赠送。</p>
        </div>
        <div className="pool-context-pill" style={{ borderColor: `${pool.accent}66` }}>
          <span style={{ background: pool.accent }} />{pack.gameShortName || pack.shortTitle} · {pool.name}
          {packs.length > 0 && onChangePack && (
            <select value={pack.id} onChange={(e) => onChangePack(e.target.value)} style={{ marginLeft: 10, padding: '5px 8px', fontSize: 12 }} aria-label="切换游戏或卡包">
              <optgroup label="六款正式游戏">
                {packs.filter((p) => p.kind === 'game').map((p) => <option key={p.id} value={p.id}>{p.gameShortName || p.shortTitle}</option>)}
              </optgroup>
              <optgroup label="自定义与其他模板">
                {packs.filter((p) => p.kind !== 'game').map((p) => <option key={p.id} value={p.id}>{p.shortTitle}</option>)}
              </optgroup>
            </select>
          )}
        </div>
      </section>

      <section className="panel-card curve-panel">
        <div className="panel-title-row">
          <div>
            <h2><TrendingUp size={19} /> 距离下一次「{curve.label} 或以上」还有几抽</h2>
            <p>这是精确概率分布（不含未出该档之外的其他稀有度干扰）：出更高档也会重置该档抽数计数。</p>
          </div>
          <div className="inline-controls">
            {pityRarities.length > 1 && (
              <select value={curveRarity} onChange={(e) => setCurveRarity(Number(e.target.value))}>
                {pityRarities.map((r) => <option key={r} value={r}>{pool.rarityLabels[String(r)] || `${r} 档`} 或以上</option>)}
              </select>
            )}
            <div className="segmented compact">
              <button className={curveFromCurrent ? 'active' : ''} onClick={() => setCurveFromCurrent(true)}>从当前垫刀 {nextDetail?.pityCounter ?? 0}</button>
              <button className={!curveFromCurrent ? 'active' : ''} onClick={() => setCurveFromCurrent(false)}>从零垫刀</button>
            </div>
          </div>
        </div>

        <div className="curve-kpi-grid">
          <div className="kpi-box"><span>当前下一抽概率</span><strong>{percent(nextDetail?.marginalProbability ?? curve.points[0]?.targetRate ?? 0, 2)}</strong><small>当前已垫 {curve.startCounter} 抽</small></div>
          <div className="kpi-box"><span>平均还需抽数 E[T]</span><strong>{curve.expectedFuturePulls.toFixed(2)}</strong><small>{curve.guaranteedWithinCap ? '含硬保底精确收敛' : '截尾期望估计'}</small></div>
          <div className="kpi-box"><span>50% 玩家在此之前</span><strong>{curve.quantiles.p50 ?? '—'}<small> 抽</small></strong><small>累计概率达到 50%</small></div>
          <div className="kpi-box highlight"><span>90% 玩家在此之前</span><strong>{curve.quantiles.p90 ?? '—'}<small> 抽</small></strong><small>P90 分位 · P99：{curve.quantiles.p99 ?? '—'} 抽</small></div>
        </div>
        <TierCurveChart curve={curve} />
      </section>

      <div className="mc-layout">
        <section className="panel-card mc-config-card">
          <h2><Target size={19} /> 蒙特卡洛目标设置</h2>
          <label className="field-block">
            <span>抽取目标</span>
            <select value={targetValue} onChange={(e) => setTargetValue(e.target.value)}>
              {targetOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
          {targetValue.startsWith('item:') && (
            <label className="field-block">
              <span>需要累计获得数量（含重复与井兑换）</span>
              <input type="number" min={1} max={20} value={copies} onChange={(e) => setCopies(Math.max(1, Math.min(20, Number(e.target.value) || 1)))} />
            </label>
          )}
          <div className="field-grid-2">
            <label className="field-block">
              <span>模拟样本数</span>
              <select value={trials} onChange={(e) => setTrials(Number(e.target.value))}>
                {[1000, 5000, 10000, 50000, 100000].map((n) => <option key={n} value={n}>{integer(n)} 次</option>)}
              </select>
            </label>
            <label className="field-block">
              <span>单轮最大{unitLabel}数上限</span>
              <input type="number" min={1} max={100000} value={maxPulls} onChange={(e) => setMaxPulls(Math.max(1, Math.min(100000, Number(e.target.value) || 1)))} />
            </label>
          </div>
          <label className="field-block">
            <span>随机种子（同配置与种子结果可复现）</span>
            <input value={seed} onChange={(e) => setSeed(e.target.value)} />
          </label>
          <div className="mc-options-box">
            <label className="switch-row compact-switch">
              <span>继承当前垫刀 / UP 保底 / 井票（图鉴按增量计）</span>
              <input type="checkbox" checked={useCurrentState} onChange={(e) => setUseCurrentState(e.target.checked)} />
            </label>
            <label className="switch-row compact-switch">
              <span>自动用井兑换目标物品（仅指定物品目标）</span>
              <input type="checkbox" checked={autoSpark} onChange={(e) => setAutoSpark(e.target.checked)} disabled={!pool.spark} />
            </label>
            <label className="switch-row compact-switch">
              <span>里程碑奖励达成即自动领取</span>
              <input type="checkbox" checked={autoMilestones} onChange={(e) => setAutoMilestones(e.target.checked)} disabled={!pool.milestones?.length} />
            </label>
            {freeBonusCurrencyId(pool) && (
              <label className="switch-row compact-switch">
                <span>自动使用加急招募免费十连（不占保底）</span>
                <input type="checkbox" checked={autoUseFreePulls} onChange={(e) => setAutoUseFreePulls(e.target.checked)} />
              </label>
            )}
          </div>
          <p className="field-hint">
            资源折算按池计价货币：每 {unitLabel}（{itemsPerUnit} 件）约折合 {pool.pricingEquivalent?.perUnit ?? pack.pricing.perPull} {pricingCurrency?.name || (pool.pricingEquivalent?.currencyId || pack.pricing.currencyId)}。不按十连折扣批次重排边界；卡池自身关闭（如新手池出金关池）会作为提前终止样本单独列出。
          </p>
          <div className="mc-run-buttons">
            {!running ? (
              <button className="button primary full-width" onClick={startSimulation}><Play size={16} /> 开始蒙特卡洛模拟</button>
            ) : (
              <button className="button danger full-width" onClick={cancel}><Square size={15} /> 取消模拟（{Math.round(progress * 100)}%）</button>
            )}
          </div>
          {running && (
            <div className="mc-progress">
              <div className="progress-track"><div className="progress-fill" style={{ width: `${progress * 100}%`, background: '#63d8ff' }} /></div>
              <small>已完成 {integer(completed)} / {integer(trials)} 轮</small>
            </div>
          )}
          {error && <div className="error-banner">{error}</div>}
        </section>

        <section className="panel-card mc-result-card">
          <div className="panel-title-row">
            <div>
              <h2><BarChart3 size={19} /> 目标达成结果</h2>
              <p>{visibleResult ? visibleResult.targetLabel : ranPoolId && ranPoolId !== pool.id ? '已切换卡池：请为新卡池重新运行模拟' : '运行后将在这里展示分位数、路线占比与分布直方图'}</p>
            </div>
          </div>

          {visibleResult ? (
            <>
              <div className="mc-kpi-grid">
                <div className="kpi-box highlight"><span>目标达成率</span><strong>{percent(visibleResult.achievedRate, 2)}</strong><small>其余：达上限 {percent(visibleResult.capRate, 1)} · 关池 {percent(visibleResult.closedRate, 1)}</small></div>
                <div className="kpi-box"><span>平均完成{visibleResult.unitLabel}数（已达成）</span><strong>{visibleResult.meanAchievedPulls.toFixed(1)}</strong><small>{visibleResult.unitLabel} · 标准差 ±{visibleResult.stdAchievedPulls.toFixed(1)}</small></div>
                <div className="kpi-box"><span>P50 / P90</span><strong>{visibleResult.quantiles.p50 ?? '—'} / {visibleResult.quantiles.p90 ?? '—'}</strong><small>P95：{visibleResult.quantiles.p95 ?? '—'} {visibleResult.unitLabel}（成功样本内）</small></div>
                <div className="kpi-box"><span>预算参考（{pack.currencies.find((c) => c.id === visibleResult.currency.currencyId)?.name || visibleResult.currency.currencyId}）</span><strong>{integer(visibleResult.currency.p90)}</strong><small>P90 预算 · 均值 {integer(visibleResult.currency.mean)}</small></div>
              </div>

              <div className="route-breakdown">
                <span>直接抽出 <strong>{percent(visibleResult.directFinishRate, 2)}</strong></span>
                {visibleResult.freeFinishRate > 0 && <span>靠加急招募免费十连完成 <strong>{percent(visibleResult.freeFinishRate, 2)}</strong></span>}
                {pool.spark && <span>靠井兑换完成 <strong>{percent(visibleResult.sparkFinishRate, 2)}</strong></span>}
                {!!pool.milestones?.length && <span>靠里程碑赠送完成 <strong>{percent(visibleResult.milestoneFinishRate, 2)}</strong></span>}
                {pool.spark && autoSpark && <span>至少用过一次井的样本 <strong>{percent(visibleResult.sparkUsageRate, 1)}</strong></span>}
                <span className="muted">{integer(visibleResult.totalSimulatedPulls)} 抽样本 · 耗时 {visibleResult.durationMs.toFixed(0)} ms · 种子 {visibleResult.seed}</span>
              </div>
              {visibleResult.longRun && (
                <div className="long-run-strip">
                  <strong>直接抽卡长期稳态（预热 {integer(visibleResult.longRun.burnInPulls)} + 采样 {integer(visibleResult.longRun.samplePulls)} 次普通抽，不含加急免费十连/里程碑赠礼）：</strong>
                  {visibleResult.longRun.targetItemRate !== undefined && (
                    <span>「{visibleResult.longRun.targetItemName}」长期单物品出率约 <b>{percent(visibleResult.longRun.targetItemRate, 3)}</b></span>
                  )}
                  <span className="muted">上方分位数回答“多久首次拿到”，长期出率回答“一直抽平均占比多少”，两者口径不同。</span>
                </div>
              )}

              <div className="histogram-box">
                <div className="histogram-bars">
                  {(() => {
                    const maxRatio = Math.max(0.001, ...visibleResult.histogram.map((h) => h.ratio));
                    return visibleResult.histogram.map((bucket, i) => (
                      <div
                        key={i}
                        className="histogram-col"
                        title={`${bucket.start}–${bucket.end} ${visibleResult.unitLabel}完成：${integer(bucket.count)} 轮（${percent(bucket.ratio, 2)}）`}
                      >
                        <div className="histogram-bar-fill" style={{ height: `${(bucket.ratio / maxRatio) * 100}%` }} />
                        {i % Math.max(1, Math.ceil(visibleResult.histogram.length / 8)) === 0 && <small>{bucket.end}</small>}
                      </div>
                    ));
                  })()}
                </div>
              </div>
            </>
          ) : (
            <div className="empty-state mc-empty">
              <Activity size={42} />
              <strong>准备一个可复现的模拟实验</strong>
              <p>建议先用 10,000 次查看轮廓；需要比较两个精细参数时，保持同一种子并开启 50,000–100,000 次。</p>
            </div>
          )}
        </section>
      </div>

      <section className="panel-card">
        <div className="panel-title-row">
          <div>
            <h2>各稀有档位概率对照</h2>
            <p>“长期模拟综合率”来自独立的 20 万抽连续抽取样本，不含目标模拟提前停止造成的截尾偏差，可直接对照官方综合概率。有限生命周期（会关池/有总抽数上限）的卡池不计算无限稳态率。</p>
          </div>
        </div>
        {visibleResult && !visibleResult.longRun && (
          <div className="field-hint" style={{ marginBottom: 10 }}>当前卡池配置了关池或总抽数上限，属于有限生命周期池，不适用无限期长期综合概率；只展示其目标达成统计。</div>
        )}
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr><th>档位</th><th>配置基础概率</th><th>官方公示综合率</th><th>长期模拟综合率（20万抽）</th><th>长期模拟 UP 组率</th><th>当前手动会话占比（噪声较大）</th></tr>
            </thead>
            <tbody>
              {Object.keys(pool.baseRates).sort((a, b) => Number(b) - Number(a)).map((r) => (
                <tr key={r}>
                  <td><span className="rarity-dot-label" style={{ color: rarityColor(Number(r)) }}>●</span>{pool.rarityLabels[r] || `${r} 档`}</td>
                  <td>{percent(pool.baseRates[r], 2)}</td>
                  <td>{pool.officialReferenceRates?.[r]?.consolidated !== undefined ? percent(pool.officialReferenceRates[r].consolidated!, 2) : <span className="muted">未填参考值</span>}</td>
                  <td>{visibleResult?.longRun ? percent(visibleResult.longRun.rarityRates[r] || 0, 3) : '—'}</td>
                  <td>{visibleResult?.longRun && pool.featuredRules.some((f) => String(f.rarity) === r) ? percent(visibleResult.longRun.upGroupRates[r] || 0, 3) : <span className="muted">—</span>}</td>
                  <td>{percent((state.rarityCounts[r] || 0) / Math.max(1, state.totalPulls), 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="field-hint">“长期模拟 UP 组率”是该档 UP 候选组整体每次抽取的无条件出率（不是组内某一个角色的单独出率）；具体某一个物品的长期出率见上方结果卡中的单物品数值。</p>
      </section>
    </div>
  );
}
