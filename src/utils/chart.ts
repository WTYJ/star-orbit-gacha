import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * 统计图全局统一几何与排版规格（1:1 CSS 像素坐标系，杜绝宽屏拉伸变形与移动端字体过小）。
 */
export const CHART_SPEC = {
  defaultWidth: 960,
  minWidth: 280,
  heightDesktop: 320,
  heightMobile: 250,
  mobileBreakpoint: 600,
  padDesktop: { left: 54, right: 54, top: 52, bottom: 40 },
  padMobile: { left: 42, right: 42, top: 48, bottom: 36 },
  fontSizeAxis: 11,
  fontSizeLabel: 12,
  strokeWidthMain: 2.25,
  strokeWidthRef: 1.25,
  dotRadiusKey: 4,
  dotRadiusActive: 5,
  barRadius: 3,
  maxBarWidth: 44,
  tooltipWidth: 236,
} as const;

export interface ChartDimensions {
  width: number;
  height: number;
  isCompact: boolean;
  pad: { left: number; right: number; top: number; bottom: number };
  innerW: number;
  innerH: number;
}

/**
 * 监听图表容器的真实 CSS 像素宽度，使 SVG 始终按 1:1 物理 CSS 像素绘制，
 * 保证两张统计图高度、留白、线条粗细与文字字号完全一致。
 */
export function useChartDimensions(containerRef: RefObject<HTMLDivElement | null>): ChartDimensions {
  const [width, setWidth] = useState<number>(CHART_SPEC.defaultWidth);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const sync = () => {
      const next = Math.round(el.clientWidth);
      if (next >= CHART_SPEC.minWidth) {
        setWidth((prev) => (prev === next ? prev : next));
      }
    };

    sync();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(sync);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, [containerRef]);

  const isCompact = width < CHART_SPEC.mobileBreakpoint;
  const height = isCompact ? CHART_SPEC.heightMobile : CHART_SPEC.heightDesktop;
  const pad = isCompact ? CHART_SPEC.padMobile : CHART_SPEC.padDesktop;
  const innerW = Math.max(120, width - pad.left - pad.right);
  const innerH = Math.max(100, height - pad.top - pad.bottom);

  return { width, height, isCompact, pad, innerW, innerH };
}

/**
 * 估算中英文混排 SVG 标签的真实像素宽度（基于 11px 字体）。
 */
export function estimateSvgLabelWidth(text: string): number {
  let w = 0;
  for (const ch of text) {
    w += ch.charCodeAt(0) > 127 ? 11.5 : 6.8;
  }
  return Math.ceil(w);
}

/**
 * 计算图表内跟手悬浮卡片的像素位置，严格夹紧在图表容器边界内避免溢出裁切。
 */
export function computeChartTooltipPos(
  anchorPx: number,
  clientY: number,
  rect: DOMRect,
  tooltipH: number,
): { left: number; top: number } {
  const tooltipW = Math.min(CHART_SPEC.tooltipWidth, Math.max(180, rect.width - 12));
  const cursorYPx = clientY - rect.top;
  const preferRight = anchorPx + 14 + tooltipW <= rect.width - 6;
  const rawLeft = preferRight ? anchorPx + 14 : anchorPx - 14 - tooltipW;
  const left = Math.max(6, Math.min(rect.width - tooltipW - 6, rawLeft));
  const top = Math.max(6, Math.min(Math.max(6, rect.height - tooltipH - 6), cursorYPx - tooltipH * 0.45));
  return { left, top };
}
