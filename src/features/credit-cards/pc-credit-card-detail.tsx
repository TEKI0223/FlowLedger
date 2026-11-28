import Link from "next/link";
import { CalendarIcon, CreditCardIcon, ReceiptIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getNextStatementPeriodEnd,
  getPreviousStatementPeriodEnd,
  paymentMonthOffsetLabels,
  type CreditCardConfig,
  type CycleBoundary,
  type PaymentMonthOffset,
} from "@/domain/credit-card";
import type { Currency } from "@/domain/finance";
import { formatAccountName } from "@/features/accounts/labels";
import type { TransactionLookups } from "@/features/lookups/data";
import { cn } from "@/lib/utils";
import type { HydratedCreditCard, StatementSummary } from "./data";
import { DeleteCreditCardButton } from "./delete-credit-card-button";
import { EditCreditCardDialog, RepayStatementDialog } from "./pc-credit-card-dialogs";
import type { CardOverview } from "./pc-overview";
import { StatementTransactionList } from "./statement-transaction-list";

type RepaymentAccountOption = {
  id: string;
  name: string;
  lastDigits: string | null;
  currency: Currency;
};

/** 算出某一期的「移到上一期 / 下一期」控件所需的相邻 periodEnd。 */
function statementMoveControl(card: HydratedCreditCard, periodEnd: string) {
  const config: CreditCardConfig = {
    closingDay: card.closingDay,
    paymentDay: card.paymentDay,
    paymentMonthOffset: card.paymentMonthOffset as PaymentMonthOffset,
    cycleBoundary: card.cycleBoundary as CycleBoundary,
  };
  return {
    cardId: card.id,
    prevPeriodEnd: getPreviousStatementPeriodEnd(periodEnd, config),
    nextPeriodEnd: getNextStatementPeriodEnd(periodEnd, config),
  };
}

