import { describe, expect, it } from 'vitest';
import { CHART_SPEC, computeChartTooltipPos, estimateSvgLabelWidth } from './chart';

function mockRect(width: number, height: number, left = 0, top = 0): DOMRect {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON() {
      return {};
    },
  };
}

describe('chart geometry specification & tooltip clamping', () => {
  it('enforces readable typography and layout spec invariants', () => {
    expect(CHART_SPEC.heightDesktop).toBeGreaterThan(CHART_SPEC.heightMobile);
    expect(CHART_SPEC.fontSizeAxis).toBeGreaterThanOrEqual(11);
    expect(CHART_SPEC.fontSizeLabel).toBeGreaterThanOrEqual(CHART_SPEC.fontSizeAxis);
    expect(CHART_SPEC.padDesktop.top).toBeGreaterThanOrEqual(48);
  });

  it('places tooltip right when space allows and flips left near right boundary', () => {
    const rect = mockRect(1100, 320, 100, 200);
    const leftSide = computeChartTooltipPos(120, 340, rect, 190);
    expect(leftSide.left).toBe(134);
    expect(leftSide.top).toBeGreaterThanOrEqual(6);
    expect(leftSide.top).toBeLessThanOrEqual(320 - 190 - 6);

    const rightSide = computeChartTooltipPos(1060, 340, rect, 190);
    expect(rightSide.left).toBe(1060 - 14 - CHART_SPEC.tooltipWidth);
    expect(rightSide.left + CHART_SPEC.tooltipWidth).toBeLessThanOrEqual(rect.width - 6);
  });

  it('strictly clamps tooltip within bounds on extreme edges and narrow mobile viewports', () => {
    const mobileRect = mockRect(295, 250, 20, 100);
    const tooltipW = Math.min(CHART_SPEC.tooltipWidth, Math.max(180, mobileRect.width - 12));

    const farLeftTop = computeChartTooltipPos(-40, 80, mobileRect, 180);
    expect(farLeftTop.left).toBe(6);
    expect(farLeftTop.top).toBe(6);

    const farRightBottom = computeChartTooltipPos(400, 500, mobileRect, 180);
    expect(farRightBottom.left).toBe(mobileRect.width - tooltipW - 6);
    expect(farRightBottom.top).toBe(mobileRect.height - 180 - 6);
  });

  it('estimates CJK labels wider than equal-length ASCII labels', () => {
    const ascii = estimateSvgLabelWidth('80 pull');
    const cjk = estimateSvgLabelWidth('八十抽累计达成');
    expect(cjk).toBeGreaterThan(ascii);
    expect(estimateSvgLabelWidth('80抽 · 100.0%')).toBeGreaterThan(estimateSvgLabelWidth('80抽'));
  });
});
