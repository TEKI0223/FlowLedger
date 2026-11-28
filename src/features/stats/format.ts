/** 环比/对比百分比。基数为 0 时无法算比例，退化成文字提示。 */
export function formatPercentDiff(current: number, baseline: number): string {
  if (baseline === 0) return current === 0 ? "0%" : "+∞";
  const percent = ((current - baseline) / Math.abs(baseline)) * 100;
  // 四舍五入后是 0 但实际有变动时，别显示成 "-0%"。
  if (percent !== 0 && Math.abs(percent) < 0.5) return "≈0%";
  return `${percent >= 0 ? "+" : ""}${percent.toFixed(0)}%`;
}
