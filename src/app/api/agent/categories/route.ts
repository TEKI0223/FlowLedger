import { listAgentCategories } from "@/features/agent/api";
import { getAgentUserId, unauthorizedResponse } from "@/lib/agent-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const userId = getAgentUserId(request);
  if (!userId) return unauthorizedResponse();

  const categories = await listAgentCategories(userId);
  return Response.json({ categories });
}
