import Link from "next/link";
import { ChevronRightIcon, LayersIcon, ReceiptIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { transactionTypeLabels } from "@/domain/finance";
import { CategoryIcon } from "@/features/categories/category-icon-label";
import { MoveStatementTransaction } from "./move-statement-transaction";
import type { StatementSummary } from "./data";

type Props = {
  statement: StatementSummary;
  currency: "JPY" | "CNY";
  /** 表头 label，例如「本期消费明细」「该期消费明细」。传 null 不渲染表头。 */
  label?: string | null;
  /**
   * 传入则在每笔普通消费行尾渲染「移到上一期 / 下一期」按钮。
   * 只在单期账单明细页用；卡总览页不传，保持只读。
   */
  moveControl?: {
    cardId: string;
    prevPeriodEnd: string;
    nextPeriodEnd: string;
  };
};

export function StatementTransactionList({
  statement,
  currency,
  label = "消费明细",
  moveControl,
}: Props) {
  type Row = {
    key: string;
    date: string;
    node: React.ReactNode;
  };

  const rows: Row[] = [];

  for (const tx of statement.transactions) {
    rows.push({
      key: `tx-${tx.id}`,
      date: tx.occurredOn,
      node: (
        <li key={`tx-${tx.id}`} className="flex items-center pr-2">
          <Link
            href={`/transactions/${tx.id}`}
            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
          >
            <CategoryIcon
              iconKey={tx.categoryIconKey ?? "other"}
              className="size-8 rounded-md"
              iconClassName="size-4"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {tx.categoryName ?? transactionTypeLabels[tx.type]}
                {tx.note ? (
                  <span className="font-normal text-muted-foreground"> · {tx.note}</span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">{tx.occurredOn}</p>
            </div>
            <span className="shrink-0 font-semibold tabular-nums text-expense">
              <MoneyText amountMinor={tx.amountMinor} currency={currency} />
            </span>
            {moveControl ? null : (
              <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/60" />
            )}
          </Link>
          {moveControl ? (
            <MoveStatementTransaction
              id={tx.id}
              cardId={moveControl.cardId}
              fromPeriodEnd={statement.periodEnd}
              prevPeriodEnd={moveControl.prevPeriodEnd}
              nextPeriodEnd={moveControl.nextPeriodEnd}
              className="ml-1"
            />
          ) : null}
        </li>
      ),
    });
  }

  for (const entry of statement.installmentEntries) {
    rows.push({
      key: `inst-${entry.planId}-${entry.periodIndex}`,
      date: entry.dueDate,
      node: (
        <li key={`inst-${entry.planId}-${entry.periodIndex}`}>
          <Link
            href={`/installments/${entry.planId}`}
            className="flex items-center gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/50"
          >
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
              <LayersIcon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                分期 {entry.periodIndex}/{entry.totalPeriods}
                {entry.note ? (
                  <span className="font-normal text-muted-foreground"> · {entry.note}</span>
                ) : null}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">{entry.dueDate}</p>
            </div>
            <span className="shrink-0 font-semibold tabular-nums text-expense">
              <MoneyText amountMinor={entry.amountMinor} currency={currency} />
            </span>
            <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground/60" />
          </Link>
        </li>
      ),
    });
  }

  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  if (rows.length === 0) return null;

  return (
    <div className="space-y-2">
      {label ? (
        <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <ReceiptIcon className="size-3.5" />
          {label}
        </div>
      ) : null}
      <ul className="divide-y divide-border rounded-md border border-border">
        {rows.map((row) => row.node)}
      </ul>
    </div>
  );
}
