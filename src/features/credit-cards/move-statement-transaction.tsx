"use client";

import { useState, useTransition } from "react";
import { ArrowLeftIcon, ArrowRightIcon, ArrowRightLeftIcon } from "lucide-react";
import { moveTransactionToStatement } from "@/app/actions/transactions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Props = {
  id: string;
  cardId: string;
  /** 当前所在账单期（被查看的这一期）的 periodEnd */
  fromPeriodEnd: string;
  /** 上一期 / 下一期的 periodEnd，给两个快捷按钮用 */
  prevPeriodEnd: string;
  nextPeriodEnd: string;
  className?: string;
};

/**
 * 账单明细行尾的「移动账期」按钮：把这笔交易移到上一期 / 下一期账单。
 * 直接调 server action 设 creditCardStatementOverride，完成后就地刷新当前账单页、关闭弹窗。
 */
export function MoveStatementTransaction({
  id,
  cardId,
  fromPeriodEnd,
  prevPeriodEnd,
  nextPeriodEnd,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function move(targetPeriodEnd: string) {
    startTransition(async () => {
      await moveTransactionToStatement({ id, cardId, fromPeriodEnd, targetPeriodEnd });
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <button
            type="button"
            aria-label="移动到其他账单期"
            className={cn(
              "inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              className,
            )}
          >
            <ArrowRightLeftIcon className="size-4" />
          </button>
        }
      />
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>移动到其他账单期</DialogTitle>
          <DialogDescription>
            账单日前后的消费，卡公司可能算到上一期或下一期。移动只改这笔交易的归期，不影响金额和余额。
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={isPending}
            onClick={() => move(prevPeriodEnd)}
            className="h-12 justify-start gap-3 text-base"
          >
            <ArrowLeftIcon className="size-4 shrink-0 text-muted-foreground" />
            移到上一期账单
            <span className="ml-auto text-sm tabular-nums text-muted-foreground">
              {shortDate(prevPeriodEnd)}
            </span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            disabled={isPending}
            onClick={() => move(nextPeriodEnd)}
            className="h-12 justify-start gap-3 text-base"
          >
            <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground" />
            移到下一期账单
            <span className="ml-auto text-sm tabular-nums text-muted-foreground">
              {shortDate(nextPeriodEnd)}
            </span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function shortDate(iso: string): string {
  // "2026-05-25" → "5/25"
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
}
