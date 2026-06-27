import { and, eq, gte, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { accounts, categories, transactions } from "@/db/schema";
import { getEffectiveRecurringDate } from "@/domain/date-shift";
import { convertToCurrency, type Currency, type TransactionType } from "@/domain/finance";
import { buildCategoryOptions } from "@/features/categories/data";
import { listPendingCardRepayments } from "@/features/credit-cards/data";
import { getExchangeRate } from "@/features/exchange-rates/data";
import { listPendingRecurringItems } from "@/features/recurring/data";
import { countPendingRefunds } from "@/features/refunds/data";
import { getCurrentUserId } from "@/lib/auth";
import { todayIsoDate } from "@/lib/dates";

function monthBounds(now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));

  return {
    start: start.toISOString().slice(0, 10),
    next: next.toISOString().slice(0, 10),
  };
}

export type DashboardSummary = {
  income: Record<Currency, number>;
  expense: Record<Currency, number>;
  assets: Record<Currency, number>;
  netWorth: {
    baseCurrency: Currency;
    amountMinor: number;
    rateCnyToJpy: number | null;
  };
};

export type MonthlyExpenseRankingItem = {
  id: string;
  label: string;
  amountMinor: number;
};

export type MonthlyExpenseRanking = Record<Currency, MonthlyExpenseRankingItem[]>;

export type MonthlyDailyFlow = {
  /** 当月天数 */
  daysInMonth: number;
  /** 今天是几号（1-based），用于高亮当天柱子 */
  today: number;
  /** 每日支出，index 0 = 1 号；按币种分开 */
  expense: Record<Currency, number[]>;
  /** 每日收入，index 0 = 1 号；按币种分开 */
  income: Record<Currency, number[]>;
};

/** 首页每日收支柱状图用：按天聚合当月收入 / 支出，日元、人民币分开。 */
export async function getMonthlyDailyFlow(todayIso: string = todayIsoDate()): Promise<MonthlyDailyFlow> {
  const ownerUserId = await getCurrentUserId();
  const [year, month] = todayIso.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const today = Number(todayIso.slice(8, 10));
  const pad = (n: number) => String(n).padStart(2, "0");
  const start = `${year}-${pad(month)}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`;

  const [incomeRows, expenseRows] = await Promise.all([
    db
      .select({
        day: transactions.occurredOn,
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "income"),
          eq(transactions.ownerUserId, ownerUserId),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.occurredOn, transactions.currency),
    db
      .select({
        day: transactions.occurredOn,
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.includeInExpenseStats, true),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.occurredOn, transactions.currency),
  ]);

  const emptySeries = (): Record<Currency, number[]> => ({
    JPY: new Array(daysInMonth).fill(0),
    CNY: new Array(daysInMonth).fill(0),
  });
  const income = emptySeries();
  const expense = emptySeries();

  const fill = (target: Record<Currency, number[]>, rows: typeof incomeRows) => {
    for (const row of rows) {
      const dayOfMonth = Number(row.day.slice(8, 10));
      if (dayOfMonth >= 1 && dayOfMonth <= daysInMonth) {
        target[row.currency][dayOfMonth - 1] = row.totalMinor;
      }
    }
  };
  fill(income, incomeRows);
  fill(expense, expenseRows);

  return { daysInMonth, today, income, expense };
}

export type DashboardTodoData = {
  recurring: Array<{
    id: string;
    name: string;
    type: TransactionType;
    /** 不定额周期项为 null */
    amountMinor: number | null;
    currency: Currency;
    /** 调整后的实际生效日 */
    date: string;
  }>;
  cardRepayments: Array<{
    cardId: string;
    cardName: string;
    remainingMinor: number;
    currency: Currency;
    dueDate: string;
  }>;
  refundCount: number;
  totalCount: number;
};

