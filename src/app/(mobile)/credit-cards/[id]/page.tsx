import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarIcon, ChevronRightIcon, CreditCardIcon, PencilIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";
import { Separator } from "@/components/ui/separator";
import {
  getNextStatementPeriodEnd,
  getPreviousStatementPeriodEnd,
  type CreditCardConfig,
  type CycleBoundary,
  type PaymentMonthOffset,
} from "@/domain/credit-card";
import { formatAccountName } from "@/features/accounts/labels";
import {
  getCreditCard,
  listCardStatements,
  type HydratedCreditCard,
  type StatementSummary,
} from "@/features/credit-cards/data";
import { DeleteCreditCardButton } from "@/features/credit-cards/delete-credit-card-button";
import { StatementTransactionList } from "@/features/credit-cards/statement-transaction-list";
import { cn } from "@/lib/utils";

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

export const dynamic = "force-dynamic";

type CreditCardDetailProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{ error?: string; count?: string }>;
};

// 历史账单默认展开最近一年（当期 + 11 期），不再藏在「查看更早」后面。
const DEFAULT_COUNT = 12;
const COUNT_STEP = 12;
const MAX_COUNT = 60;

export default async function CreditCardDetailPage({
  params,
  searchParams,
}: CreditCardDetailProps) {
  const [{ id }, { error, count: countParam }] = await Promise.all([params, searchParams]);
  const card = await getCreditCard(id);

  if (!card) {
    notFound();
  }

  // ?count=N 时往前多拉几期；默认 12。过滤掉金额为 0 的幻影期。
  const requested = Number(countParam) || DEFAULT_COUNT;
  const count = Math.min(Math.max(requested, DEFAULT_COUNT), MAX_COUNT);
  const statements = await listCardStatements(card, count);
  const current = statements.find((s) => s.isCurrent);
  const historical = statements.filter((s) => !s.isCurrent);
  // 已出账、未还清 → 这才是「这个月要还的账单」，作为页面重心。
  // 最紧急（扣款日最早 / 已逾期）排最前。
  const dueStatements = historical
    .filter((s) => !s.isPaid)
    .sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
  // 已还清的历史折叠起来，点击再看。
  const paidHistorical = historical.filter((s) => s.isPaid);

  // 取回的（过滤后）期数填满了请求窗口，说明窗口外可能还有更早的账单。
  const maybeMore = statements.length >= count && count < MAX_COUNT;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 md:px-6 md:pt-6">
      <header className="space-y-3 pb-5">
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight md:text-3xl">
            <CreditCardIcon className="size-6 text-muted-foreground" />
            {formatAccountName(card.account)}
          </h1>
          <div className="flex items-center gap-2">
            <Link
              href={`/credit-cards/${card.id}/edit`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-8 text-xs")}
            >
              <PencilIcon className="size-3.5" />
              编辑
            </Link>
            <DeleteCreditCardButton id={card.id} name={formatAccountName(card.account)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          <span className="rounded-md border border-border px-2 py-1">
            账单日每月 {card.closingDay} 号
            {card.cycleBoundary === "inclusive" ? "（含当天）" : "（不含当天）"}
          </span>
          <span className="rounded-md border border-border px-2 py-1">
            扣款日每月 {card.paymentDay} 号
          </span>
          <span className="rounded-md border border-border px-2 py-1">
            还款账户：
            {card.repaymentAccount ? formatAccountName(card.repaymentAccount) : "未设置"}
          </span>
          {!card.enabled ? (
            <Badge variant="outline" className="text-xs">
              停用
            </Badge>
          ) : null}
        </div>
      </header>

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      {/* 重心：待还款（已出账、未还清）。最紧急的排最上面，醒目大卡。 */}
      {dueStatements.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">待还款</h2>
          {dueStatements.map((statement) => (
            <PrimaryStatementCard key={statement.periodEnd} card={card} statement={statement} />
          ))}
        </section>
      ) : historical.length > 0 ? (
        <p className="rounded-md border border-income/30 bg-income/5 px-3 py-2.5 text-sm text-muted-foreground">
          ✅ 暂无待还账单
        </p>
      ) : null}

      {/* 次要：当期账单（还在累积、尚未出账）。 */}
      {current ? (
        <section className="mt-6 space-y-2">
          <h2 className="text-sm font-medium text-muted-foreground">当期 · 记账中</h2>
          <HistoricalStatementCard card={card} statement={current} accruing />
        </section>
      ) : null}

      {/* 已还款历史：默认折叠。 */}
      {paidHistorical.length > 0 ? (
        <section className="mt-6">
          <details className="group">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 rounded-md py-1 text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon className="size-4 transition-transform group-open:rotate-90" />
              已还款账单（{paidHistorical.length}）
            </summary>
            <div className="mt-3 space-y-3">
              {paidHistorical.map((statement) => (
                <HistoricalStatementCard
                  key={statement.periodEnd}
                  card={card}
                  statement={statement}
                />
              ))}
            </div>
          </details>
        </section>
      ) : null}

      {maybeMore || count > DEFAULT_COUNT ? (
        <div className="mt-6 flex justify-center gap-3">
          {maybeMore ? (
            <Link
              href={`/credit-cards/${card.id}?count=${count + COUNT_STEP}`}
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-xs")}
            >
              查看更早账单
            </Link>
          ) : null}
          {count > DEFAULT_COUNT ? (
            <Link
              href={`/credit-cards/${card.id}`}
              className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-xs")}
            >
              收起
            </Link>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}

function PrimaryStatementCard({
  card,
  statement,
}: {
  card: Awaited<ReturnType<typeof getCreditCard>>;
  statement: StatementSummary;
}) {
  if (!card) return null;
  const remaining = statement.totalAmountMinor - statement.repaidAmountMinor;

  return (
    <Card className={cn(statement.isOverdue && "border-expense/40")}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {statement.isOverdue ? "逾期未还款" : "待还款"}
          <Badge
            variant="outline"
            className={cn(
              "text-xs",
              statement.isOverdue ? "border-expense/30 text-expense" : "text-muted-foreground",
            )}
          >
            {statement.periodStart} ~ {statement.periodEnd}
          </Badge>
        </CardTitle>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          <CalendarIcon className="size-3" />
          扣款日 {statement.dueDate}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">本期消费</p>
            <p className="text-2xl font-semibold tabular-nums text-expense">
              <MoneyText amountMinor={statement.totalAmountMinor} currency={card.account.currency} />
            </p>
            <p className="text-xs text-muted-foreground">
              {statement.transactions.length + statement.installmentEntries.length} 笔
              {statement.installmentEntries.length > 0
                ? ` · 含 ${statement.installmentEntries.length} 笔分期`
                : ""}
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">已还款</p>
            <p className="text-2xl font-semibold tabular-nums text-income">
              <MoneyText
                amountMinor={statement.repaidAmountMinor}
                currency={card.account.currency}
              />
            </p>
            <p className="text-xs text-muted-foreground">
              {statement.repaymentTransactions.length} 笔
            </p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">待还款</p>
            <p
              className={cn(
                "text-2xl font-semibold tabular-nums",
                remaining > 0 ? "text-adjustment" : "text-muted-foreground",
              )}
            >
              <MoneyText amountMinor={Math.max(0, remaining)} currency={card.account.currency} />
            </p>
          </div>
        </div>

        {remaining > 0 ? (
          <>
            <Separator />
            <Link
              href={`/credit-cards/${card.id}/repay?periodEnd=${statement.periodEnd}`}
              className={cn(
                buttonVariants({ variant: "default", size: "lg" }),
                "h-11 w-full text-base",
              )}
            >
              记一笔还款
            </Link>
          </>
        ) : null}

        {statement.transactions.length > 0 || statement.installmentEntries.length > 0 ? (
          <>
            <Separator />
            <StatementTransactionList
              statement={statement}
              currency={card.account.currency}
              label="消费明细"
              moveControl={statementMoveControl(card, statement.periodEnd)}
            />
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function HistoricalStatementCard({
  card,
  statement,
  accruing = false,
}: {
  card: Awaited<ReturnType<typeof getCreditCard>>;
  statement: StatementSummary;
  /** 当期（还在累积、尚未出账）用：标「累积中」，扣款日标「预计」。 */
  accruing?: boolean;
}) {
  if (!card) return null;
  const remaining = statement.totalAmountMinor - statement.repaidAmountMinor;

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            {statement.periodStart} ~ {statement.periodEnd}
          </span>
          {accruing ? (
            <Badge variant="secondary" className="text-xs">
              累积中
            </Badge>
          ) : statement.isPaid ? (
            <Badge variant="outline" className="text-xs text-income border-income/30">
              已还款
            </Badge>
          ) : statement.isOverdue ? (
            <Badge variant="outline" className="text-xs text-expense border-expense/30">
              逾期未还
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs">
              待还款
            </Badge>
          )}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {accruing ? "预计扣款" : "扣款日"} {statement.dueDate}
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-3 gap-3 text-sm">
          <div>
            <p className="text-xs text-muted-foreground">消费</p>
            <p className="font-semibold tabular-nums text-expense">
              <MoneyText amountMinor={statement.totalAmountMinor} currency={card.account.currency} />
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">已还</p>
            <p className="font-semibold tabular-nums text-income">
              <MoneyText
                amountMinor={statement.repaidAmountMinor}
                currency={card.account.currency}
              />
            </p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">差额</p>
            <p
              className={cn(
                "font-semibold tabular-nums",
                remaining > 0 ? "text-adjustment" : "text-muted-foreground",
              )}
            >
              <MoneyText amountMinor={Math.max(0, remaining)} currency={card.account.currency} />
            </p>
          </div>
        </div>

        {statement.transactions.length > 0 || statement.installmentEntries.length > 0 ? (
          <details className="group">
            <summary className="flex w-fit cursor-pointer list-none items-center gap-1 py-1 text-xs font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <ChevronRightIcon className="size-3.5 transition-transform group-open:rotate-90" />
              消费明细（{statement.transactions.length + statement.installmentEntries.length} 笔）
            </summary>
            <div className="pt-2">
              <StatementTransactionList
                statement={statement}
                currency={card.account.currency}
                label={null}
                moveControl={statementMoveControl(card, statement.periodEnd)}
              />
            </div>
          </details>
        ) : null}

        <div className="flex items-center gap-2">
          {remaining > 0 ? (
            <Link
              href={`/credit-cards/${card.id}/repay?periodEnd=${statement.periodEnd}`}
              className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-9 text-xs")}
            >
              记一笔还款
            </Link>
          ) : null}
          <Link
            href={`/credit-cards/${card.id}/statements/${statement.periodEnd}`}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-9 text-xs")}
          >
            完整账单 →
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
