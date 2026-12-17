import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { isAdmin } from "@/lib/master-admin";

export const getAuth = cache(async () => createAuth((await getEnv()) as AuthEnv));

/** The signed-in user for this request, or null. Cached per request. */
export const getSession = cache(async () => {
  const auth = await getAuth();
  return auth.api.getSession({ headers: await headers() });
});

export async function requireUser(next = "/me") {
  const session = await getSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(next)}`);
  return session;
}

/** Server-side admin check. Every admin page and action must call this; hiding links is not security. */
export async function requireAdmin() {
  const session = await getSession();
  if (!session) redirect("/login?next=/admin");
  if (!isAdmin(session.user)) redirect("/");
  return session;
}