/** 首页「待办」用：把待确认周期项、待还信用卡、待退款聚合成可直接渲染的简要信息。 */
export async function getDashboardTodos(): Promise<DashboardTodoData> {
  const [recurringItems, cardRepayments, refundCount] = await Promise.all([
    listPendingRecurringItems(),
    listPendingCardRepayments(),
    countPendingRefunds(),
  ]);

  const recurring = recurringItems.map((item) => ({
    id: item.id,
    name: item.name,
    type: item.type,
    amountMinor: item.amountMinor,
    currency: item.currency,
    date: getEffectiveRecurringDate(item),
  }));

  const cards = cardRepayments.map((c) => ({
    cardId: c.cardId,
    cardName: c.cardName,
    remainingMinor: c.remainingMinor,
    currency: c.currency,
    dueDate: c.dueDate,
  }));

  return {
    recurring,
    cardRepayments: cards,
    refundCount,
    totalCount: recurring.length + cards.length + refundCount,
  };
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const ownerUserId = await getCurrentUserId();
  const { start, next } = monthBounds();

  const [incomeRows, expenseRows, assetRows, rateCnyToJpy] = await Promise.all([
    db
      .select({
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "income"),
          eq(transactions.ownerUserId, ownerUserId),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.currency),
    db
      .select({
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.includeInExpenseStats, true),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.currency),
    db
      .select({
        currency: accounts.currency,
        totalMinor: sql<number>`coalesce(sum(${accounts.balanceMinor}), 0)`,
      })
      .from(accounts)
      .where(and(eq(accounts.includeInNetWorth, true), eq(accounts.ownerUserId, ownerUserId)))
      .groupBy(accounts.currency),
    getExchangeRate("CNY", "JPY"),
  ]);

  const assets = totalsByCurrency(assetRows);
  const cnyAsJpyMinor =
    rateCnyToJpy === null
      ? 0
      : convertToCurrency({ amountMinor: assets.CNY, currency: "CNY" }, "JPY", rateCnyToJpy);

  return {
    income: totalsByCurrency(incomeRows),
    expense: totalsByCurrency(expenseRows),
    assets,
    netWorth: {
      baseCurrency: "JPY",
      amountMinor: assets.JPY + cnyAsJpyMinor,
      rateCnyToJpy,
    },
  };
}

export async function getMonthlyExpenseRanking(): Promise<MonthlyExpenseRanking> {
  const ownerUserId = await getCurrentUserId();
  const { start, next } = monthBounds();

  const [transactionRows, categoryRows] = await Promise.all([
    db
      .select({
        currency: transactions.currency,
        categoryId: transactions.categoryId,
        totalMinor: sql<number>`coalesce(sum(abs(${transactions.amountMinor})), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.includeInExpenseStats, true),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.currency, transactions.categoryId),
    db.select().from(categories),
  ]);

  const categoryOptions = buildCategoryOptions(categoryRows);
  const labelById = new Map(categoryOptions.map((category) => [category.id, category.label]));
  const totals = new Map<string, MonthlyExpenseRankingItem>();

  for (const row of transactionRows) {
    const categoryId = row.categoryId ?? "uncategorized";
    const key = `${row.currency}:${categoryId}`;
    const current = totals.get(key) ?? {
      id: categoryId,
      label: row.categoryId ? (labelById.get(row.categoryId) ?? "未分类") : "未分类",
      amountMinor: row.totalMinor,
    };
    totals.set(key, current);
  }

  return {
    JPY: sortRankingItems([...totals.entries()], "JPY"),
    CNY: sortRankingItems([...totals.entries()], "CNY"),
  };
}

function totalsByCurrency(
  rows: Array<{ currency: Currency; totalMinor: number }>,
): Record<Currency, number> {
  return {
    JPY: rows.find((row) => row.currency === "JPY")?.totalMinor ?? 0,
    CNY: rows.find((row) => row.currency === "CNY")?.totalMinor ?? 0,
  };
}

function sortRankingItems(
  entries: Array<[string, MonthlyExpenseRankingItem]>,
  currency: Currency,
): MonthlyExpenseRankingItem[] {
  return entries
    .filter(([key]) => key.startsWith(`${currency}:`))
    .map(([, item]) => item)
    .sort((a, b) => b.amountMinor - a.amountMinor);
}

export type PriorMonthTotals = {
  income: Record<Currency, number>;
  expense: Record<Currency, number>;
};

export async function getPriorMonthTotals(now = new Date()): Promise<PriorMonthTotals> {
  const ownerUserId = await getCurrentUserId();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
    .toISOString()
    .slice(0, 10);
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);

  const [incomeRows, expenseRows] = await Promise.all([
    db
      .select({
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "income"),
          eq(transactions.ownerUserId, ownerUserId),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.currency),
    db
      .select({
        currency: transactions.currency,
        totalMinor: sql<number>`coalesce(sum(${transactions.amountMinor}), 0)`,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.type, "expense"),
          eq(transactions.ownerUserId, ownerUserId),
          eq(transactions.includeInExpenseStats, true),
          gte(transactions.occurredOn, start),
          lt(transactions.occurredOn, next),
        ),
      )
      .groupBy(transactions.currency),
  ]);

  return {
    income: totalsByCurrency(incomeRows),
    expense: totalsByCurrency(expenseRows),
  };
}
