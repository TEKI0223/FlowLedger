import { getAgentMonthlySummary } from "@/features/agent/api";
import { getAgentUserId, unauthorizedResponse } from "@/lib/agent-auth";
import { todayIsoDate } from "@/lib/dates";

export const runtime = "nodejs";

// GET /api/agent/summary?month=YYYY-MM（不传 month 时为当前月）
export async function GET(request: Request) {
  const userId = getAgentUserId(request);
  if (!userId) return unauthorizedResponse();

  const month = new URL(request.url).searchParams.get("month") ?? todayIsoDate().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return Response.json({ error: "month 必须是 YYYY-MM" }, { status: 400 });
  }

  const summary = await getAgentMonthlySummary(userId, month);
  return Response.json(summary);
}
