import { CreditCardIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Card, CardContent } from "@/components/ui/card";
import { InlineAlert } from "@/components/ui/inline-alert";
import {
  listCardStatements,
  listCreditCardAccountOptions,
  listCreditCards,
} from "@/features/credit-cards/data";
import { PCCreditCardDetail } from "@/features/credit-cards/pc-credit-card-detail";
import { NewCreditCardDialog } from "@/features/credit-cards/pc-credit-card-dialogs";
import { PCCreditCardList } from "@/features/credit-cards/pc-credit-card-list";
import { buildCardOverview, sumByCurrency } from "@/features/credit-cards/pc-overview";
import { getTransactionLookups } from "@/features/lookups/data";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

// 未选中的卡只需要够算「待还」的窗口；选中的卡多拉几期做账单历史。
const OVERVIEW_PERIODS = 6;
const DETAIL_PERIODS = 12;

type PCCreditCardsPageProps = {
  searchParams: Promise<{
    card?: string;
    statement?: string;
    error?: string;
  }>;
};

export default async function PCCreditCardsPage({ searchParams }: PCCreditCardsPageProps) {
  const { card: cardParam, statement: statementParam, error } = await searchParams;
  const [cards, repaymentAccounts, lookups] = await Promise.all([
    listCreditCards(),
    listCreditCardAccountOptions(),
    getTransactionLookups(),
  ]);

  // 默认选第一张卡，这样右侧详情不会空着。
  const selectedCardId = cards.some((item) => item.id === cardParam)
    ? (cardParam as string)
    : (cards[0]?.id ?? null);

  const overviews = await Promise.all(
    cards.map(async (item) =>
      buildCardOverview(
        item,
        await listCardStatements(
          item,
          item.id === selectedCardId ? DETAIL_PERIODS : OVERVIEW_PERIODS,
        ),
      ),
    ),
  );
  const selected = overviews.find((overview) => overview.card.id === selectedCardId) ?? null;
  const selectedStatement =
    selected?.statements.find((item) => item.periodEnd === statementParam) ?? null;
  const totals = sumByCurrency(overviews);

  // 弹窗保存后跳回当前选中的卡（保留展开的账单期）。
  const returnTo = selected
    ? `/credit-cards?card=${selected.card.id}${
        selectedStatement ? `&statement=${selectedStatement.periodEnd}` : ""
      }`
    : "/credit-cards";

  return (
    <main className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 py-5 md:px-6 lg:px-8">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-medium text-muted-foreground">PC 管理工作台</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight md:text-3xl">信用卡</h1>
          <p className="mt-1 text-xs text-muted-foreground">账期、待还金额、还款记录和消费明细。</p>
        </div>
        <NewCreditCardDialog repaymentAccounts={repaymentAccounts} returnTo="/credit-cards" />
      </header>

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      {cards.length === 0 ? (
        <Card className="rounded-lg">
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <CreditCardIcon className="size-8 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">还没有信用卡。先新增一张。</p>
            <NewCreditCardDialog repaymentAccounts={repaymentAccounts} returnTo="/credit-cards" />
          </CardContent>
        </Card>
      ) : (
        <>
          <section className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            <SummaryTile label="信用卡" value={`${cards.length} 张`} note={enabledNote(cards)} />
            {totals.map((total) => (
              <SummaryTile
                key={total.currency}
                label={`${total.currency} · 待还合计`}
                value={
                  <MoneyText
                    amountMinor={total.dueRemainingMinor}
                    currency={total.currency}
                    showCurrencyCode={false}
                  />
                }
                note={
                  total.overdueCount > 0
                    ? `${total.overdueCount} 期逾期`
                    : total.dueRemainingMinor > 0
                      ? "已出账，待还款"
                      : "已全部还清"
                }
                tone={
                  total.overdueCount > 0
                    ? "text-expense"
                    : total.dueRemainingMinor > 0
                      ? "text-adjustment"
                      : undefined
                }
              />
            ))}
            {totals.map((total) => (
              <SummaryTile
                key={`${total.currency}-current`}
                label={`${total.currency} · 当期累积`}
                value={
                  <MoneyText
                    amountMinor={total.currentSpendMinor}
                    currency={total.currency}
                    showCurrencyCode={false}
                  />
                }
                note={`${total.cardCount} 张卡尚未出账`}
              />
            ))}
          </section>

          <div className="grid min-w-0 gap-5 xl:grid-cols-12">
            <aside className="min-w-0 xl:col-span-3">
              <PCCreditCardList overviews={overviews} selectedCardId={selectedCardId} />
            </aside>
            <div className="min-w-0 xl:col-span-9">
              {selected ? (
                <PCCreditCardDetail
                  overview={selected}
                  selectedStatement={selectedStatement}
                  repaymentAccounts={repaymentAccounts}
                  lookups={lookups}
                  returnTo={returnTo}
                />
              ) : null}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

function enabledNote(cards: Awaited<ReturnType<typeof listCreditCards>>) {
  const disabled = cards.filter((card) => !card.enabled).length;
  return disabled > 0 ? `${cards.length - disabled} 张启用 · ${disabled} 张停用` : "全部启用";
}

function SummaryTile({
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
    <Card className="rounded-lg">
      <CardContent className="grid gap-1 py-4">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        <p className={cn("text-2xl font-semibold tabular-nums", tone)}>{value}</p>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </CardContent>
    </Card>
  );
}
