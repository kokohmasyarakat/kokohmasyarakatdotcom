import { getCloudflareContext } from "@opennextjs/cloudflare";

export type AppEnv = CloudflareEnv;

/** Bindings and variables for the current request (works in server components, actions and route handlers). */
export async function getEnv(): Promise<AppEnv> {
  const { env } = await getCloudflareContext({ async: true });
  return env;
}

export async function getExecutionContext() {
  const { ctx } = await getCloudflareContext({ async: true });
  return ctx;
}

export function isProduction(env: Pick<AppEnv, "APP_ENV">) {
  return env.APP_ENV === "production";
}