export function PCCreditCardDetail({
  overview,
  selectedStatement,
  repaymentAccounts,
  lookups,
  returnTo,
}: {
  overview: CardOverview;
  /** 表格里被点开的那一期，展开完整消费明细 */
  selectedStatement: StatementSummary | null;
  repaymentAccounts: RepaymentAccountOption[];
  lookups: TransactionLookups;
  returnTo: string;
}) {
  const { card, statements, currentStatement, dueStatements } = overview;
  const currency = card.account.currency;
  const cardName = formatAccountName(card.account);
  const history = statements.filter((statement) => !statement.isCurrent);

  return (
    <div className="grid min-w-0 gap-5">
      <Card className="rounded-lg">
        <CardHeader className="border-b border-border">
          <CardTitle className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <span className="flex min-w-0 items-center gap-2">
              <CreditCardIcon className="size-5 shrink-0 text-muted-foreground" />
              <span className="truncate">{cardName}</span>
              <span className="shrink-0 text-xs font-normal text-muted-foreground">{currency}</span>
              {!card.enabled ? (
                <Badge variant="outline" className="shrink-0 text-xs font-normal">
                  停用
                </Badge>
              ) : null}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              {dueStatements[0] ? (
                <RepayStatementDialog
                  cardName={cardName}
                  cardAccountId={card.accountId}
                  repaymentAccountId={card.repaymentAccountId}
                  currency={currency}
                  statement={{
                    periodStart: dueStatements[0].periodStart,
                    periodEnd: dueStatements[0].periodEnd,
                    dueDate: dueStatements[0].dueDate,
                    remainingMinor: Math.max(
                      0,
                      dueStatements[0].totalAmountMinor - dueStatements[0].repaidAmountMinor,
                    ),
                  }}
                  lookups={lookups}
                  returnTo={returnTo}
                />
              ) : null}
              <EditCreditCardDialog
                cardId={card.id}
                cardName={cardName}
                repaymentAccounts={repaymentAccounts}
                defaults={{
                  name: card.account.name,
                  lastDigits: card.account.lastDigits,
                  currency,
                  balanceMinor: card.account.balanceMinor,
                  closingDay: card.closingDay,
                  paymentDay: card.paymentDay,
                  paymentMonthOffset: card.paymentMonthOffset as PaymentMonthOffset,
                  cycleBoundary: card.cycleBoundary as CycleBoundary,
                  repaymentAccountId: card.repaymentAccountId,
                  enabled: card.enabled,
                  note: card.account.note,
                }}
                returnTo={returnTo}
              />
              <DeleteCreditCardButton id={card.id} name={cardName} returnTo="/credit-cards" />
            </span>
          </CardTitle>
          <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted-foreground">
            <span className="rounded-md border border-border px-2 py-1">
              账单日每月 {card.closingDay} 号
              {card.cycleBoundary === "inclusive" ? "（含当天）" : "（不含当天）"}
            </span>
            <span className="rounded-md border border-border px-2 py-1">
              扣款日每月 {card.paymentDay} 号 ·{" "}
              {paymentMonthOffsetLabels[card.paymentMonthOffset as PaymentMonthOffset]}
            </span>
            <span className="rounded-md border border-border px-2 py-1">
              还款账户：
              {card.repaymentAccount ? formatAccountName(card.repaymentAccount) : "未设置"}
            </span>
            <span className="rounded-md border border-border px-2 py-1">
              账户余额 <MoneyText amountMinor={card.account.balanceMinor} currency={currency} />
            </span>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-3">
          <DetailMetric
            label="当期累积"
            value={
              <MoneyText
                amountMinor={currentStatement?.totalAmountMinor ?? 0}
                currency={currency}
                showCurrencyCode={false}
              />
            }
            note={
              currentStatement
                ? `${currentStatement.periodStart} ~ ${currentStatement.periodEnd} · 预计扣款 ${currentStatement.dueDate}`
                : "暂无当期账单"
            }
          />
          <DetailMetric
            label="待还合计"
            value={
              <MoneyText
                amountMinor={overview.dueRemainingMinor}
                currency={currency}
                showCurrencyCode={false}
              />
            }
            note={`${dueStatements.length} 期未还清${overview.overdueCount > 0 ? ` · ${overview.overdueCount} 期逾期` : ""}`}
            tone={
              overview.overdueCount > 0
                ? "text-expense"
                : overview.dueRemainingMinor > 0
                  ? "text-adjustment"
                  : undefined
            }
          />
          <DetailMetric
            label="最近扣款日"
            value={dueStatements[0]?.dueDate ?? currentStatement?.dueDate ?? "—"}
            note={dueStatements[0] ? "已出账，待还款" : "当期尚未出账"}
          />
        </CardContent>
      </Card>

      {dueStatements.length > 0 ? (
        <section className="grid gap-3">
          <h2 className="text-sm font-medium">待还款</h2>
          {dueStatements.map((statement) => (
            <DueStatementCard
              key={statement.periodEnd}
              card={card}
              cardName={cardName}
              statement={statement}
              lookups={lookups}
              returnTo={returnTo}
            />
          ))}
        </section>
      ) : history.length > 0 ? (
        <p className="rounded-lg border border-income/30 bg-income/5 px-3 py-2.5 text-sm text-muted-foreground">
          暂无待还账单。
        </p>
      ) : null}

      <StatementHistoryTable
        card={card}
        cardName={cardName}
        statements={statements}
        selectedPeriodEnd={selectedStatement?.periodEnd ?? null}
        lookups={lookups}
        returnTo={returnTo}
      />

      {selectedStatement ? (
        <Card className="rounded-lg">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex flex-col gap-2 text-base md:flex-row md:items-center md:justify-between">
              <span className="flex items-center gap-2">
                <ReceiptIcon className="size-4 text-muted-foreground" />
                {selectedStatement.periodStart} ~ {selectedStatement.periodEnd} 消费明细
              </span>
              <Link
                href={`/credit-cards/${card.id}/statements/${selectedStatement.periodEnd}`}
                className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-xs")}
              >
                完整账单页 →
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {selectedStatement.transactions.length === 0 &&
            selectedStatement.installmentEntries.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">这一期没有消费记录。</p>
            ) : (
              <StatementTransactionList
                statement={selectedStatement}
                currency={currency}
                label={null}
                moveControl={statementMoveControl(card, selectedStatement.periodEnd)}
              />
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function DueStatementCard({
  card,
  cardName,
  statement,
  lookups,
  returnTo,
}: {
  card: HydratedCreditCard;
  cardName: string;
  statement: StatementSummary;
  lookups: TransactionLookups;
  returnTo: string;
}) {
  const currency = card.account.currency;
  const remaining = Math.max(0, statement.totalAmountMinor - statement.repaidAmountMinor);

  return (
    <Card className={cn("rounded-lg", statement.isOverdue && "border-expense/40 bg-expense/5")}>
      <CardHeader>
        <CardTitle className="flex flex-col gap-2 text-base md:flex-row md:items-center md:justify-between">
          <span className="flex flex-wrap items-center gap-2">
            {statement.isOverdue ? "逾期未还款" : "待还款"}
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-normal",
                statement.isOverdue ? "border-expense/30 text-expense" : "text-muted-foreground",
              )}
            >
              {statement.periodStart} ~ {statement.periodEnd}
            </Badge>
            <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
              <CalendarIcon className="size-3" />
              扣款日 {statement.dueDate}
            </span>
          </span>
          <RepayStatementDialog
            cardName={cardName}
            cardAccountId={card.accountId}
            repaymentAccountId={card.repaymentAccountId}
            currency={currency}
            statement={{
              periodStart: statement.periodStart,
              periodEnd: statement.periodEnd,
              dueDate: statement.dueDate,
              remainingMinor: remaining,
            }}
            lookups={lookups}
            returnTo={returnTo}
            variant="outline"
          />
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-3">
        <DetailMetric
          label="本期消费"
          value={
            <MoneyText
              amountMinor={statement.totalAmountMinor}
              currency={currency}
              showCurrencyCode={false}
            />
          }
          note={`${statement.transactions.length + statement.installmentEntries.length} 笔${
            statement.installmentEntries.length > 0
              ? ` · 含 ${statement.installmentEntries.length} 笔分期`
              : ""
          }`}
          tone="text-expense"
        />
        <DetailMetric
          label="已还款"
          value={
            <MoneyText
              amountMinor={statement.repaidAmountMinor}
              currency={currency}
              showCurrencyCode={false}
            />
          }
          note={`${statement.repaymentTransactions.length} 笔`}
          tone="text-income"
        />
        <DetailMetric
          label="待还款"
          value={<MoneyText amountMinor={remaining} currency={currency} showCurrencyCode={false} />}
          tone={remaining > 0 ? "text-adjustment" : undefined}
        />
      </CardContent>
    </Card>
  );
}

function StatementHistoryTable({
  card,
  cardName,
  statements,
  selectedPeriodEnd,
  lookups,
  returnTo,
}: {
  card: HydratedCreditCard;
  cardName: string;
  statements: StatementSummary[];
  selectedPeriodEnd: string | null;
  lookups: TransactionLookups;
  returnTo: string;
}) {
  const currency = card.account.currency;

  return (
    <Card className="rounded-lg">
      <CardHeader className="border-b border-border">
        <CardTitle className="text-base">
          账单历史
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            点某一期展开消费明细
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {statements.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">还没有账单记录。</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-muted/70 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    账单周期
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    扣款日
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    消费
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    已还
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    差额
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    笔数
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    状态
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    操作
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {statements.map((statement) => {
                  const remaining = Math.max(
                    0,
                    statement.totalAmountMinor - statement.repaidAmountMinor,
                  );
                  const selected = statement.periodEnd === selectedPeriodEnd;
                  const entryCount =
                    statement.transactions.length + statement.installmentEntries.length;

                  return (
                    <tr
                      key={statement.periodEnd}
                      className={cn(
                        "transition-colors hover:bg-muted/40",
                        selected && "bg-muted/60",
                      )}
                    >
                      <th scope="row" className="px-4 py-2.5 text-left font-normal">
                        <Link
                          href={`/credit-cards?card=${card.id}&statement=${statement.periodEnd}`}
                          className="font-medium tabular-nums underline-offset-4 hover:underline"
                        >
                          {statement.periodStart} ~ {statement.periodEnd}
                        </Link>
                      </th>
                      <td className="whitespace-nowrap px-4 py-2.5 tabular-nums text-muted-foreground">
                        {statement.dueDate}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums text-expense">
                        <MoneyText
                          amountMinor={statement.totalAmountMinor}
                          currency={currency}
                          showCurrencyCode={false}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-income">
                        <MoneyText
                          amountMinor={statement.repaidAmountMinor}
                          currency={currency}
                          showCurrencyCode={false}
                        />
                      </td>
                      <td
                        className={cn(
                          "whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums",
                          remaining > 0 ? "text-adjustment" : "text-muted-foreground",
                        )}
                      >
                        <MoneyText
                          amountMinor={remaining}
                          currency={currency}
                          showCurrencyCode={false}
                        />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-muted-foreground">
                        {entryCount}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <StatementStatusBadge statement={statement} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right">
                        {statement.isCurrent || remaining === 0 ? (
                          <Link
                            href={`/credit-cards/${card.id}/statements/${statement.periodEnd}`}
                            className={cn(
                              buttonVariants({ variant: "ghost", size: "sm" }),
                              "h-8 text-xs",
                            )}
                          >
                            完整账单
                          </Link>
                        ) : (
                          <RepayStatementDialog
                            cardName={cardName}
                            cardAccountId={card.accountId}
                            repaymentAccountId={card.repaymentAccountId}
                            currency={currency}
                            statement={{
                              periodStart: statement.periodStart,
                              periodEnd: statement.periodEnd,
                              dueDate: statement.dueDate,
                              remainingMinor: remaining,
                            }}
                            lookups={lookups}
                            returnTo={returnTo}
                            variant="outline"
                            label="还款"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function StatementStatusBadge({ statement }: { statement: StatementSummary }) {
  if (statement.isCurrent) {
    return (
      <Badge variant="secondary" className="text-xs font-normal">
        累积中
      </Badge>
    );
  }
  if (statement.isPaid) {
    return (
      <Badge variant="outline" className="border-income/30 text-xs font-normal text-income">
        已还款
      </Badge>
    );
  }
  if (statement.isOverdue) {
    return (
      <Badge variant="outline" className="border-expense/30 text-xs font-normal text-expense">
        逾期未还
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="text-xs font-normal">
      待还款
    </Badge>
  );
}

function DetailMetric({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  note?: string;
  tone?: string;
}) {
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</p>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}
