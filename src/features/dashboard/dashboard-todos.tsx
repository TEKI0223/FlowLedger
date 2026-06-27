"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { BellIcon, ChevronRightIcon, CreditCardIcon, ReceiptIcon, RepeatIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Card, CardContent } from "@/components/ui/card";
import { transactionTypeLabels } from "@/domain/finance";
import { todayIsoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { DashboardTodoData } from "./data";

type DashboardTodosProps = {
  todos: DashboardTodoData;
};

const MAX_PER_GROUP = 4;

export function DashboardTodos({ todos }: DashboardTodosProps) {
  const hasTodos = todos.totalCount > 0;
  const today = todayIsoDate();

  return (
    <section aria-label="待办">
      <Card size="sm">
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <BellIcon className="size-4 text-muted-foreground" />
              待办
            </span>
            <span className="text-xs text-muted-foreground">
              {hasTodos ? `${todos.totalCount} 项` : "无待办"}
            </span>
          </div>

          {hasTodos ? (
            <div className="grid gap-2">
              {todos.cardRepayments.length > 0 ? (
                <TodoGroup
                  icon={CreditCardIcon}
                  label="信用卡还款"
                  count={todos.cardRepayments.length}
                  href="/credit-cards"
                  tone="text-expense"
                >
                  {todos.cardRepayments.slice(0, MAX_PER_GROUP).map((c) => (
                    <TodoItemRow
                      key={`${c.cardId}-${c.dueDate}`}
                      href={`/credit-cards/${c.cardId}`}
                      title={c.cardName}
                      meta={
                        <>
                          待还{" "}
                          <MoneyText
                            amountMinor={c.remainingMinor}
                            currency={c.currency}
                            showCurrencyCode={false}
                          />{" "}
                          · {fmtDate(c.dueDate, today)}到期
                        </>
                      }
                    />
                  ))}
                </TodoGroup>
              ) : null}

              {todos.recurring.length > 0 ? (
                <TodoGroup
                  icon={RepeatIcon}
                  label="周期项"
                  count={todos.recurring.length}
                  href="/recurring/pending"
                  tone="text-adjustment"
                >
                  {todos.recurring.slice(0, MAX_PER_GROUP).map((r) => (
                    <TodoItemRow
                      key={r.id}
                      href="/recurring/pending"
                      title={r.name}
                      meta={
                        <>
                          {transactionTypeLabels[r.type]}{" "}
                          {r.amountMinor === null ? (
                            "金额待定"
                          ) : (
                            <MoneyText
                              amountMinor={r.amountMinor}
                              currency={r.currency}
                              showCurrencyCode={false}
                            />
                          )}{" "}
                          · {fmtDate(r.date, today)}
                        </>
                      }
                    />
                  ))}
                </TodoGroup>
              ) : null}

              {todos.refundCount > 0 ? (
                <TodoGroup
                  icon={ReceiptIcon}
                  label="退款"
                  count={todos.refundCount}
                  href="/refunds"
                  tone="text-transfer"
                >
                  <TodoItemRow href="/refunds" title="待到账退款" meta={<>{todos.refundCount} 笔</>} />
                </TodoGroup>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

function TodoGroup({
  icon: Icon,
  label,
  count,
  href,
  tone,
  children,
}: {
  icon: typeof RepeatIcon;
  label: string;
  count: number;
  href: string;
  tone: string;
  children: ReactNode;
}) {
  const more = Math.max(0, count - MAX_PER_GROUP);

  return (
    <div className="rounded-lg border border-border p-2">
      <Link
        href={href}
        className="mb-1 flex items-center justify-between gap-2 px-1 py-0.5 text-xs font-semibold"
      >
        <span className={cn("inline-flex items-center gap-1.5", tone)}>
          <Icon className="size-4" />
          {label}
          <span className="font-normal text-muted-foreground">· {count}</span>
        </span>
        <ChevronRightIcon className="size-3.5 text-muted-foreground" />
      </Link>
      <div className="space-y-0.5">{children}</div>
      {more > 0 ? (
        <Link
          href={href}
          className="mt-1 block px-2 text-xs text-muted-foreground hover:text-foreground"
        >
          查看全部 {count} 项 →
        </Link>
      ) : null}
    </div>
  );
}

function TodoItemRow({ href, title, meta }: { href: string; title: string; meta: ReactNode }) {
  return (
    <Link
      href={href}
      className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/60"
    >
      <span className="min-w-0 truncate">{title}</span>
      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{meta}</span>
    </Link>
  );
}

/** ISO 日期 → 今天 / M/D */
function fmtDate(iso: string, today: string): string {
  if (iso === today) return "今天";
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
}
