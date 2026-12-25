import { useMemo, useState } from 'react';
import type { MonteCarloResult } from '../engine/analytics';
import { integer, percent } from '../utils/format';

export function MonteCarloHistogram({
  result,
  budgetUnits,
}: {
  result: MonteCarloResult;
  budgetUnits?: number;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const buckets = result.histogram;
  const n = buckets.length;
  const W = 720;
  const H = 236;
  const pad = { left: 46, right: 20, top: 28, bottom: 32 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;

  const maxRatio = useMemo(() => Math.max(0.005, ...buckets.map((b) => b.ratio)), [buckets]);

  const cumulativeByBucket = useMemo(() => {
    let acc = 0;
    return buckets.map((b) => {
      acc += b.ratio;
      return acc;
    });
  }, [buckets]);

  const slotW = innerW / Math.max(1, n);
  const barW = Math.max(2, slotW * 0.76);
  const hovered = hoverIdx !== null ? buckets[hoverIdx] : null;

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

  const p50X = markerX(result.quantiles.p50);
  const p90X = markerX(result.quantiles.p90);
  const budgetX = budgetUnits !== undefined ? markerX(budgetUnits) : null;
  const tooltipOnLeft = hoverIdx !== null && hoverIdx > n * 0.55;

  return (
    <div className="histogram-box">
      <div className="chart-legend" style={{ marginBottom: 6 }}>
        <span>
          <i className="legend-bar" style={{ background: '#67e3ad' }} />
          预算内达成
        </span>
        {budgetUnits !== undefined && (
          <span>
            <i className="legend-bar" style={{ background: '#5b6f94' }} />
            超出预算
          </span>
        )}
        {budgetX !== null && (
          <span style={{ color: '#63d8ff', fontWeight: 700 }}>
            │ 你的预算 {budgetUnits} {result.unitLabel}
          </span>
        )}
        {p50X !== null && (
          <span style={{ color: '#a8f5cf' }}>
            ┆ 常见线 {result.quantiles.p50}
          </span>
        )}
        {p90X !== null && (
          <span style={{ color: '#f6c453' }}>
            ┆ 稳妥线 {result.quantiles.p90}
          </span>
        )}
      </div>

      <div className="chart-canvas-relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="hist-svg"
          onMouseLeave={() => setHoverIdx(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const svgX = ((e.clientX - rect.left) / rect.width) * W;
            const raw = Math.floor((svgX - pad.left) / slotW);
            if (raw >= 0 && raw < n) setHoverIdx(raw);
          }}
        >
          <defs>
            <linearGradient id="mcBarInBudget" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#77f0ba" />
              <stop offset="100%" stopColor="#2ca889" />
            </linearGradient>
            <linearGradient id="mcBarOverBudget" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#7689ad" />
              <stop offset="100%" stopColor="#3c4c6b" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t) => {
            const y = pad.top + innerH * (1 - t);
            return (
              <g key={t}>
                <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="rgba(160,180,220,0.12)" />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#7f90ad" fontSize="10">
                  {percent(maxRatio * t, maxRatio < 0.05 ? 1 : 0)}
                </text>
              </g>
            );
          })}

          {buckets.map((bucket, i) => {
            const x = pad.left + i * slotW + (slotW - barW) / 2;
            const h = Math.max(1, (bucket.ratio / maxRatio) * innerH);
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
                  rx={3}
                  fill={withinBudget ? 'url(#mcBarInBudget)' : 'url(#mcBarOverBudget)'}
                  opacity={isActive ? 1 : withinBudget ? 0.86 : 0.62}
                />
                {(i === n - 1 || i % Math.max(1, Math.ceil(n / 8)) === 0) && (
                  <text
                    x={pad.left + i * slotW + slotW / 2}
                    y={H - 10}
                    textAnchor="middle"
                    fill="#7f90ad"
                    fontSize="10"
                  >
                    {bucket.end}
                  </text>
                )}
              </g>
            );
          })}

          {p50X !== null && (
            <g>
              <line
                x1={p50X}
                x2={p50X}
                y1={pad.top - 4}
                y2={pad.top + innerH}
                stroke="#a8f5cf"
                strokeDasharray="4 4"
                strokeWidth="1.3"
                opacity="0.7"
              />
              <text x={Math.min(W - pad.right - 12, Math.max(pad.left + 12, p50X))} y={pad.top - 9} textAnchor="middle" fill="#a8f5cf" fontSize="10" fontWeight="600">
                50%
              </text>
            </g>
          )}

          {p90X !== null && (
            <g>
              <line
                x1={p90X}
                x2={p90X}
                y1={pad.top - 4}
                y2={pad.top + innerH}
                stroke="#f6c453"
                strokeDasharray="4 4"
                strokeWidth="1.4"
              />
              <text x={Math.min(W - pad.right - 12, Math.max(pad.left + 12, p90X))} y={pad.top - 9} textAnchor="middle" fill="#f6c453" fontSize="10" fontWeight="700">
                90%
              </text>
            </g>
          )}

          {budgetX !== null && (
            <g>
              <line
                x1={budgetX}
                x2={budgetX}
                y1={pad.top - 6}
                y2={pad.top + innerH}
                stroke="#63d8ff"
                strokeWidth="2.2"
              />
              <circle cx={budgetX} cy={pad.top - 6} r="3.5" fill="#63d8ff" />
            </g>
          )}
        </svg>

        {hovered && hoverIdx !== null && (
          <div className={`chart-tooltip ${tooltipOnLeft ? 'left' : ''}`}>
            <strong>
              {hovered.start === hovered.end
                ? `第 ${hovered.start} ${result.unitLabel}`
                : `${hovered.start}–${hovered.end} ${result.unitLabel}`}
            </strong>
            <span>本区间人数占比：{percent(hovered.ratio, 2)}</span>
            <span>
              累计至 {hovered.end} {result.unitLabel} 达成：{percent(cumulativeByBucket[hoverIdx], 2)}
            </span>
            <span className="muted">样本：{integer(hovered.count)} / {integer(result.trials)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
