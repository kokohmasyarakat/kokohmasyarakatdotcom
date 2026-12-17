import "server-only";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { isAdmin } from "@/lib/master-admin";

/** Session and role check for admin route handlers (server actions use requireAdmin instead). */
export async function adminContext(request: Request) {
  const env = (await getEnv()) as AuthEnv;
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return { error: Response.json({ code: "UNAUTHORIZED" }, { status: 401 }) } as const;
  if (!isAdmin(session.user)) return { error: Response.json({ code: "FORBIDDEN" }, { status: 403 }) } as const;
  return { env, userId: session.user.id } as const;
}
