import { desc, eq } from "drizzle-orm";
import { createDb } from "@/db";
import { devEmailOutbox } from "@/db/schema";
import { getEnv } from "@/lib/env";

// Development and e2e tests only: the latest captured email for an address.
export async function GET(request: Request) {
  const env = await getEnv();
  if (env.APP_ENV !== "development" || env.EMAIL_PROVIDER !== "log") {
    return new Response("Not found", { status: 404 });
  }
  const to = new URL(request.url).searchParams.get("to");
  if (!to) return Response.json({ code: "MISSING_TO" }, { status: 400 });
  const row = await createDb(env.DB)
    .select()
    .from(devEmailOutbox)
    .where(eq(devEmailOutbox.to, to.toLowerCase()))
    .orderBy(desc(devEmailOutbox.createdAt))
    .get();
  return row ? Response.json(row) : Response.json({ code: "NOT_FOUND" }, { status: 404 });
}
