import { Fragment } from "react";
import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Currency } from "@/domain/finance";
import { cn } from "@/lib/utils";
import { CurrencySwitch } from "./controls";
import type { CurrencyMonthMetric, StatsRange, StatsSummary } from "./data";
import { formatPercentDiff } from "./format";

type MoneyMetricKey = "incomeMinor" | "expenseMinor" | "balanceMinor";

// 支出变多是坏事，收入和结余变多是好事，颜色按这个口径上色。
const moneyColumns: ReadonlyArray<{ key: MoneyMetricKey; label: string; upIsGood: boolean }> = [
  { key: "incomeMinor", label: "收入", upIsGood: true },
  { key: "expenseMinor", label: "支出", upIsGood: false },
  { key: "balanceMinor", label: "结余", upIsGood: true },
];

export function MonthlyChangeTable({
  monthlyChange,
  currency,
  range,
  categoryMonth,
}: {
  monthlyChange: StatsSummary["monthlyChange"];
  currency: Currency;
  range: StatsRange;
  categoryMonth: string;
}) {
  const rows = monthlyChange.items.map((item) => ({
    month: item.month,
    label: item.label,
    current: item.current[currency],
    previous: item.previous[currency],
  }));
  const totals = rows.reduce<CurrencyMonthMetric>(
    (sum, row) => ({
      incomeMinor: sum.incomeMinor + row.current.incomeMinor,
      expenseMinor: sum.expenseMinor + row.current.expenseMinor,
      balanceMinor: sum.balanceMinor + row.current.balanceMinor,
      expenseCount: sum.expenseCount + row.current.expenseCount,
    }),
    { incomeMinor: 0, expenseMinor: 0, balanceMinor: 0, expenseCount: 0 },
  );
  const average: CurrencyMonthMetric = {
    incomeMinor: Math.round(totals.incomeMinor / rows.length),
    expenseMinor: Math.round(totals.expenseMinor / rows.length),
    balanceMinor: Math.round(totals.balanceMinor / rows.length),
    expenseCount: Math.round(totals.expenseCount / rows.length),
  };

  return (
    <section>
      <Card className="rounded-lg">
        <CardHeader className="border-b border-border">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <CardTitle>月度变化</CardTitle>
              <CardDescription>
                近 12 个月收入、支出、结余及各自的环比变化，另附支出笔数和单笔均值，按原币种统计。
              </CardDescription>
            </div>
            <CurrencySwitch
              currency={currency}
              view="monthly-change"
              range={range}
              categoryMonth={categoryMonth}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] text-left text-sm">
              <thead className="bg-muted/70 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    月份
                  </th>
                  {moneyColumns.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      colSpan={2}
                      className="border-l border-border px-4 py-2 text-right font-medium"
                    >
                      {column.label}
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="border-l border-border px-4 py-2 text-right font-medium"
                  >
                    支出笔数
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    单笔均值
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr key={row.month} className="transition-colors hover:bg-muted/40">
                    <th
                      scope="row"
                      className="whitespace-nowrap px-4 py-2.5 text-left font-medium tabular-nums"
                    >
                      {row.label}
                    </th>
                    {moneyColumns.map((column) => (
                      <MoneyCells
                        key={column.key}
                        currency={currency}
                        amountMinor={row.current[column.key]}
                        baselineMinor={row.previous[column.key]}
                        upIsGood={column.upIsGood}
                      />
                    ))}
                    <td className="whitespace-nowrap border-l border-border px-4 py-2.5 text-right tabular-nums">
                      {row.current.expenseCount}
                      <CountDelta
                        current={row.current.expenseCount}
                        previous={row.previous.expenseCount}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      <AverageSpend metric={row.current} currency={currency} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-border bg-muted/40 text-xs">
                <SummaryRow label="12 个月合计" metric={totals} currency={currency} showAverage />
                <SummaryRow label="月均" metric={average} currency={currency} />
              </tfoot>
            </table>
          </div>
        </CardContent>
      </Card>
    </section>
  );
}

function MoneyCells({
  amountMinor,
  baselineMinor,
  currency,
  upIsGood,
}: {
  amountMinor: number;
  baselineMinor: number;
  currency: Currency;
  upIsGood: boolean;
}) {
  return (
    <>
      <td className="whitespace-nowrap border-l border-border px-4 py-2.5 text-right font-semibold tabular-nums">
        <MoneyText amountMinor={amountMinor} currency={currency} showCurrencyCode={false} />
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
        <DeltaCell
          amountMinor={amountMinor}
          baselineMinor={baselineMinor}
          currency={currency}
          upIsGood={upIsGood}
        />
      </td>
    </>
  );
}

/** 环比格：图标 + 差额 + 百分比。上月为 0 时百分比无意义，退化成“新增”。 */
export function DeltaCell({
  amountMinor,
  baselineMinor,
  currency,
  upIsGood,
}: {
  amountMinor: number;
  baselineMinor: number;
  currency: Currency;
  upIsGood: boolean;
}) {
  const deltaMinor = amountMinor - baselineMinor;

  if (deltaMinor === 0) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }

  const Icon = deltaMinor > 0 ? TrendingUpIcon : TrendingDownIcon;
  const tone = deltaMinor > 0 === upIsGood ? "text-income" : "text-expense";

  return (
    <span className={cn("flex items-center justify-end gap-1", tone)}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="text-xs font-medium">
        {deltaMinor > 0 ? "+" : ""}
        <MoneyText amountMinor={deltaMinor} currency={currency} showCurrencyCode={false} />
      </span>
      <span className="w-12 shrink-0 text-xs text-muted-foreground">
        {baselineMinor === 0 ? "新增" : formatPercentDiff(amountMinor, baselineMinor)}
      </span>
    </span>
  );
}

function CountDelta({ current, previous }: { current: number; previous: number }) {
  const delta = current - previous;
  if (delta === 0) return null;

  return (
    <span className="ml-1.5 text-xs text-muted-foreground">
      ({delta > 0 ? "+" : ""}
      {delta})
    </span>
  );
}

function AverageSpend({ metric, currency }: { metric: CurrencyMonthMetric; currency: Currency }) {
  if (metric.expenseCount === 0) {
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <MoneyText
      amountMinor={Math.round(metric.expenseMinor / metric.expenseCount)}
      currency={currency}
      showCurrencyCode={false}
    />
  );
}

function SummaryRow({
  label,
  metric,
  currency,
  showAverage = false,
}: {
  label: string;
  metric: CurrencyMonthMetric;
  currency: Currency;
  /** 只有合计行的单笔均值有意义，月均行的均值和它是同一个数。 */
  showAverage?: boolean;
}) {
  return (
    <tr>
      <th scope="row" className="whitespace-nowrap px-4 py-2 text-left font-medium">
        {label}
      </th>
      {moneyColumns.map((column) => (
        <Fragment key={column.key}>
          <td className="whitespace-nowrap border-l border-border px-4 py-2 text-right font-semibold tabular-nums">
            <MoneyText
              amountMinor={metric[column.key]}
              currency={currency}
              showCurrencyCode={false}
            />
          </td>
          <td />
        </Fragment>
      ))}
      <td className="whitespace-nowrap border-l border-border px-4 py-2 text-right tabular-nums">
        {metric.expenseCount}
      </td>
      <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
        {showAverage ? <AverageSpend metric={metric} currency={currency} /> : null}
      </td>
    </tr>
  );
}
