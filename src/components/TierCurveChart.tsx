import { useMemo, useState } from 'react';
import type { TierCurveResult } from '../engine/analytics';
import { percent } from '../utils/format';

export function TierCurveChart({ curve }: { curve: TierCurveResult }) {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const W = 780;
  const H = 264;
  const pad = { left: 46, right: 36, top: 22, bottom: 34 };
  const innerW = W - pad.left - pad.right;
  const innerH = H - pad.top - pad.bottom;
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
  const barScale = maxMarginal > 0.4 ? 0.92 : Math.min(1.8, 0.72 / maxMarginal);

  const cumPath = sampled
    .map(
      ({ p, index }, i) =>
        `${i === 0 ? 'M' : 'L'}${xAt(index).toFixed(1)},${(pad.top + innerH * (1 - p.cumulativeProbability)).toFixed(1)}`,
    )
    .join(' ');

  const barWidth = Math.min(48, Math.max(2, (innerW / Math.max(1, sampled.length)) * 0.62));
  const hovered = hoverIndex !== null ? points[Math.min(n - 1, Math.max(0, hoverIndex))] : null;
  const tickCount = Math.min(n, 6);

  return (
    <div className="curve-chart-wrap">
      {curve.note && <p className="field-hint" style={{ marginBottom: 8 }}>{curve.note}</p>}
      <div className="chart-legend">
        <span><i className="legend-line cyan" />累计获得概率</span>
        <span><i className="legend-bar gold" />单{unit}恰命中概率</span>
        <span className="muted">
          横轴：从当前状态起未来第 k {unit}（已含当前垫刀 {curve.startCounter} {unit}）
        </span>
      </div>
      <div className="chart-canvas-relative">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="curve-svg"
          onMouseLeave={() => setHoverIndex(null)}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const svgX = ((e.clientX - rect.left) / rect.width) * W;
            const ratio = Math.min(1, Math.max(0, (svgX - pad.left) / innerW));
            setHoverIndex(n <= 1 ? 0 : Math.round(ratio * (n - 1)));
          }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = pad.top + innerH * (1 - t);
            return (
              <g key={t}>
                <line x1={pad.left} x2={W - pad.right} y1={y} y2={y} stroke="rgba(160,180,220,0.12)" />
                <text x={pad.left - 8} y={y + 4} textAnchor="end" fill="#7f90ad" fontSize="11">
                  {Math.round(t * 100)}%
                </text>
              </g>
            );
          })}

          {sampled.map(({ p, index }) => {
            const x = xAt(index);
            const barH = Math.min(innerH, p.marginalProbability * innerH * barScale);
            return (
              <rect
                key={`${index}-${p.futurePull}`}
                x={x - barWidth / 2}
                y={pad.top + innerH - barH}
                width={barWidth}
                height={Math.max(1.5, barH)}
                rx={2}
                fill="#f6c453"
                opacity={hoverIndex === index ? 0.92 : 0.52}
              />
            );
          })}

          {n > 1 && <path d={cumPath} fill="none" stroke="#63d8ff" strokeWidth="2.6" />}
          {n <= 12 &&
            sampled.map(({ p, index }) => (
              <circle
                key={`dot-${index}`}
                cx={xAt(index)}
                cy={pad.top + innerH * (1 - p.cumulativeProbability)}
                r={hoverIndex === index ? 5 : 3.5}
                fill="#63d8ff"
                stroke="#070c15"
                strokeWidth="1.5"
              />
            ))}

          {[0.5, 0.9].map((t) => {
            const y = pad.top + innerH * (1 - t);
            return (
              <line
                key={t}
                x1={pad.left}
                x2={W - pad.right}
                y1={y}
                y2={y}
                stroke="#63d8ff"
                strokeDasharray="4 6"
                opacity="0.24"
              />
            );
          })}

          {Array.from({ length: tickCount }, (_, i) => {
            const index = tickCount <= 1 ? 0 : Math.round((i / (tickCount - 1)) * (n - 1));
            const p = points[index];
            return (
              <text key={i} x={xAt(index)} y={H - 10} textAnchor="middle" fill="#7f90ad" fontSize="11">
                {p ? `+${p.futurePull}` : ''}
              </text>
            );
          })}

          {hoverIndex !== null && (
            <line
              x1={xAt(hoverIndex)}
              x2={xAt(hoverIndex)}
              y1={pad.top}
              y2={pad.top + innerH}
              stroke="#ffffff"
              strokeOpacity="0.55"
              strokeWidth="1"
            />
          )}
        </svg>

        {hovered && (
          <div className="chart-tooltip">
            <strong>
              未来第 {hovered.futurePull} {unit}
            </strong>
            <span>累计垫刀计数：{hovered.totalPityCount}</span>
            <span>该{unit}目标概率：{percent(hovered.targetRate, 2)}</span>
            <span>恰在该{unit}命中：{percent(hovered.marginalProbability, 2)}</span>
            <span>到该{unit}累计概率：{percent(hovered.cumulativeProbability, 2)}</span>
          </div>
        )}
      </div>
    </div>
  );
}
