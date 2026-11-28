import dayjs from "dayjs";
import { and, asc, desc, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { accounts, categories, paymentMethods, transactions } from "@/db/schema";
import {
  convertToCurrency,
  formatMoney,
  getTransactionBalanceImpacts,
  type Currency,
  type Transaction,
} from "@/domain/finance";
import { buildCategoryOptions } from "@/features/categories/data";
import { buildResolvedCategoryIconKeyMap } from "@/features/categories/icon-utils";
import { getExchangeRate } from "@/features/exchange-rates/data";
import { listCardStatements, listCreditCards } from "@/features/credit-cards/data";
import { getCurrentUserId } from "@/lib/auth";
import { ISO_DATE, todayIsoDate } from "@/lib/dates";

export const statsRangeOptions = [
  { value: "month", label: "本月" },
  { value: "3m", label: "近 3 月" },
  { value: "12m", label: "近 12 月" },
  { value: "all", label: "全部" },
] as const;

export type StatsRange = (typeof statsRangeOptions)[number]["value"];

export type StatsSummary = Awaited<ReturnType<typeof getStatsSummary>>;

export type MonthMetric = {
  JPY: CurrencyMonthMetric;
  CNY: CurrencyMonthMetric;
};

export type CurrencyMonthMetric = {
  incomeMinor: number;
  expenseMinor: number;
  balanceMinor: number;
  expenseCount: number;
};

export type MonthlyChangeRow = {
  month: string;
  label: string;
  current: MonthMetric;
  previous: MonthMetric;
};

/** 某个维度（分类、支付方式）在选定月与上个月的支出对比。 */
export type BreakdownChangeItem = {
  id: string;
  label: string;
  iconKey: string | null;
  currentByCurrency: Record<Currency, number>;
  previousByCurrency: Record<Currency, number>;
  countByCurrency: Record<Currency, number>;
};

export async function getStatsSummary(params: { range: StatsRange; categoryMonth?: string }) {
  const ownerUserId = await getCurrentUserId();
  const today = todayIsoDate();
  const rateCnyToJpy = await getExchangeRate("CNY", "JPY");
  const currentMonth = today.slice(0, 7);
  const rankingMonth = validMonthKey(params.categoryMonth) ?? currentMonth;

  const [
    comparison,
    monthly,
    categoryRanking,
    breakdownChange,
    netWorth,
    creditCardOverview,
    availableMonths,
  ] = await Promise.all([
    getMonthlyComparison(ownerUserId),
    getMonthlySeries(ownerUserId),
    getCategoryRanking({ range: params.range, month: rankingMonth, rateCnyToJpy, ownerUserId }),
    getBreakdownChange({ month: rankingMonth, ownerUserId }),
    getNetWorthStats(rateCnyToJpy, ownerUserId),
    getCreditCardOverview(),
    getAvailableTransactionMonths(ownerUserId),
  ]);

  return {
    rateCnyToJpy,
    selectedRange: params.range,
    categoryMonth: rankingMonth,
    comparison,
    monthlyChange: monthly.change,
    categoryRanking,
    breakdownChange,
    monthlyTrend: monthly.trend,
    netWorth,
    creditCardOverview,
    availableMonths,
  };
}

async function getMonthlyComparison(ownerUserId: string) {
  const thisMonth = dayjs().startOf("month");
  const months = [0, 1, 2].map((offset) => thisMonth.subtract(offset, "month"));
  const rows = await getTransactionRowsBetween(
    months[2].format(ISO_DATE),
    thisMonth.add(1, "month").startOf("month").format(ISO_DATE),
    ownerUserId,
  );
  const metrics = months.map((month) => monthMetric(rows, month.format("YYYY-MM")));
  const average: MonthMetric = {
    JPY: averageMetric(metrics.map((metric) => metric.JPY)),
    CNY: averageMetric(metrics.map((metric) => metric.CNY)),
  };

  return {
    thisMonth: metrics[0],
    lastMonth: metrics[1],
    threeMonthAverage: average,
  };
}

async function getCategoryRanking({
  range,
  month,
  rateCnyToJpy,
  ownerUserId,
}: {
  range: StatsRange;
  month: string;
  rateCnyToJpy: number | null;
  ownerUserId: string;
}) {
  const bounds = categoryRangeBounds(range, month);
  const rows = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.type, "expense"),
        eq(transactions.ownerUserId, ownerUserId),
        eq(transactions.includeInExpenseStats, true),
        bounds.start ? gte(transactions.occurredOn, bounds.start) : undefined,
        bounds.end ? lt(transactions.occurredOn, bounds.end) : undefined,
      ),
    );

  const categoryLabels = await getCategoryLabels();
  const grouped = new Map<
    string,
    {
      label: string;
      iconKey: string | null;
      amountByCurrency: Record<Currency, number>;
      jpyEquivalentMinor: number | null;
      count: number;
    }
  >();

  for (const row of rows) {
    const jpyAmountMinor = toJpyMinor(row.amountMinor, row.currency, rateCnyToJpy);
    const key = row.categoryId ?? "uncategorized";
    const current = grouped.get(key) ?? {
      label: categoryLabels.label(row.categoryId ?? null),
      iconKey: categoryLabels.iconKey(row.categoryId ?? null),
      amountByCurrency: { JPY: 0, CNY: 0 },
      jpyEquivalentMinor: 0,
      count: 0,
    };
    current.amountByCurrency[row.currency] += Math.abs(row.amountMinor);
    current.jpyEquivalentMinor =
      current.jpyEquivalentMinor === null || jpyAmountMinor === null
        ? null
        : current.jpyEquivalentMinor + Math.abs(jpyAmountMinor);
    current.count += 1;
    grouped.set(key, current);
  }

  const items = [...grouped.entries()]
    .map(([id, item]) => ({ id, ...item }))
    .sort((a, b) => (b.jpyEquivalentMinor ?? 0) - (a.jpyEquivalentMinor ?? 0));
  const totalByCurrency = {
    JPY: items.reduce((sum, item) => sum + item.amountByCurrency.JPY, 0),
    CNY: items.reduce((sum, item) => sum + item.amountByCurrency.CNY, 0),
  };
  const totalJpyEquivalentMinor =
    rateCnyToJpy === null && totalByCurrency.CNY > 0
      ? null
      : totalAsJpy(totalByCurrency, rateCnyToJpy);

  return {
    range,
    month,
    label: bounds.label,
    totalByCurrency,
    totalJpyEquivalentMinor,
    items: items.map((item) => ({
      ...item,
      percent:
        totalJpyEquivalentMinor && item.jpyEquivalentMinor !== null && totalJpyEquivalentMinor > 0
          ? (item.jpyEquivalentMinor / totalJpyEquivalentMinor) * 100
          : 0,
    })),
  };
}

