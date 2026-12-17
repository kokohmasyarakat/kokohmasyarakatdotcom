import { createAuth, type AuthEnv } from "@/lib/auth";
import { jsonDownload, personalData } from "@/lib/data-export";
import { getEnv } from "@/lib/env";

/** The signed-in player's own data as a JSON download. */
export async function GET(request: Request) {
  const env = (await getEnv()) as AuthEnv;
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });
  const data = await personalData(env.DB, session.user.id);
  if (!data) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  return jsonDownload(data, "kokohmasyarakat-my-data.json");
}
