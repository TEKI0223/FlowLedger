import { transactionTypes } from "@/domain/finance";
import {
  createAgentTransactions,
  listAgentTransactions,
  serializeTransaction,
} from "@/features/agent/api";
import { getAgentUserId, unauthorizedResponse } from "@/lib/agent-auth";

export const runtime = "nodejs";

// GET /api/agent/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD&type=expense&limit=50&offset=0
export async function GET(request: Request) {
  const userId = getAgentUserId(request);
  if (!userId) return unauthorizedResponse();

  const url = new URL(request.url);
  const type = url.searchParams.get("type") ?? undefined;
  if (type && !(transactionTypes as readonly string[]).includes(type)) {
    return Response.json({ error: "type 不正确" }, { status: 400 });
  }

  const rows = await listAgentTransactions(userId, {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    type,
    limit: clampInt(url.searchParams.get("limit"), 50, 1, 200),
    offset: clampInt(url.searchParams.get("offset"), 0, 0, 100_000),
  });

  return Response.json({ transactions: rows.map(serializeTransaction) });
}

// POST /api/agent/transactions
// 请求体：单笔交易对象，或 { "transactions": [ ... ] } 批量（最多 50 笔，全部校验通过才写入）。
// 每笔字段：type、currency、amount（主单位）或 amountMinor（最小单位）、
// occurredOn（可选，默认今天）、categoryId、sourceAccountId、targetAccountId、
// paymentMethodId、note（除 type/currency/金额外按类型必填账户）。
export async function POST(request: Request) {
  const userId = getAgentUserId(request);
  if (!userId) return unauthorizedResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "请求体必须是 JSON" }, { status: 400 });
  }

  const inputs = Array.isArray(body)
    ? body
    : isRecord(body) && Array.isArray(body.transactions)
      ? body.transactions
      : [body];

  try {
    const created = await createAgentTransactions(userId, inputs);
    return Response.json({ transactions: created.map(serializeTransaction) }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "记录交易失败" },
      { status: 400 },
    );
  }
}

function clampInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (Number.isNaN(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