/** 分类的显示口径（父级/子级拼接标签 + 继承来的图标）在多个统计里共用。 */
async function getCategoryLabels() {
  const categoryRows = await db.select().from(categories);
  const labelById = new Map(
    buildCategoryOptions(categoryRows).map((category) => [category.id, category.label]),
  );
  const nameById = new Map(categoryRows.map((category) => [category.id, category.name]));
  const iconKeyById = buildResolvedCategoryIconKeyMap(categoryRows);

  return {
    label: (categoryId: string | null) =>
      categoryId ? (labelById.get(categoryId) ?? nameById.get(categoryId) ?? "未分类") : "未分类",
    iconKey: (categoryId: string | null) =>
      categoryId ? (iconKeyById.get(categoryId) ?? null) : null,
  };
}

/** 选定月 vs 上个月的支出结构对比，分类和支付方式两个维度共用一次取数。 */
async function getBreakdownChange({ month, ownerUserId }: { month: string; ownerUserId: string }) {
  const current = dayjs(`${month}-01`);
  const previous = current.subtract(1, "month");
  const [rows, categoryLabels, paymentMethodRows] = await Promise.all([
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.includeInExpenseStats, true),
          gte(transactions.occurredOn, previous.format(ISO_DATE)),
          lt(transactions.occurredOn, current.add(1, "month").format(ISO_DATE)),
        ),
      ),
    getCategoryLabels(),
    db.select().from(paymentMethods).where(eq(paymentMethods.ownerUserId, ownerUserId)),
  ]);
  const paymentMethodNameById = new Map(paymentMethodRows.map((item) => [item.id, item.name]));

  return {
    month,
    monthLabel: current.format("YYYY年M月"),
    previousMonth: previous.format("YYYY-MM"),
    previousMonthLabel: previous.format("YYYY年M月"),
    byCategory: groupBreakdownChange(rows, month, (row) => ({
      id: row.categoryId ?? "uncategorized",
      label: categoryLabels.label(row.categoryId ?? null),
      iconKey: categoryLabels.iconKey(row.categoryId ?? null),
    })),
    byPaymentMethod: groupBreakdownChange(rows, month, (row) => ({
      id: row.paymentMethodId ?? "unassigned",
      label: row.paymentMethodId
        ? (paymentMethodNameById.get(row.paymentMethodId) ?? "已删除的支付方式")
        : "未记支付方式",
      iconKey: null,
    })),
  };
}

