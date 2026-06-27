"use client";

import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { MoneyText } from "@/components/privacy/money-text";
import { Card, CardContent } from "@/components/ui/card";
import type { Currency } from "@/domain/finance";
import { cn } from "@/lib/utils";
import type { MonthlyDailyFlow } from "./data";

type Metric = "expense" | "income";

type MonthlyFlowChartProps = {
  flow: MonthlyDailyFlow;
};

export function MonthlyFlowChart({ flow }: MonthlyFlowChartProps) {
  const [metric, setMetric] = useState<Metric>("expense");
  const [currency, setCurrency] = useState<Currency>("JPY");
  // 用户主动滑选的那天（0-based）；为 null 时默认落在峰值那天。
  const [picked, setPicked] = useState<number | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);

  const series = flow[metric][currency];
  const total = series.reduce((sum, value) => sum + value, 0);
  const max = Math.max(...series, 0);

  // 峰值那天的下标（无数据则 -1），用于读数旁的「峰值」标签
  const peakIndex = max > 0 ? series.indexOf(max) : -1;
  const hasData = total > 0;
  // 实际高亮/读数的那天：优先用户滑选，否则默认当天
  const activeIndex = hasData ? (picked ?? flow.today - 1) : null;

  const barTone = metric === "expense" ? "bg-expense" : "bg-income";
  const textTone = metric === "expense" ? "text-expense" : "text-income";
  const metricLabel = metric === "expense" ? "支出" : "收入";

  function pickFromPointer(event: ReactPointerEvent<HTMLDivElement>) {
    const track = trackRef.current;
    if (!track) return;
    const rect = track.getBoundingClientRect();
    const ratio = (event.clientX - rect.left) / rect.width;
    const index = Math.min(flow.daysInMonth - 1, Math.max(0, Math.floor(ratio * flow.daysInMonth)));
    setPicked(index);
  }

  return (
    <section aria-label="本月每日收支">
      <Card>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">本月每日{metricLabel}</h2>
            <div className="flex items-center gap-1.5">
              <Segmented
                value={metric}
                onChange={(next) => {
                  setMetric(next);
                  setPicked(null);
                }}
                options={[
                  ["expense", "支出"],
                  ["income", "收入"],
                ]}
              />
              <Segmented
                value={currency}
                onChange={(next) => {
                  setCurrency(next);
                  setPicked(null);
                }}
                options={[
                  ["JPY", "JPY"],
                  ["CNY", "CNY"],
                ]}
              />
            </div>
          </div>

          {/* 读数：默认显示峰值那天，滑动后显示所选那天 */}
          <div className="flex items-baseline justify-between gap-3">
            {activeIndex === null ? (
              <p className="text-sm text-muted-foreground">本月暂无{metricLabel}</p>
            ) : (
              <p className="text-sm">
                <span className="text-muted-foreground">
                  {activeIndex + 1} 日{dayTag(activeIndex, peakIndex, flow.today)}
                </span>{" "}
                <span className={cn("font-semibold tabular-nums", textTone)}>
                  <MoneyText amountMinor={series[activeIndex]} currency={currency} />
                </span>
              </p>
            )}
            <p className="shrink-0 text-xs text-muted-foreground">
              合计 <MoneyText amountMinor={total} currency={currency} />
            </p>
          </div>

          {/* 图区：整块都是滑动读数的触摸区，按位置选天、不必点细柱 */}
          <div
            ref={trackRef}
            className="flex h-36 touch-none select-none items-end gap-px"
            onPointerDown={(event) => {
              setScrubbing(true);
              event.currentTarget.setPointerCapture(event.pointerId);
              pickFromPointer(event);
            }}
            onPointerMove={(event) => {
              if (scrubbing) pickFromPointer(event);
            }}
            onPointerUp={() => setScrubbing(false)}
            onPointerCancel={() => setScrubbing(false)}
          >
            {series.map((value, index) => {
              const day = index + 1;
              const isActive = index === activeIndex;
              const percent = value > 0 && max > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0;
              return (
                <div key={day} className="flex h-full flex-1 items-end">
                  <div
                    className={cn(
                      "w-full rounded-sm transition-colors",
                      value > 0 ? barTone : "bg-transparent",
                      value > 0 && (isActive ? "opacity-100 ring-1 ring-foreground/50" : "opacity-40"),
                    )}
                    style={{ height: `${percent}%` }}
                  />
                </div>
              );
            })}
          </div>

          {/* X 轴日号：稀疏标注，避免挤在一起 */}
          <div className="flex gap-px">
            {series.map((_, index) => {
              const day = index + 1;
              const show = day === 1 || day % 5 === 0 || day === flow.daysInMonth;
              return (
                <div
                  key={day}
                  className={cn(
                    "flex-1 text-center text-[0.6rem] tabular-nums",
                    index === activeIndex
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {show ? day : ""}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function dayTag(index: number, peakIndex: number, today: number): string {
  const tags: string[] = [];
  if (index === peakIndex) tags.push("峰值");
  if (index + 1 === today) tags.push("今天");
  return tags.length > 0 ? ` · ${tags.join(" · ")}` : "";
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<[T, string]>;
}) {
  return (
    <div className="inline-flex rounded-lg bg-muted p-0.5">
      {options.map(([optionValue, label]) => (
        <button
          key={optionValue}
          type="button"
          onClick={() => onChange(optionValue)}
          aria-pressed={value === optionValue}
          className={cn(
            "h-7 rounded-md px-2.5 text-xs font-medium transition-colors",
            value === optionValue
              ? "bg-background text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
