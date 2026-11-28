import { MoneyText } from "@/components/privacy/money-text";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { Currency } from "@/domain/finance";
import { CategoryIconLabel } from "@/features/categories/category-icon-label";
import { CurrencySwitch, MonthSwitch, type AnyStatsView } from "./controls";
import type { BreakdownChangeItem, StatsRange, StatsSummary } from "./data";
import { DeltaCell } from "./monthly-change-table";

export function BreakdownChangeTable({
  title,
  description,
  view,
  items,
  breakdownChange,
  availableMonths,
  currency,
  range,
}: {
  title: string;
  description: string;
  view: AnyStatsView;
  items: BreakdownChangeItem[];
  breakdownChange: StatsSummary["breakdownChange"];
  availableMonths: string[];
  currency: Currency;
  range: StatsRange;
}) {
  // 只保留在这两个月里有金额的项目，按变动幅度从大到小排——最能解释总额变化的排最前。
  const rows = items
    .map((item) => ({
      id: item.id,
      label: item.label,
      iconKey: item.iconKey,
      currentMinor: item.currentByCurrency[currency],
      previousMinor: item.previousByCurrency[currency],
      count: item.countByCurrency[currency],
    }))
    .filter((row) => row.currentMinor > 0 || row.previousMinor > 0)
    .sort(
      (a, b) =>
        Math.abs(b.currentMinor - b.previousMinor) - Math.abs(a.currentMinor - a.previousMinor),
    );
  const totalCurrentMinor = rows.reduce((sum, row) => sum + row.currentMinor, 0);
  const totalPreviousMinor = rows.reduce((sum, row) => sum + row.previousMinor, 0);
  const totalCount = rows.reduce((sum, row) => sum + row.count, 0);
  const months = availableMonths.includes(breakdownChange.month)
    ? availableMonths
    : [breakdownChange.month, ...availableMonths];

  return (
    <section>
      <Card className="rounded-lg">
        <CardHeader className="border-b border-border">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
            <CurrencySwitch
              currency={currency}
              view={view}
              range={range}
              categoryMonth={breakdownChange.month}
            />
          </div>
          <div className="pt-2">
            <MonthSwitch
              months={months}
              view={view}
              range={range}
              categoryMonth={breakdownChange.month}
              currency={currency}
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {rows.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">
              {breakdownChange.monthLabel}和{breakdownChange.previousMonthLabel}都没有{currency}{" "}
              支出记录。
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-left text-sm">
                <thead className="bg-muted/70 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">
                      项目
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      {breakdownChange.monthLabel}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      {breakdownChange.previousMonthLabel}
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      环比变化
                    </th>
                    <th scope="col" className="px-4 py-2 font-medium">
                      占本月支出
                    </th>
                    <th scope="col" className="px-4 py-2 text-right font-medium">
                      笔数
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((row) => {
                    const percent =
                      totalCurrentMinor > 0 ? (row.currentMinor / totalCurrentMinor) * 100 : 0;

                    return (
                      <tr key={row.id} className="transition-colors hover:bg-muted/40">
                        <th scope="row" className="px-4 py-2.5 text-left font-normal">
                          {row.iconKey ? (
                            <CategoryIconLabel
                              iconKey={row.iconKey}
                              name={row.label}
                              className="min-w-0"
                              labelClassName="font-medium"
                            />
                          ) : (
                            <span className="font-medium">{row.label}</span>
                          )}
                        </th>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums">
                          <MoneyText
                            amountMinor={row.currentMinor}
                            currency={currency}
                            showCurrencyCode={false}
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          <MoneyText
                            amountMinor={row.previousMinor}
                            currency={currency}
                            showCurrencyCode={false}
                          />
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                          <DeltaCell
                            amountMinor={row.currentMinor}
                            baselineMinor={row.previousMinor}
                            currency={currency}
                            upIsGood={false}
                          />
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="flex items-center gap-2">
                            <span className="h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-muted">
                              <span
                                className="block h-full rounded-full bg-expense"
                                style={{ width: `${percent}%` }}
                              />
                            </span>
                            <span className="w-10 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                              {percent.toFixed(0)}%
                            </span>
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                          {row.count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="border-t border-border bg-muted/40 text-xs">
                  <tr>
                    <th scope="row" className="px-4 py-2 text-left font-medium">
                      合计
                    </th>
                    <td className="whitespace-nowrap px-4 py-2 text-right font-semibold tabular-nums">
                      <MoneyText
                        amountMinor={totalCurrentMinor}
                        currency={currency}
                        showCurrencyCode={false}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                      <MoneyText
                        amountMinor={totalPreviousMinor}
                        currency={currency}
                        showCurrencyCode={false}
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                      <DeltaCell
                        amountMinor={totalCurrentMinor}
                        baselineMinor={totalPreviousMinor}
                        currency={currency}
                        upIsGood={false}
                      />
                    </td>
                    <td />
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">
                      {totalCount}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