function groupBreakdownChange(
  rows: Array<typeof transactions.$inferSelect>,
  currentMonth: string,
  keyOf: (row: typeof transactions.$inferSelect) => {
    id: string;
    label: string;
    iconKey: string | null;
  },
): BreakdownChangeItem[] {
  const grouped = new Map<string, BreakdownChangeItem>();

  for (const row of rows) {
    const key = keyOf(row);
    const item =
      grouped.get(key.id) ??
      ({
        id: key.id,
        label: key.label,
        iconKey: key.iconKey,
        currentByCurrency: { JPY: 0, CNY: 0 },
        previousByCurrency: { JPY: 0, CNY: 0 },
        countByCurrency: { JPY: 0, CNY: 0 },
      } satisfies BreakdownChangeItem);
    if (row.occurredOn.startsWith(currentMonth)) {
      item.currentByCurrency[row.currency] += Math.abs(row.amountMinor);
      item.countByCurrency[row.currency] += 1;
    } else {
      item.previousByCurrency[row.currency] += Math.abs(row.amountMinor);
    }
    grouped.set(key.id, item);
  }

  return [...grouped.values()];
}

type MonthlyMetricEntry = {
  month: string;
  label: string;
  shortLabel: string;
  metric: MonthMetric;
};

/**
 * 近 12 个月的月度指标，月度趋势和月度变化共用同一次取数。
 * 实际多取 1 个月，用来给月度变化里最早那一行提供环比基数。
 */
async function getMonthlySeries(ownerUserId: string) {
  const current = dayjs().startOf("month");
  const months = Array.from({ length: 13 }, (_, index) => current.subtract(12 - index, "month"));
  const rows = await getTransactionRowsBetween(
    months[0].format(ISO_DATE),
    current.add(1, "month").format(ISO_DATE),
    ownerUserId,
  );
  const entries: MonthlyMetricEntry[] = months.map((month) => {
    const key = month.format("YYYY-MM");
    return {
      month: key,
      label: month.format("YYYY年M月"),
      shortLabel: `${month.month() + 1}月`,
      metric: monthMetric(rows, key),
    };
  });

  return { trend: buildMonthlyTrend(entries.slice(1)), change: buildMonthlyChange(entries) };
}

/** 从最新月份往回排，每一行带上它的上月指标作为环比基数。 */
function buildMonthlyChange(entries: MonthlyMetricEntry[]) {
  const items: MonthlyChangeRow[] = [];
  for (let index = entries.length - 1; index >= 1; index -= 1) {
    items.push({
      month: entries[index].month,
      label: entries[index].label,
      current: entries[index].metric,
      previous: entries[index - 1].metric,
    });
  }

  return { items };
}

function buildMonthlyTrend(entries: MonthlyMetricEntry[]) {
  const items = entries.map((entry) => ({
    month: entry.month,
    label: entry.shortLabel,
    expenseByCurrency: {
      JPY: entry.metric.JPY.expenseMinor,
      CNY: entry.metric.CNY.expenseMinor,
    },
  }));
  const maxByCurrency = {
    JPY: Math.max(...items.map((item) => item.expenseByCurrency.JPY), 0),
    CNY: Math.max(...items.map((item) => item.expenseByCurrency.CNY), 0),
  };

  return {
    maxByCurrency,
    items: items.map((item) => ({
      ...item,
      percentByCurrency: {
        JPY: maxByCurrency.JPY > 0 ? (item.expenseByCurrency.JPY / maxByCurrency.JPY) * 100 : 0,
        CNY: maxByCurrency.CNY > 0 ? (item.expenseByCurrency.CNY / maxByCurrency.CNY) * 100 : 0,
      },
    })),
  };
}

