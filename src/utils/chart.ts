/**
 * 计算图表内跟手悬浮卡片的像素位置，严格夹紧在图表容器边界内避免溢出裁切。
 */
export function computeChartTooltipPos(
  anchorPx: number,
  clientY: number,
  rect: DOMRect,
  tooltipH: number,
): { left: number; top: number } {
  const tooltipW = Math.min(232, Math.max(180, rect.width - 12));
  const cursorYPx = clientY - rect.top;
  const preferRight = anchorPx + 14 + tooltipW <= rect.width - 6;
  const rawLeft = preferRight ? anchorPx + 14 : anchorPx - 14 - tooltipW;
  const left = Math.max(6, Math.min(rect.width - tooltipW - 6, rawLeft));
  const top = Math.max(6, Math.min(Math.max(6, rect.height - tooltipH - 6), cursorYPx - tooltipH * 0.45));
  return { left, top };
}
