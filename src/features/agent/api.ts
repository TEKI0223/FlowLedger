import { and, asc, desc, eq, gte, inArray, lte, lt } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { accounts, categories, paymentMethods, transactions } from "@/db/schema";
import {
  currencies,
  parseMoneyToMinor,
  transactionTypes,
  type Currency,
  type Transaction,
  type TransactionType,
} from "@/domain/finance";
import { listCategoryOptions } from "@/features/categories/data";
import { createTransactionRecords, rowToTransaction } from "@/features/transactions/service";
import { todayIsoDate } from "@/lib/dates";

/**
 * Agent API 的数据与校验层。所有函数都显式接收 ownerUserId（由 lib/agent-auth
 * 从 AGENT_API_TOKEN 解析），不走网页登录的 session cookie。
 * 记账校验规则与 app/actions/transactions.ts 的表单流程保持一致：
 * 必填账户、账户币种一致、支付方式存在且启用且币种一致、金额非 0。
 */

export async function listAgentAccounts(ownerUserId: string) {
  return db
    .select({
      id: accounts.id,
      name: accounts.name,
      type: accounts.type,
      lastDigits: accounts.lastDigits,
      currency: accounts.currency,
      balanceMinor: accounts.balanceMinor,
      includeInNetWorth: accounts.includeInNetWorth,
    })
    .from(accounts)
    .where(eq(accounts.ownerUserId, ownerUserId))
    .orderBy(asc(accounts.currency), asc(accounts.name));
}

export async function listAgentPaymentMethods(ownerUserId: string) {
  return db
    .select({
      id: paymentMethods.id,
      name: paymentMethods.name,
      type: paymentMethods.type,
      currency: paymentMethods.currency,
      defaultAccountId: paymentMethods.defaultAccountId,
    })
    .from(paymentMethods)
    .where(and(eq(paymentMethods.ownerUserId, ownerUserId), eq(paymentMethods.enabled, true)))
    .orderBy(asc(paymentMethods.name));
}

export async function listAgentCategories(ownerUserId: string) {
  const options = await listCategoryOptions(ownerUserId);
  return options.map(({ id, name, label, level, usageCount }) => ({
    id,
    name,
    label,
    level,
    usageCount,
  }));
}

export type ListAgentTransactionsOptions = {
  from?: string;
  to?: string;
  type?: string;
  limit: number;
  offset: number;
};

export async function listAgentTransactions(
  ownerUserId: string,
  options: ListAgentTransactionsOptions,
): Promise<Transaction[]> {
  const conditions = [eq(transactions.ownerUserId, ownerUserId)];
  if (options.from) conditions.push(gte(transactions.occurredOn, options.from));
  if (options.to) conditions.push(lte(transactions.occurredOn, options.to));
  if (options.type) {
    conditions.push(eq(transactions.type, options.type as TransactionType));
  }

  const rows = await db
    .select()
    .from(transactions)
    .where(and(...conditions))
    .orderBy(desc(transactions.occurredOn), desc(transactions.createdAt))
    .limit(options.limit)
    .offset(options.offset);

  return rows.map(rowToTransaction);
}

export function serializeTransaction(transaction: Transaction) {
  return {
    id: transaction.id,
    occurredOn: transaction.occurredOn,
    type: transaction.type,
    amountMinor: transaction.money.amountMinor,
    currency: transaction.money.currency,
    categoryId: transaction.categoryId ?? null,
    sourceAccountId: transaction.sourceAccountId ?? null,
    targetAccountId: transaction.targetAccountId ?? null,
    paymentMethodId: transaction.paymentMethodId ?? null,
    note: transaction.note ?? null,
  };
}

const agentTransactionInputSchema = z.object({
  occurredOn: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "occurredOn 必须是 YYYY-MM-DD")
    .optional(),
  type: z.enum(transactionTypes),
  // amount 是主单位金额（如 1200 表示 ¥1,200，12.34 表示 ¥12.34 元），
  // amountMinor 是最小单位整数。两者提供一个即可，amountMinor 优先。
  amount: z.union([z.string(), z.number()]).optional(),
  amountMinor: z.number().int().optional(),
  currency: z.enum(currencies),
  categoryId: z.string().trim().min(1).optional(),
  sourceAccountId: z.string().trim().min(1).optional(),
  targetAccountId: z.string().trim().min(1).optional(),
  paymentMethodId: z.string().trim().min(1).optional(),
  note: z.string().trim().min(1).optional(),
});

export type AgentTransactionInput = z.infer<typeof agentTransactionInputSchema>;

export async function buildAgentTransaction(
  ownerUserId: string,
  input: unknown,
): Promise<Transaction> {
  const result = agentTransactionInputSchema.safeParse(input);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "交易内容不完整");
  }
  const parsed = result.data;

  let rawAmountMinor: number;
  if (parsed.amountMinor !== undefined) {
    rawAmountMinor = parsed.amountMinor;
  } else if (parsed.amount !== undefined) {
    try {
      rawAmountMinor = parseMoneyToMinor(String(parsed.amount), parsed.currency);
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : "金额格式不正确");
    }
  } else {
    throw new Error("amount 和 amountMinor 必须提供一个");
  }

  const amountMinor = parsed.type === "adjustment" ? rawAmountMinor : Math.abs(rawAmountMinor);
  if (amountMinor === 0) throw new Error("金额不能为 0");

  assertRequiredAccounts(parsed);
  await assertAccounts(ownerUserId, parsed);
  await assertPaymentMethod(ownerUserId, parsed.paymentMethodId, parsed.currency);
  await assertCategory(parsed.categoryId);

  return {
    id: crypto.randomUUID(),
    occurredOn: parsed.occurredOn ?? todayIsoDate(),
    type: parsed.type,
    money: { amountMinor, currency: parsed.currency },
    categoryId: parsed.categoryId,
    sourceAccountId: parsed.sourceAccountId,
    targetAccountId: parsed.targetAccountId,
    paymentMethodId: parsed.paymentMethodId,
    note: parsed.note,
  };
}