async function getNetWorthStats(rateCnyToJpy: number | null, ownerUserId: string) {
  const [accountRows, recentRows] = await Promise.all([
    db
      .select()
      .from(accounts)
      .where(and(eq(accounts.includeInNetWorth, true), eq(accounts.ownerUserId, ownerUserId)))
      .orderBy(asc(accounts.currency), asc(accounts.name)),
    db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.ownerUserId, ownerUserId),
          gte(transactions.occurredOn, dayjs().subtract(30, "day").format(ISO_DATE)),
        ),
      ),
  ]);
  const currentByCurrency = totalsByCurrency(
    accountRows.map((account) => ({
      currency: account.currency,
      amountMinor: account.balanceMinor,
    })),
  );
  const impactsByAccount = new Map<string, number>();
  const includedAccountIds = new Set(accountRows.map((account) => account.id));

  for (const row of recentRows) {
    for (const impact of getTransactionBalanceImpacts(toDomainTransaction(row))) {
      if (!includedAccountIds.has(impact.accountId)) continue;
      impactsByAccount.set(
        impact.accountId,
        (impactsByAccount.get(impact.accountId) ?? 0) + impact.amountMinor,
      );
    }
  }

  const previousAccounts = accountRows.map((account) => ({
    ...account,
    balanceMinor: account.balanceMinor - (impactsByAccount.get(account.id) ?? 0),
  }));
  const previousByCurrency = totalsByCurrency(
    previousAccounts.map((account) => ({
      currency: account.currency,
      amountMinor: account.balanceMinor,
    })),
  );
  const currentTotalJpy = totalAsJpy(currentByCurrency, rateCnyToJpy);
  const previousTotalJpy = totalAsJpy(previousByCurrency, rateCnyToJpy);

  return {
    currentByCurrency,
    previousByCurrency,
    totalJpyMinor: currentTotalJpy,
    previousTotalJpyMinor: previousTotalJpy,
    delta30dJpyMinor:
      currentTotalJpy === null || previousTotalJpy === null
        ? null
        : currentTotalJpy - previousTotalJpy,
    accounts: accountRows.map((account) => {
      const jpyMinor = toJpyMinor(account.balanceMinor, account.currency, rateCnyToJpy);
      return {
        id: account.id,
        name: account.name,
        currency: account.currency,
        balanceMinor: account.balanceMinor,
        jpyMinor,
        percent:
          currentTotalJpy && jpyMinor !== null && currentTotalJpy > 0
            ? Math.max(0, (jpyMinor / currentTotalJpy) * 100)
            : 0,
      };
    }),
  };
}

async function getCreditCardOverview() {
  const cards = await listCreditCards();
  const statements = await Promise.all(
    cards.map(async (card) => {
      const [statement] = await listCardStatements(card, 1);
      return { card, statement };
    }),
  );

  return statements.map(({ card, statement }) => ({
    id: card.id,
    name: card.account.name,
    currency: card.account.currency,
    dueDate: statement?.dueDate ?? null,
    currentSpendMinor: statement?.totalAmountMinor ?? 0,
    pendingMinor: statement
      ? Math.max(0, statement.totalAmountMinor - statement.repaidAmountMinor)
      : 0,
    isOverdue: statement?.isOverdue ?? false,
    isPaid: statement?.isPaid ?? false,
  }));
}

async function getAvailableTransactionMonths(ownerUserId: string) {
  const rows = await db
    .select({ month: sql<string>`substr(${transactions.occurredOn}, 1, 7)` })
    .from(transactions)
    .where(eq(transactions.ownerUserId, ownerUserId))
    .groupBy(sql`substr(${transactions.occurredOn}, 1, 7)`)
    .orderBy(desc(sql`substr(${transactions.occurredOn}, 1, 7)`))
    .limit(12);

  return rows.map((row) => row.month);
}

async function getTransactionRowsBetween(start: string, end: string, ownerUserId: string) {
  return db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.ownerUserId, ownerUserId),
        gte(transactions.occurredOn, start),
        lt(transactions.occurredOn, end),
      ),
    );
}

