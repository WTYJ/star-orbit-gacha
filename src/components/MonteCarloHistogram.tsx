import { useMemo, useRef, useState } from 'react';
import type { MonteCarloResult } from '../engine/analytics';
import {
  CHART_SPEC,
  computeChartTooltipPos,
  estimateSvgLabelWidth,
  useChartDimensions,
} from '../utils/chart';
import { integer, percent } from '../utils/format';

export function MonteCarloHistogram({
  result,
  budgetUnits,
  currencyName,
  onSelectBudget,
}: {
  result: MonteCarloResult;
  budgetUnits?: number;
  currencyName?: string;
  onSelectBudget?: (units: number) => void;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const { width: W, height: H, isCompact, pad, innerW, innerH } = useChartDimensions(canvasRef);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number } | null>(null);

  const buckets = result.histogram;
  const n = buckets.length;

  const maxRatio = useMemo(() => Math.max(0.01, ...buckets.map((b) => b.ratio)), [buckets]);

  const cumulativeByBucket = useMemo(() => {
    let acc = 0;
    return buckets.map((b) => {
      acc += b.ratio;
      return Math.min(1, acc);
    });
  }, [buckets]);

  const slotW = innerW / Math.max(1, n);
  const barW = Math.min(CHART_SPEC.maxBarWidth, Math.max(4, slotW * 0.68));
  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;
  const maxXTicks = Math.max(4, Math.floor(innerW / (isCompact ? 56 : 76)));
  const xTickStep = Math.max(1, Math.ceil(n / maxXTicks));

  const markerX = (units?: number) => {
    if (!units || !n) return null;
    if (units < buckets[0].start) return pad.left;
    if (units >= buckets[n - 1].end) return pad.left + innerW;
    const idx = buckets.findIndex((b) => units >= b.start && units <= b.end);
    if (idx < 0) return null;
    const b = buckets[idx];
    const span = b.end - b.start + 1;
    const frac = (units - b.start + 1) / span;
    return pad.left + (idx + frac) * slotW;
  };

  // 从精确 CDF 读取任意抽数对应的累计达成概率
  const exactRateAt = (units?: number): number => {
    if (!units || !result.cdf.length) return 0;
    let rate = 0;
    for (const pt of result.cdf) {
      if (pt.units <= units) rate = pt.rate;
      else break;
    }
    return rate;
  };

  const p50X = markerX(result.quantiles.p50);
  const p90X = markerX(result.quantiles.p90);
  const budgetX = budgetUnits !== undefined ? markerX(budgetUnits) : null;
  const budgetRate = budgetUnits !== undefined ? exactRateAt(budgetUnits) : 0;
  const budgetDotY = pad.top + innerH * (1 - budgetRate);

  // 累计达成概率 S 曲线路径（右轴 0% -> 100%）
  const cdfLinePath = useMemo(() => {
    if (!n) return '';
    const pts: string[] = [`M${pad.left.toFixed(1)},${(pad.top + innerH).toFixed(1)}`];
    for (let i = 0; i < n; i += 1) {
      const x = pad.left + (i + 1) * slotW;
      const y = pad.top + innerH * (1 - cumulativeByBucket[i]);
      pts.push(`L${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [n, pad.left, pad.top, innerH, slotW, cumulativeByBucket]);

  // 顶部双层标注槽（y=30 / y=44），严格避让 y=14 的坐标轴标题，1:1 物理像素防重叠
  const markerAnchor = (x: number): { tx: number; anchor: 'start' | 'middle' | 'end'; center: number } => {
    if (x > W - pad.right - 44) {
      const tx = Math.min(W - pad.right, x);
      return { tx, anchor: 'end', center: tx - 32 };
    }
    if (x < pad.left + 44) {
      const tx = Math.max(pad.left, x);
      return { tx, anchor: 'start', center: tx + 32 };
    }
    return { tx: x, anchor: 'middle', center: x };
  };

  const sameP50P90 =
    result.quantiles.p50 !== undefined &&
    result.quantiles.p90 !== undefined &&
    result.quantiles.p50 === result.quantiles.p90;
  const p50Pos = p50X !== null ? markerAnchor(p50X) : null;
  const p90Pos = p90X !== null ? markerAnchor(p90X) : null;
  const p90TooCloseToP50 =
    !sameP50P90 && p50Pos !== null && p90Pos !== null && Math.abs(p90Pos.center - p50Pos.center) < 88;
  const p50LabelY = pad.top - 8;
  const p90LabelY = p90TooCloseToP50 ? pad.top - 22 : pad.top - 8;

  const computeTooltipPos = (idx: number, clientY: number, rect: DOMRect) =>
    computeChartTooltipPos(((pad.left + (idx + 0.5) * slotW) / W) * rect.width, clientY, rect, 194);

  const quantileRibbon = [
    { label: '欧皇 25%', value: result.quantiles.p25, color: '#8ef5c8' },
    { label: '常见 50%', value: result.quantiles.p50, color: '#63d8ff' },
    { label: '平均', value: Math.round(result.meanAchievedPulls) || undefined, color: '#cbd6ec', exactText: result.meanAchievedPulls.toFixed(1) },
    { label: '较稳 75%', value: result.quantiles.p75, color: '#c8b8ff' },
    { label: '稳妥 90%', value: result.quantiles.p90, color: '#f6c453' },
    { label: '非酋 95%', value: result.quantiles.p95, color: '#ff96a5' },
  ].filter((q) => q.value !== undefined);

  return (
    <div className="chart-frame">
      <div className="chart-header-bar">
        <div className="chart-legend">
          <span>
            <i className="legend-bar" style={{ background: '#5ce0a8' }} />
            预算内区间占比
          </span>
          {budgetUnits !== undefined && (
            <span>
              <i className="legend-bar" style={{ background: '#5b6f94' }} />
              超预算区间
            </span>
          )}
          <span>
            <i className="legend-line cyan" />
            累计达成率（右轴）
          </span>
          {budgetX !== null && (
            <span style={{ color: '#63d8ff', fontWeight: 700 }}>
              │ 当前预算 {budgetUnits} {result.unitLabel}（{percent(budgetRate, 1)}）
            </span>
          )}
        </div>
        {onSelectBudget && (
          <span className="chart-interact-hint">悬停查看明细 · 点击柱条直设预算</span>
        )}
      </div>

      <div className="chart-canvas-relative" ref={canvasRef}>
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="hist-svg"
          onMouseLeave={() => {
            setHoverIdx(null);
            setTooltipPos(null);
          }}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            const svgX = relX * W;
            const raw = Math.floor((svgX - pad.left) / slotW);
            if (raw >= 0 && raw < n) {
              setHoverIdx(raw);
              setTooltipPos(computeTooltipPos(raw, e.clientY, rect));
            } else {
              setHoverIdx(null);
              setTooltipPos(null);
            }
          }}
          onClick={() => {
            if (hovered && onSelectBudget) {
              onSelectBudget(hovered.end);
            }
          }}
        >
          <defs>
            <linearGradient id="mcBarInBudget" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#77f0ba" />
              <stop offset="100%" stopColor="#26997e" />
            </linearGradient>
            <linearGradient id="mcBarOverBudget" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7589ad" />
              <stop offset="100%" stopColor="#354563" />
            </linearGradient>
            <linearGradient id="mcBudgetZone" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(103, 227, 173, 0.09)" />
              <stop offset="100%" stopColor="rgba(103, 227, 173, 0.01)" />
            </linearGradient>
          </defs>

          {/* 坐标轴单位标题 */}
          <text x={pad.left} y={14} fill="#8a9bb8" fontSize={CHART_SPEC.fontSizeLabel} fontWeight="600">
            单区间出货占比
          </text>
          <text
            x={W - pad.right}
            y={14}
            textAnchor="end"
            fill="#63d8ff"
            fontSize={CHART_SPEC.fontSizeLabel}
            fontWeight="600"
          >
            累计达成率
          </text>

          {/* 预算覆盖背景区 */}
          {budgetX !== null && budgetX > pad.left && (
            <rect
              x={pad.left}
              y={pad.top}
              width={Math.max(0, budgetX - pad.left)}
              height={innerH}
              fill="url(#mcBudgetZone)"
            />
          )}

          {/* 网格线 + 左右双 Y 轴刻度 */}
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = pad.top + innerH * (1 - t);
            return (
              <g key={t}>
                <line
                  x1={pad.left}
                  x2={W - pad.right}
                  y1={y}
                  y2={y}
                  stroke={t === 0 ? 'rgba(160,180,220,0.28)' : 'rgba(160,180,220,0.1)'}
                  strokeDasharray={t === 0.5 ? '3 5' : undefined}
                />
                {(t === 0 || t === 0.5 || t === 1) && (
                  <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#8a9bb8" fontSize={CHART_SPEC.fontSizeAxis}>
                    {percent(maxRatio * t, maxRatio < 0.08 ? 1 : 0)}
                  </text>
                )}
                <text
                  x={W - pad.right + 8}
                  y={y + 4}
                  textAnchor="start"
                  fill="#63d8ff"
                  fontSize={CHART_SPEC.fontSizeAxis}
                  opacity="0.85"
                >
                  {Math.round(t * 100)}%
                </text>
              </g>
            );
          })}

          {/* 悬停列背景高亮 */}
          {hoverIdx !== null && (
            <rect
              x={pad.left + hoverIdx * slotW}
              y={pad.top}
              width={slotW}
              height={innerH}
              fill="rgba(255, 255, 255, 0.055)"
            />
          )}

          {/* 分布直方柱 */}
          {buckets.map((bucket, i) => {
            const x = pad.left + i * slotW + (slotW - barW) / 2;
            const h = Math.max(bucket.count > 0 ? 2 : 0, (bucket.ratio / maxRatio) * innerH);
            const isActive = hoverIdx === i;
            const withinBudget =
              budgetUnits === undefined ||
              bucket.end <= budgetUnits ||
              (bucket.start <= budgetUnits && (bucket.start + bucket.end) / 2 <= budgetUnits);
            return (
              <g key={i}>
                <rect
                  x={x}
                  y={pad.top + innerH - h}
                  width={barW}
                  height={h}
                  rx={CHART_SPEC.barRadius}
                  fill={withinBudget ? 'url(#mcBarInBudget)' : 'url(#mcBarOverBudget)'}
                  stroke={isActive ? '#ffffff' : 'none'}
                  strokeWidth={isActive ? 1.25 : 0}
                  opacity={isActive ? 1 : withinBudget ? 0.85 : 0.58}
                />
                {(i === 0 || i === n - 1 || i % xTickStep === 0) && (
                  <text
                    x={pad.left + (i + 0.5) * slotW}
                    y={H - 20}
                    textAnchor="middle"
                    fill={isActive ? '#ffffff' : '#8a9bb8'}
                    fontSize={CHART_SPEC.fontSizeAxis}
                    fontWeight={isActive ? '700' : '400'}
                  >
                    {bucket.end}
                  </text>
                )}
              </g>
            );
          })}

          {/* X 轴单位说明 */}
          <text
            x={pad.left + innerW / 2}
            y={H - 4}
            textAnchor="middle"
            fill="#6f809f"
            fontSize={CHART_SPEC.fontSizeAxis}
          >
            消耗{result.unitLabel}数（{result.unitLabel}）
          </text>

          {/* 累计达成率 S 曲线 */}
          {cdfLinePath && (
            <path
              d={cdfLinePath}
              fill="none"
              stroke="#63d8ff"
              strokeWidth={CHART_SPEC.strokeWidthMain}
              strokeLinejoin="round"
              style={{ filter: 'drop-shadow(0 0 6px rgba(99, 216, 255, 0.35))' }}
            />
          )}

          {/* P50 / P90 参考虚线 */}
          {p50X !== null && p50Pos && !sameP50P90 && (
            <g>
              <line
                x1={p50X}
                x2={p50X}
                y1={pad.top}
                y2={pad.top + innerH}
                stroke="#a8f5cf"
                strokeDasharray="4 4"
                strokeWidth={CHART_SPEC.strokeWidthRef}
                opacity="0.72"
              />
              <text
                x={p50Pos.tx}
                y={p50LabelY}
                textAnchor={p50Pos.anchor}
                fill="#a8f5cf"
                fontSize={CHART_SPEC.fontSizeAxis}
                fontWeight="700"
              >
                50%: {result.quantiles.p50}
              </text>
            </g>
          )}

          {p90X !== null && p90Pos && (
            <g>
              <line
                x1={p90X}
                x2={p90X}
                y1={pad.top}
                y2={pad.top + innerH}
                stroke="#f6c453"
                strokeDasharray="4 4"
                strokeWidth={CHART_SPEC.strokeWidthRef}
              />
              <text
                x={p90Pos.tx}
                y={p90LabelY}
                textAnchor={p90Pos.anchor}
                fill="#f6c453"
                fontSize={CHART_SPEC.fontSizeAxis}
                fontWeight="700"
              >
                {sameP50P90 ? `50%/90%: ${result.quantiles.p90}` : `90%: ${result.quantiles.p90}`}
              </text>
            </g>
          )}

          {/* 预算竖线 + 与累计曲线交点醒目标注 */}
          {budgetX !== null && (
            <g>
              <line
                x1={budgetX}
                x2={budgetX}
                y1={pad.top - 4}
                y2={pad.top + innerH}
                stroke="#63d8ff"
                strokeWidth="2"
                opacity="0.92"
              />
              <circle
                cx={budgetX}
                cy={budgetDotY}
                r={CHART_SPEC.dotRadiusActive}
                fill="#63d8ff"
                stroke="#07101f"
                strokeWidth="2"
              />
              {(() => {
                const labelText = `${budgetUnits}${result.unitLabel} · ${percent(budgetRate, 1)}`;
                const pillW = Math.max(88, estimateSvgLabelWidth(labelText) + 18);
                const placeLeft = budgetX + pillW + 10 > W - pad.right;
                const rx = Math.max(
                  pad.left + 4,
                  Math.min(W - pad.right - pillW - 4, placeLeft ? budgetX - pillW - 10 : budgetX + 10),
                );
                const ry = Math.min(pad.top + innerH - 26, Math.max(pad.top + 4, budgetDotY - 12));
                return (
                  <g>
                    <rect
                      x={rx}
                      y={ry}
                      width={pillW}
                      height={22}
                      rx={6}
                      fill="rgba(7, 15, 29, 0.94)"
                      stroke="#63d8ff"
                      strokeWidth="1"
                    />
                    <text
                      x={rx + pillW / 2}
                      y={ry + 15}
                      textAnchor="middle"
                      fill="#e8fbff"
                      fontSize={CHART_SPEC.fontSizeAxis}
                      fontWeight="700"
                    >
                      {labelText}
                    </text>
                  </g>
                );
              })()}
            </g>
          )}

          {/* 悬停在累计曲线上的高亮圆点 */}
          {hoverIdx !== null && (
            <circle
              cx={pad.left + (hoverIdx + 1) * slotW}
              cy={pad.top + innerH * (1 - cumulativeByBucket[hoverIdx])}
              r={CHART_SPEC.dotRadiusActive}
              fill="#ffffff"
              stroke="#63d8ff"
              strokeWidth="2"
            />
          )}
        </svg>

        {/* 随鼠标/柱条精准定位且边界严格夹紧的富信息浮窗 */}
        {hovered && hoverIdx !== null && tooltipPos && (
          <div
            className="chart-floating-tooltip"
            style={{
              left: `${tooltipPos.left}px`,
              top: `${tooltipPos.top}px`,
            }}
          >
            <div className="tooltip-head">
              <strong>
                {hovered.start === hovered.end
                  ? `第 ${hovered.start} ${result.unitLabel}`
                  : `${hovered.start}–${hovered.end} ${result.unitLabel}`}
              </strong>
              {budgetUnits !== undefined && (
                <span className={`tooltip-badge ${hovered.end <= budgetUnits ? 'ok' : 'over'}`}>
                  {hovered.end <= budgetUnits ? '预算内' : `超预算 +${hovered.end - budgetUnits}`}
                </span>
              )}
            </div>

            <div className="tooltip-primary-stat">
              <span>累计至 {hovered.end} {result.unitLabel} 达成</span>
              <strong>{percent(cumulativeByBucket[hoverIdx], 1)}</strong>
            </div>
            <div className="tooltip-mini-bar">
              <div style={{ width: `${Math.min(100, cumulativeByBucket[hoverIdx] * 100)}%` }} />
            </div>

            <div className="tooltip-rows">
              <div>
                <span>本区间恰好毕业</span>
                <b>{percent(hovered.ratio, 2)}</b>
              </div>
              <div>
                <span>仍未出货风险</span>
                <b>{percent(Math.max(0, 1 - cumulativeByBucket[hoverIdx]), 1)}</b>
              </div>
              <div>
                <span>折合最高花费</span>
                <b>
                  {integer(hovered.end * result.currency.perPull)} {currencyName || ''}
                </b>
              </div>
              <div className="muted-row">
                <span>模拟命中人数</span>
                <span>
                  {integer(hovered.count)} / {integer(result.trials)}
                </span>
              </div>
            </div>

            {onSelectBudget && (
              <div className="tooltip-foot-hint">点击柱条可将预算设为 {hovered.end} {result.unitLabel}</div>
            )}
          </div>
        )}
      </div>

      {/* 图表底部：全分位速览条（点击可一键对齐预算） */}
      {quantileRibbon.length > 0 && (
        <div className="chart-quantile-ribbon" aria-label="关键分位速览">
          {quantileRibbon.map((item) => (
            <button
              type="button"
              key={item.label}
              className={`ribbon-stat ${budgetUnits === item.value ? 'active' : ''}`}
              disabled={!onSelectBudget || !item.value}
              onClick={() => item.value && onSelectBudget?.(item.value)}
              title={onSelectBudget ? `点击将预算设为 ${item.value} ${result.unitLabel}` : undefined}
            >
              <span>{item.label}</span>
              <strong style={{ color: item.color }}>
                {item.exactText ?? item.value} {result.unitLabel}
              </strong>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