export async function createAgentTransactions(
  ownerUserId: string,
  inputs: unknown[],
): Promise<Transaction[]> {
  if (inputs.length === 0) throw new Error("没有要记录的交易");
  if (inputs.length > 50) throw new Error("一次最多记录 50 笔交易");

  // 先全部校验通过，再一次性写入（createTransactionRecords 本身是单个 DB 事务）。
  const built: Transaction[] = [];
  for (const input of inputs) {
    built.push(await buildAgentTransaction(ownerUserId, input));
  }

  await createTransactionRecords(
    built.map((transaction) => ({ transaction })),
    ownerUserId,
  );
  return built;
}

function assertRequiredAccounts(input: AgentTransactionInput) {
  if (input.type === "income" && !input.targetAccountId) {
    throw new Error("收入需要选择入账账户");
  }
  if (input.type === "expense" && !input.sourceAccountId) {
    throw new Error("支出需要选择付款账户");
  }
  if (input.type === "transfer" && (!input.sourceAccountId || !input.targetAccountId)) {
    throw new Error("转账需要选择转出账户和转入账户");
  }
  if (input.type === "transfer" && input.sourceAccountId === input.targetAccountId) {
    throw new Error("转出账户和转入账户不能相同");
  }
  if (input.type === "adjustment" && !input.targetAccountId) {
    throw new Error("调整需要选择校准账户");
  }
}

async function assertAccounts(ownerUserId: string, input: AgentTransactionInput) {
  const ids = [input.sourceAccountId, input.targetAccountId].filter((id): id is string =>
    Boolean(id),
  );
  if (ids.length === 0) return;

  const rows = await db
    .select()
    .from(accounts)
    .where(and(inArray(accounts.id, ids), eq(accounts.ownerUserId, ownerUserId)));
  const accountById = new Map(rows.map((account) => [account.id, account]));

  for (const id of ids) {
    const account = accountById.get(id);
    if (!account) throw new Error("选择的账户不存在");
    if (account.currency !== input.currency) throw new Error("交易币种必须和所选账户币种一致");
  }
}

async function assertPaymentMethod(
  ownerUserId: string,
  paymentMethodId: string | undefined,
  currency: Currency,
) {
  if (!paymentMethodId) return;
  const [paymentMethod] = await db
    .select()
    .from(paymentMethods)
    .where(and(eq(paymentMethods.id, paymentMethodId), eq(paymentMethods.ownerUserId, ownerUserId)))
    .limit(1);
  if (!paymentMethod) throw new Error("选择的支付方式不存在");
  if (!paymentMethod.enabled) throw new Error("选择的支付方式已停用");
  if (paymentMethod.currency !== currency) throw new Error("支付方式币种必须和交易币种一致");
}

async function assertCategory(categoryId: string | undefined) {
  if (!categoryId) return;
  const [row] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, categoryId))
    .limit(1);
  if (!row) throw new Error("选择的分类不存在");
}

export async function getAgentMonthlySummary(ownerUserId: string, month: string) {
  const start = `${month}-01`;
  const end = nextMonthStart(month);

  const rows = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.ownerUserId, ownerUserId),
        gte(transactions.occurredOn, start),
        lt(transactions.occurredOn, end),
      ),
    );

  const byCurrency = new Map<
    Currency,
    { incomeMinor: number; expenseMinor: number; transactionCount: number }
  >();
  const expenseByCategory = new Map<string, Map<Currency, number>>();

  for (const row of rows) {
    const bucket = byCurrency.get(row.currency) ?? {
      incomeMinor: 0,
      expenseMinor: 0,
      transactionCount: 0,
    };
    bucket.transactionCount += 1;
    if (row.type === "income" && row.includeInCashflowStats) {
      bucket.incomeMinor += Math.abs(row.amountMinor);
    }
    if (row.type === "expense" && row.includeInExpenseStats) {
      bucket.expenseMinor += Math.abs(row.amountMinor);

      const key = row.categoryId ?? "uncategorized";
      const perCurrency = expenseByCategory.get(key) ?? new Map<Currency, number>();
      perCurrency.set(row.currency, (perCurrency.get(row.currency) ?? 0) + Math.abs(row.amountMinor));
      expenseByCategory.set(key, perCurrency);
    }
    byCurrency.set(row.currency, bucket);
  }

  const categoryOptions = await listCategoryOptions(ownerUserId);
  const labelById = new Map(categoryOptions.map((option) => [option.id, option.label]));

  return {
    month,
    currencies: Array.from(byCurrency.entries()).map(([currency, bucket]) => ({
      currency,
      incomeMinor: bucket.incomeMinor,
      expenseMinor: bucket.expenseMinor,
      netMinor: bucket.incomeMinor - bucket.expenseMinor,
      transactionCount: bucket.transactionCount,
    })),
    expenseByCategory: Array.from(expenseByCategory.entries()).map(([categoryId, perCurrency]) => ({
      categoryId: categoryId === "uncategorized" ? null : categoryId,
      categoryLabel:
        categoryId === "uncategorized" ? "未分类" : (labelById.get(categoryId) ?? categoryId),
      amounts: Array.from(perCurrency.entries()).map(([currency, amountMinor]) => ({
        currency,
        amountMinor,
      })),
    })),
  };
}

function nextMonthStart(month: string): string {
  const [year, mon] = month.split("-").map(Number);
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  return `${nextYear}-${String(nextMon).padStart(2, "0")}-01`;
}
