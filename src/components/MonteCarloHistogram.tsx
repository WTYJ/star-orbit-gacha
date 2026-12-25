import { useMemo, useState } from 'react';
import type { MonteCarloResult } from '../engine/analytics';
import { integer, percent } from '../utils/format';

export function MonteCarloHistogram({ result }: { result: MonteCarloResult }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const buckets = result.histogram;
  const n = buckets.length;
  const W = 720;
  const H = 232;
  const pad = { left: 46, right: 20, top: 26, bottom: 32 };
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
    const idx = buckets.findIndex((b) => units >= b.start && units <= b.end);
    if (idx < 0) return null;
    const b = buckets[idx];
    const frac = b.end > b.start ? (units - b.start) / (b.end - b.start) : 0.5;
    return pad.left + (idx + frac) * slotW;
  };

  const p50X = markerX(result.quantiles.p50);
  const p90X = markerX(result.quantiles.p90);

  return (
    <div className="histogram-box">
      <div className="chart-legend" style={{ marginBottom: 4 }}>
        <span><i className="legend-bar" style={{ background: '#63d8ff' }} />各区间完成占比</span>
        {p50X !== null && <span style={{ color: '#67e3ad' }}>┆ P50 = {result.quantiles.p50} {result.unitLabel}</span>}
        {p90X !== null && <span style={{ color: '#f6c453' }}>┆ P90 = {result.quantiles.p90} {result.unitLabel}</span>}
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
            <linearGradient id="mcBarGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8ce8ff" />
              <stop offset="100%" stopColor="#5273ee" />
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
            return (
              <g key={i}>
                <rect
                  x={x}
                  y={pad.top + innerH - h}
                  width={barW}
                  height={h}
                  rx={3}
                  fill="url(#mcBarGrad)"
                  opacity={isActive ? 1 : 0.8}
                />
                {i % Math.max(1, Math.ceil(n / 8)) === 0 && (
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
                stroke="#67e3ad"
                strokeDasharray="4 4"
                strokeWidth="1.5"
              />
              <text x={p50X} y={pad.top - 8} textAnchor="middle" fill="#67e3ad" fontSize="10" fontWeight="700">
                P50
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
                strokeWidth="1.5"
              />
              <text x={p90X} y={pad.top - 8} textAnchor="middle" fill="#f6c453" fontSize="10" fontWeight="700">
                P90
              </text>
            </g>
          )}
        </svg>

        {hovered && hoverIdx !== null && (
          <div className="chart-tooltip">
            <strong>
              {hovered.start === hovered.end
                ? `第 ${hovered.start} ${result.unitLabel}`
                : `${hovered.start}–${hovered.end} ${result.unitLabel}`}
            </strong>
            <span>命中轮数：{integer(hovered.count)} / {integer(result.trials)}</span>
            <span>本区间占比：{percent(hovered.ratio, 2)}</span>
            <span>累计至 {hovered.end} {result.unitLabel}：{percent(cumulativeByBucket[hoverIdx], 2)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