function monthMetric(rows: Array<typeof transactions.$inferSelect>, month: string): MonthMetric {
  const metric: MonthMetric = {
    JPY: { incomeMinor: 0, expenseMinor: 0, balanceMinor: 0, expenseCount: 0 },
    CNY: { incomeMinor: 0, expenseMinor: 0, balanceMinor: 0, expenseCount: 0 },
  };
  for (const row of rows) {
    if (!row.occurredOn.startsWith(month)) continue;
    if (row.type === "income" && row.includeInCashflowStats) {
      metric[row.currency].incomeMinor += Math.abs(row.amountMinor);
    }
    if (row.type === "expense" && row.includeInExpenseStats) {
      metric[row.currency].expenseMinor += Math.abs(row.amountMinor);
      metric[row.currency].expenseCount += 1;
    }
  }
  metric.JPY.balanceMinor = metric.JPY.incomeMinor - metric.JPY.expenseMinor;
  metric.CNY.balanceMinor = metric.CNY.incomeMinor - metric.CNY.expenseMinor;
  return metric;
}

function averageMetric(metrics: CurrencyMonthMetric[]): CurrencyMonthMetric {
  return {
    incomeMinor: Math.round(metrics.reduce((sum, item) => sum + item.incomeMinor, 0) / 3),
    expenseMinor: Math.round(metrics.reduce((sum, item) => sum + item.expenseMinor, 0) / 3),
    balanceMinor: Math.round(metrics.reduce((sum, item) => sum + item.balanceMinor, 0) / 3),
    expenseCount: Math.round(metrics.reduce((sum, item) => sum + item.expenseCount, 0) / 3),
  };
}

function categoryRangeBounds(range: StatsRange, month: string) {
  const selected = dayjs(`${month}-01`);
  if (range === "month") {
    return {
      start: selected.format(ISO_DATE),
      end: selected.add(1, "month").format(ISO_DATE),
      label: selected.format("YYYY年M月"),
    };
  }
  if (range === "3m") {
    return {
      start: dayjs().startOf("month").subtract(2, "month").format(ISO_DATE),
      end: dayjs().add(1, "month").startOf("month").format(ISO_DATE),
      label: "近 3 月",
    };
  }
  if (range === "12m") {
    return {
      start: dayjs().startOf("month").subtract(11, "month").format(ISO_DATE),
      end: dayjs().add(1, "month").startOf("month").format(ISO_DATE),
      label: "近 12 月",
    };
  }
  return { start: undefined, end: undefined, label: "全部" };
}

function totalsByCurrency(
  rows: Array<{ currency: Currency; amountMinor: number }>,
): Record<Currency, number> {
  return rows.reduce<Record<Currency, number>>(
    (totals, row) => {
      totals[row.currency] += row.amountMinor;
      return totals;
    },
    { JPY: 0, CNY: 0 },
  );
}

function totalAsJpy(totals: Record<Currency, number>, rateCnyToJpy: number | null): number | null {
  if (rateCnyToJpy === null && totals.CNY !== 0) return null;
  return (
    totals.JPY +
    convertToCurrency({ amountMinor: totals.CNY, currency: "CNY" }, "JPY", rateCnyToJpy ?? 0)
  );
}

function toJpyMinor(
  amountMinor: number,
  currency: Currency,
  rateCnyToJpy: number | null,
): number | null {
  if (currency === "JPY") return amountMinor;
  if (rateCnyToJpy === null) return null;
  return convertToCurrency({ amountMinor, currency }, "JPY", rateCnyToJpy);
}

function toDomainTransaction(row: typeof transactions.$inferSelect): Transaction {
  return {
    id: row.id,
    occurredOn: row.occurredOn,
    postedOn: row.postedOn ?? undefined,
    type: row.type,
    money: { amountMinor: row.amountMinor, currency: row.currency },
    categoryId: row.categoryId ?? undefined,
    sourceAccountId: row.sourceAccountId ?? undefined,
    targetAccountId: row.targetAccountId ?? undefined,
    paymentMethodId: row.paymentMethodId ?? undefined,
    note: row.note ?? undefined,
  };
}

function validMonthKey(value: string | undefined): string | undefined {
  return value && /^\d{4}-\d{2}$/.test(value) ? value : undefined;
}

export function formatJpy(amountMinor: number | null): string {
  if (amountMinor === null) return "缺少汇率";
  return formatMoney({ amountMinor, currency: "JPY" });
}
