import Link from "next/link";
import { AlertTriangleIcon, CreditCardIcon } from "lucide-react";
import { MoneyText } from "@/components/privacy/money-text";
import { Badge } from "@/components/ui/badge";
import { formatAccountName } from "@/features/accounts/labels";
import { cn } from "@/lib/utils";
import type { CardOverview } from "./pc-overview";

/** 左栏卡片列表：点一行就在右侧切换详情，URL 上体现为 ?card=<id>。 */
export function PCCreditCardList({
  overviews,
  selectedCardId,
}: {
  overviews: CardOverview[];
  selectedCardId: string | null;
}) {
  return (
    <nav aria-label="信用卡列表" className="grid gap-2">
      {overviews.map(({ card, currentStatement, dueRemainingMinor, overdueCount }) => {
        const active = card.id === selectedCardId;

        return (
          <Link
            key={card.id}
            href={`/credit-cards?card=${card.id}`}
            aria-current={active ? "true" : undefined}
            className={cn(
              "grid gap-2 rounded-lg border border-border bg-background p-3 transition-colors hover:bg-muted/40",
              active && "border-foreground/25 bg-muted/60",
              overdueCount > 0 && "border-expense/40",
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <CreditCardIcon className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                {formatAccountName(card.account)}
              </span>
              {overdueCount > 0 ? (
                <AlertTriangleIcon className="size-4 shrink-0 text-expense" />
              ) : null}
              {!card.enabled ? (
                <Badge variant="outline" className="shrink-0 text-xs">
                  停用
                </Badge>
              ) : null}
            </span>

            <span className="grid grid-cols-2 gap-2 text-xs">
              <span className="grid">
                <span className="text-muted-foreground">本期消费</span>
                <span className="font-semibold tabular-nums">
                  <MoneyText
                    amountMinor={currentStatement?.totalAmountMinor ?? 0}
                    currency={card.account.currency}
                    showCurrencyCode={false}
                  />
                </span>
              </span>
              <span className="grid justify-items-end">
                <span className="text-muted-foreground">待还</span>
                <span
                  className={cn(
                    "font-semibold tabular-nums",
                    dueRemainingMinor > 0 ? "text-adjustment" : "text-muted-foreground",
                  )}
                >
                  <MoneyText
                    amountMinor={dueRemainingMinor}
                    currency={card.account.currency}
                    showCurrencyCode={false}
                  />
                </span>
              </span>
            </span>

            <span className="text-xs text-muted-foreground tabular-nums">
              账单日 {card.closingDay} 号 · 扣款日 {card.paymentDay} 号
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
