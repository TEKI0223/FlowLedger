import { findConfiguredUser } from "@/lib/auth";

/**
 * Agent API 鉴权：给外部 agent（例如个人助理）用的 Bearer token 通道，
 * 与网页登录的 session cookie 相互独立，不需要也不使用账号密码。
 *
 * 环境变量：
 * - AGENT_API_TOKEN：token 本身。未设置时所有 agent 请求一律拒绝（fail closed）。
 *   这点与 cron 路由的 CRON_SECRET 不同，因为这组接口能写账。
 * - AGENT_API_USER_ID：token 代表哪个用户，必须是 FLOWLEDGER_USERS_JSON 里已配置的 id。
 *
 * 鉴权通过返回该用户的 id；失败返回 null。
 */
export function getAgentUserId(request: Request): string | null {
  const token = process.env.AGENT_API_TOKEN;
  if (!token) return null;

  const userId = process.env.AGENT_API_USER_ID;
  if (!userId) return null;

  let userExists = false;
  try {
    userExists = Boolean(findConfiguredUser(userId));
  } catch {
    return null;
  }
  if (!userExists) return null;

  if (request.headers.get("authorization") !== `Bearer ${token}`) return null;

  return userId;
}

export function unauthorizedResponse(): Response {
  return new Response("Unauthorized", { status: 401 });
}
