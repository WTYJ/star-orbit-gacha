import { useMemo, useRef, useState } from 'react';
import type { TierCurveResult } from '../engine/analytics';
import { CHART_SPEC, computeChartTooltipPos, useChartDimensions } from '../utils/chart';
import { percent } from '../utils/format';

export function TierCurveChart({
  curve,
  softStartAt,
}: {
  curve: TierCurveResult;
  softStartAt?: number;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const { width: W, height: H, isCompact, pad, innerW, innerH } = useChartDimensions(canvasRef);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ left: number; top: number } | null>(null);

  const points = curve.points;
  const n = points.length;
  const unit = curve.unitLabel || '抽';

  const sampled = useMemo(() => {
    if (n <= 260) return points.map((p, index) => ({ p, index }));
    const out: Array<{ p: TierCurveResult['points'][number]; index: number }> = [];
    for (let i = 0; i < 260; i += 1) {
      const index = Math.round((i / 259) * (n - 1));
      out.push({ p: points[index], index });
    }
    return out;
  }, [n, points]);

  const xAt = (index: number) =>
    n <= 1 ? pad.left + innerW / 2 : pad.left + (index / (n - 1)) * innerW;

  const maxMarginal = useMemo(
    () => Math.max(0.01, ...points.map((p) => p.marginalProbability)),
    [points],
  );

  const cumPath = useMemo(
    () =>
      sampled
        .map(
          ({ p, index }, i) =>
            `${i === 0 ? 'M' : 'L'}${xAt(index).toFixed(1)},${(pad.top + innerH * (1 - p.cumulativeProbability)).toFixed(1)}`,
        )
        .join(' '),
    [sampled, n, pad.left, innerW, pad.top, innerH],
  );

  const cumAreaPath = useMemo(() => {
    if (sampled.length < 2) return '';
    const lastIdx = sampled[sampled.length - 1].index;
    const firstIdx = sampled[0].index;
    return `${cumPath} L${xAt(lastIdx).toFixed(1)},${(pad.top + innerH).toFixed(1)} L${xAt(firstIdx).toFixed(1)},${(pad.top + innerH).toFixed(1)} Z`;
  }, [cumPath, sampled, n, pad.left, innerW, pad.top, innerH]);

  const barWidth = Math.min(CHART_SPEC.maxBarWidth, Math.max(2, (innerW / Math.max(1, sampled.length)) * 0.62));
  const hovered = hoverIndex !== null ? points[Math.min(n - 1, Math.max(0, hoverIndex))] : null;
  const tickCount = Math.min(n, Math.max(4, Math.floor(innerW / (isCompact ? 68 : 96))));

  // 软保底起点在未来第几抽
  const softStartIndex = useMemo(() => {
    if (!softStartAt) return null;
    const idx = points.findIndex((p) => p.totalPityCount >= softStartAt);
    return idx >= 0 && idx < n - 1 ? idx : null;
  }, [softStartAt, points, n]);

  const p50Index = curve.quantiles.p50 ? Math.min(n - 1, curve.quantiles.p50 - 1) : null;
  const p90Index = curve.quantiles.p90 ? Math.min(n - 1, curve.quantiles.p90 - 1) : null;

  const computeTooltipPos = (idx: number, clientY: number, rect: DOMRect) =>
    computeChartTooltipPos((xAt(idx) / W) * rect.width, clientY, rect, 184);

  const hoveredStageLabel = hovered
    ? hovered.targetRate >= 0.9999
      ? '硬保底必出'
      : softStartAt && hovered.totalPityCount >= softStartAt
        ? '软保底递增期'
        : '基础概率期'
    : '';

  return (
    <div className="chart-frame">
      {curve.note && <p className="field-hint" style={{ marginTop: 0, marginBottom: 8 }}>{curve.note}</p>}
      <div className="chart-header-bar">
        <div className="chart-legend">
          <span>
            <i className="legend-line cyan" />
            累计已出金概率（左轴）
          </span>
          <span>
            <i className="legend-bar gold" />
            恰在该{unit}首金占比（右轴）
          </span>
          {softStartIndex !== null && (
            <span style={{ color: '#c4b5fd' }}>
              ┆ 软保底起点（+{points[softStartIndex].futurePull}）
            </span>
          )}
        </div>
        <span className="chart-interact-hint">
          起点已垫 {curve.startCounter} {unit} · 悬停查看逐{unit}概率
        </span>
      </div>

      <div className="chart-canvas-relative" ref={canvasRef}>
        <svg
          width={W}
          height={H}
          viewBox={`0 0 ${W} ${H}`}
          className="curve-svg"
          onMouseLeave={() => {
            setHoverIndex(null);
            setTooltipPos(null);
          }}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            const svgX = relX * W;
            const ratio = Math.min(1, Math.max(0, (svgX - pad.left) / innerW));
            const nextIdx = n <= 1 ? 0 : Math.round(ratio * (n - 1));
            setHoverIndex(nextIdx);
            setTooltipPos(computeTooltipPos(nextIdx, e.clientY, rect));
          }}
        >
          <defs>
            <linearGradient id="tierCumArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(99, 216, 255, 0.2)" />
              <stop offset="100%" stopColor="rgba(99, 216, 255, 0.01)" />
            </linearGradient>
          </defs>

          <text x={pad.left} y={14} fill="#63d8ff" fontSize={CHART_SPEC.fontSizeLabel} fontWeight="600">
            累计出金概率
          </text>
          <text
            x={W - pad.right}
            y={14}
            textAnchor="end"
            fill="#f6c453"
            fontSize={CHART_SPEC.fontSizeLabel}
            fontWeight="600"
          >
            单{unit}首金占比
          </text>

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
                <text
                  x={pad.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  fill="#63d8ff"
                  fontSize={CHART_SPEC.fontSizeAxis}
                  opacity="0.88"
                >
                  {Math.round(t * 100)}%
                </text>
                {(t === 0 || t === 0.5 || t === 1) && (
                  <text
                    x={W - pad.right + 8}
                    y={y + 4}
                    textAnchor="start"
                    fill="#f6c453"
                    fontSize={CHART_SPEC.fontSizeAxis}
                    opacity="0.85"
                  >
                    {percent(maxMarginal * t, maxMarginal < 0.08 ? 1 : 0)}
                  </text>
                )}
              </g>
            );
          })}

          {/* 累计面积填充 */}
          {cumAreaPath && <path d={cumAreaPath} fill="url(#tierCumArea)" />}

          {/* 单抽首金占比金柱（按真实右轴比例绘制） */}
          {sampled.map(({ p, index }) => {
            const x = xAt(index);
            const barH = Math.max(1.5, (p.marginalProbability / maxMarginal) * innerH * 0.92);
            return (
              <rect
                key={`${index}-${p.futurePull}`}
                x={x - barWidth / 2}
                y={pad.top + innerH - barH}
                width={barWidth}
                height={barH}
                rx={Math.min(CHART_SPEC.barRadius, barWidth / 2)}
                fill="#f6c453"
                opacity={hoverIndex === index ? 0.95 : 0.48}
              />
            );
          })}

          {/* 软保底起点标记 */}
          {softStartIndex !== null && (() => {
            const sx = xAt(softStartIndex);
            const anchor = sx > W - pad.right - 48 ? 'end' : sx < pad.left + 48 ? 'start' : 'middle';
            const tx = anchor === 'end' ? Math.min(W - pad.right, sx) : anchor === 'start' ? Math.max(pad.left, sx) : sx;
            return (
              <g>
                <line
                  x1={sx}
                  x2={sx}
                  y1={pad.top}
                  y2={pad.top + innerH}
                  stroke="#c4b5fd"
                  strokeDasharray="4 4"
                  strokeWidth={CHART_SPEC.strokeWidthRef}
                />
                <text
                  x={tx}
                  y={pad.top - 8}
                  textAnchor={anchor}
                  fill="#c4b5fd"
                  fontSize={CHART_SPEC.fontSizeAxis}
                  fontWeight="600"
                >
                  软保底 +{points[softStartIndex].futurePull}
                </text>
              </g>
            );
          })()}

          {/* 累计出金曲线 */}
          {n > 1 && <path d={cumPath} fill="none" stroke="#63d8ff" strokeWidth={CHART_SPEC.strokeWidthMain} />}

          {/* 50% / 90% 曲线关键点标注 */}
          {p50Index !== null && (
            <circle
              cx={xAt(p50Index)}
              cy={pad.top + innerH * (1 - points[p50Index].cumulativeProbability)}
              r={CHART_SPEC.dotRadiusKey}
              fill="#67e3ad"
              stroke="#070c15"
              strokeWidth="1.5"
            />
          )}
          {p90Index !== null && (
            <circle
              cx={xAt(p90Index)}
              cy={pad.top + innerH * (1 - points[p90Index].cumulativeProbability)}
              r={CHART_SPEC.dotRadiusKey}
              fill="#f6c453"
              stroke="#070c15"
              strokeWidth="1.5"
            />
          )}

          {Array.from({ length: tickCount }, (_, i) => {
            const index = tickCount <= 1 ? 0 : Math.round((i / (tickCount - 1)) * (n - 1));
            const p = points[index];
            return (
              <text
                key={i}
                x={xAt(index)}
                y={H - 20}
                textAnchor="middle"
                fill="#8a9bb8"
                fontSize={CHART_SPEC.fontSizeAxis}
              >
                {p ? `+${p.futurePull}` : ''}
              </text>
            );
          })}
          <text
            x={pad.left + innerW / 2}
            y={H - 4}
            textAnchor="middle"
            fill="#6f809f"
            fontSize={CHART_SPEC.fontSizeAxis}
          >
            从当前起再抽次数（{unit}）
          </text>

          {/* 悬停准星线 + 圆点 */}
          {hoverIndex !== null && hovered && (
            <g>
              <line
                x1={xAt(hoverIndex)}
                x2={xAt(hoverIndex)}
                y1={pad.top}
                y2={pad.top + innerH}
                stroke="#ffffff"
                strokeOpacity="0.5"
                strokeWidth="1"
              />
              <circle
                cx={xAt(hoverIndex)}
                cy={pad.top + innerH * (1 - hovered.cumulativeProbability)}
                r={CHART_SPEC.dotRadiusActive}
                fill="#ffffff"
                stroke="#63d8ff"
                strokeWidth="2"
              />
            </g>
          )}
        </svg>

        {hovered && hoverIndex !== null && tooltipPos && (
          <div
            className="chart-floating-tooltip"
            style={{
              left: `${tooltipPos.left}px`,
              top: `${tooltipPos.top}px`,
            }}
          >
            <div className="tooltip-head">
              <strong>
                再抽第 {hovered.futurePull} {unit}
              </strong>
              <span
                className={`tooltip-badge ${
                  hovered.targetRate >= 0.9999 ? 'ok' : softStartAt && hovered.totalPityCount >= softStartAt ? 'soft' : 'neutral'
                }`}
              >
                {hoveredStageLabel}
              </span>
            </div>

            <div className="tooltip-primary-stat">
              <span>累计至此已出金</span>
              <strong>{percent(hovered.cumulativeProbability, 1)}</strong>
            </div>
            <div className="tooltip-mini-bar">
              <div style={{ width: `${Math.min(100, hovered.cumulativeProbability * 100)}%` }} />
            </div>

            <div className="tooltip-rows">
              <div>
                <span>本{unit}单次出金率</span>
                <b>{percent(hovered.targetRate, 2)}</b>
              </div>
              <div>
                <span>恰在该{unit}首金占比</span>
                <b>{percent(hovered.marginalProbability, 2)}</b>
              </div>
              <div>
                <span>仍未出金概率</span>
                <b>{percent(hovered.survivalAfter, 1)}</b>
              </div>
              <div className="muted-row">
                <span>累计垫刀计数</span>
                <span>第 {hovered.totalPityCount} {unit}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
