import type { Currency } from "@/domain/finance";
import type { HydratedCreditCard, StatementSummary } from "./data";

export type CardOverview = {
  card: HydratedCreditCard;
  statements: StatementSummary[];
  currentStatement: StatementSummary | null;
  /** 已出账、未还清的账单（最紧急的排最前） */
  dueStatements: StatementSummary[];
  /** 已出账未还清的差额合计 */
  dueRemainingMinor: number;
  overdueCount: number;
};

export function buildCardOverview(
  card: HydratedCreditCard,
  statements: StatementSummary[],
): CardOverview {
  const currentStatement = statements.find((statement) => statement.isCurrent) ?? null;
  // 当期还在累积，不算「要还的钱」；只看已出账且没还清的期。
  const dueStatements = statements
    .filter(
      (statement) => !statement.isCurrent && !statement.isPaid && statement.totalAmountMinor > 0,
    )
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));

  return {
    card,
    statements,
    currentStatement,
    dueStatements,
    dueRemainingMinor: dueStatements.reduce(
      (sum, statement) =>
        sum + Math.max(0, statement.totalAmountMinor - statement.repaidAmountMinor),
      0,
    ),
    overdueCount: dueStatements.filter((statement) => statement.isOverdue).length,
  };
}

export type CurrencyTotals = {
  currency: Currency;
  cardCount: number;
  currentSpendMinor: number;
  dueRemainingMinor: number;
  overdueCount: number;
};

/** 卡片按币种汇总，JPY / CNY 不折算混算。 */
export function sumByCurrency(overviews: CardOverview[]): CurrencyTotals[] {
  const totals = new Map<Currency, CurrencyTotals>();

  for (const overview of overviews) {
    const currency = overview.card.account.currency;
    const entry = totals.get(currency) ?? {
      currency,
      cardCount: 0,
      currentSpendMinor: 0,
      dueRemainingMinor: 0,
      overdueCount: 0,
    };
    entry.cardCount += 1;
    entry.currentSpendMinor += overview.currentStatement?.totalAmountMinor ?? 0;
    entry.dueRemainingMinor += overview.dueRemainingMinor;
    entry.overdueCount += overview.overdueCount;
    totals.set(currency, entry);
  }

  return [...totals.values()];
}
