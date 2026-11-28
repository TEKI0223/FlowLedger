import type { Currency } from "@/domain/finance";
import { BreakdownChangeTable } from "@/features/stats/breakdown-change-table";
import {
  CategoryRanking,
  CreditCardOverview,
  MonthlyComparison,
  MonthlyTrend,
  NetWorth,
} from "@/features/stats/components";
import {
  PCViewSwitch,
  pcStatsViewOptions,
  RangeSwitch,
  type PCStatsView,
} from "@/features/stats/controls";
import { getStatsSummary, statsRangeOptions, type StatsRange } from "@/features/stats/data";
import { MonthlyChangeTable } from "@/features/stats/monthly-change-table";

export const dynamic = "force-dynamic";

type PCStatsPageProps = {
  searchParams: Promise<{
    range?: string;
    categoryMonth?: string;
    view?: string;
    currency?: string;
  }>;
};

export default async function PCStatsPage({ searchParams }: PCStatsPageProps) {
  const {
    range: rawRange,
    categoryMonth,
    view: rawView,
    currency: rawCurrency,
  } = await searchParams;
  const range = parseStatsRange(rawRange);
  const view = parsePCStatsView(rawView);
  const currency = parseCurrency(rawCurrency);
  const summary = await getStatsSummary({ range, categoryMonth });

  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 py-5 md:px-6 lg:px-8">
      <header className="flex flex-col gap-3">
        <div className="flex flex-col gap-1 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-xs font-medium text-muted-foreground">PC 管理工作台</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">统计</h1>
            <p className="mt-1 text-xs text-muted-foreground">
              现金流、月度变化、支出结构、趋势和资产状态。
            </p>
          </div>
          {view === "ranking" ? (
            <RangeSwitch
              range={range}
              view={view}
              categoryMonth={summary.categoryMonth}
              currency={currency}
            />
          ) : null}
        </div>
        <PCViewSwitch
          view={view}
          range={range}
          categoryMonth={summary.categoryMonth}
          currency={currency}
        />
      </header>

      {view === "monthly-change" ? (
        <MonthlyChangeTable
          monthlyChange={summary.monthlyChange}
          currency={currency}
          range={range}
          categoryMonth={summary.categoryMonth}
        />
      ) : null}
      {view === "comparison" ? (
        <MonthlyComparison
          comparison={summary.comparison}
          currency={currency}
          range={range}
          categoryMonth={summary.categoryMonth}
        />
      ) : null}
      {view === "category-change" ? (
        <BreakdownChangeTable
          title="分类环比"
          description="选定月与上个月的分类支出对比，按变动幅度排序，最能解释总额变化的排在前面。"
          view={view}
          items={summary.breakdownChange.byCategory}
          breakdownChange={summary.breakdownChange}
          availableMonths={summary.availableMonths}
          currency={currency}
          range={range}
        />
      ) : null}
      {view === "payment-change" ? (
        <BreakdownChangeTable
          title="支付方式"
          description="选定月与上个月各支付方式的支出对比，可以看出刷卡、现金和电子钱包的结构变化。"
          view={view}
          items={summary.breakdownChange.byPaymentMethod}
          breakdownChange={summary.breakdownChange}
          availableMonths={summary.availableMonths}
          currency={currency}
          range={range}
        />
      ) : null}
      {view === "ranking" ? <CategoryRanking summary={summary} range={range} /> : null}
      {view === "trend" ? <MonthlyTrend summary={summary} currency={currency} /> : null}
      {view === "net-worth" ? <NetWorth summary={summary} /> : null}
      {view === "cards" ? <CreditCardOverview summary={summary} /> : null}
    </main>
  );
}

function parseStatsRange(value: string | undefined): StatsRange {
  return statsRangeOptions.some((option) => option.value === value)
    ? (value as StatsRange)
    : "month";
}

function parsePCStatsView(value: string | undefined): PCStatsView {
  return pcStatsViewOptions.some((option) => option.value === value)
    ? (value as PCStatsView)
    : "monthly-change";
}

function parseCurrency(value: string | undefined): Currency {
  return value === "CNY" ? "CNY" : "JPY";
}
