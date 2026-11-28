"use client";

import { useState } from "react";
import { CirclePlusIcon, PencilIcon, WalletIcon } from "lucide-react";
import { createCreditCard, updateCreditCard } from "@/app/actions/credit-cards";
import { createTransaction } from "@/app/actions/transactions";
import { MoneyText } from "@/components/privacy/money-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { formatMinorForInput, type Currency } from "@/domain/finance";
import type { CycleBoundary, PaymentMonthOffset } from "@/domain/credit-card";
import { CreditCardForm } from "@/features/credit-cards/credit-card-form";
import { TransactionForm } from "@/features/transactions/transaction-form";
import { todayIsoDate } from "@/lib/dates";
import { cn } from "@/lib/utils";

type RepaymentAccountOption = {
  id: string;
  name: string;
  lastDigits: string | null;
  currency: Currency;
};

/** TransactionForm 需要的下拉数据，由服务端页面取好后透传进来。 */
type TransactionLookups = React.ComponentProps<typeof TransactionForm>["lookups"];

export function NewCreditCardDialog({
  repaymentAccounts,
  returnTo,
}: {
  repaymentAccounts: RepaymentAccountOption[];
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>
        <CirclePlusIcon className="size-3.5" />
        新增信用卡
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>新增信用卡</DialogTitle>
          <DialogDescription>保存后会同时创建对应的账户和支付方式。</DialogDescription>
        </DialogHeader>
        <CreditCardForm
          action={createCreditCard}
          repaymentAccounts={repaymentAccounts}
          submitLabel="保存信用卡"
          returnTo={returnTo}
        />
      </DialogContent>
    </Dialog>
  );
}

export function EditCreditCardDialog({
  cardId,
  cardName,
  repaymentAccounts,
  defaults,
  returnTo,
}: {
  cardId: string;
  cardName: string;
  repaymentAccounts: RepaymentAccountOption[];
  defaults: {
    name: string;
    lastDigits: string | null;
    currency: Currency;
    balanceMinor: number;
    closingDay: number;
    paymentDay: number;
    paymentMonthOffset: PaymentMonthOffset;
    cycleBoundary: CycleBoundary;
    repaymentAccountId: string | null;
    enabled: boolean;
    note: string | null;
  };
  returnTo: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={<Button variant="outline" size="sm" className="h-8 text-xs" />}
        aria-label={`编辑 ${cardName}`}
      >
        <PencilIcon className="size-3.5" />
        编辑
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>编辑「{cardName}」</DialogTitle>
          <DialogDescription>改动会同步到对应的账户和支付方式。</DialogDescription>
        </DialogHeader>
        <CreditCardForm
          action={updateCreditCard.bind(null, cardId)}
          repaymentAccounts={repaymentAccounts}
          defaults={defaults}
          submitLabel="保存修改"
          returnTo={returnTo}
        />
      </DialogContent>
    </Dialog>
  );
}

export function RepayStatementDialog({
  cardName,
  cardAccountId,
  repaymentAccountId,
  currency,
  statement,
  lookups,
  returnTo,
  variant = "default",
  label = "记一笔还款",
}: {
  cardName: string;
  cardAccountId: string;
  repaymentAccountId: string | null;
  currency: Currency;
  statement: { periodStart: string; periodEnd: string; dueDate: string; remainingMinor: number };
  lookups: TransactionLookups;
  returnTo: string;
  variant?: "default" | "outline";
  label?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant={variant}
            size="sm"
            className={cn(variant === "outline" && "h-8 text-xs")}
          />
        }
      >
        <WalletIcon className="size-3.5" />
        {label}
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>还款 · {cardName}</DialogTitle>
          <DialogDescription>
            周期 {statement.periodStart} ~ {statement.periodEnd} · 扣款日 {statement.dueDate} · 待还{" "}
            <span className="font-semibold tabular-nums text-adjustment">
              <MoneyText amountMinor={statement.remainingMinor} currency={currency} />
            </span>
          </DialogDescription>
        </DialogHeader>
        <TransactionForm
          action={createTransaction}
          lookups={lookups}
          defaults={{
            occurredOn: todayIsoDate(),
            type: "transfer",
            amount:
              statement.remainingMinor > 0
                ? formatMinorForInput({
                    amountMinor: statement.remainingMinor,
                    currency,
                  })
                : undefined,
            currency,
            sourceAccountId: repaymentAccountId ?? undefined,
            targetAccountId: cardAccountId,
            // 明确绑定到这一期，避免扣款日之后的还款被算进下一期。
            creditCardStatementOverride: statement.periodEnd,
            note: `还款 ${statement.periodEnd}`,
          }}
          submitLabel="保存还款"
          returnTo={returnTo}
        />
      </DialogContent>
    </Dialog>
  );
}
