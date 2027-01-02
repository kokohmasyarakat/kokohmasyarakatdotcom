import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { admin, captcha } from "better-auth/plugins";
import { and, eq, lt, sql } from "drizzle-orm";
import { createDb } from "@/db";
import { accounts, schema, users } from "@/db/schema";
import { sendEmail } from "@/lib/email/send";
import { passwordChangedMessage, resetPasswordMessage, verifyEmailMessage } from "@/lib/email/templates";
import type { Locale } from "@/lib/format";
import { DISPLAY_NAME_RE } from "@/lib/validation";

export type AuthEnv = CloudflareEnv & {
  AUTH_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TURNSTILE_SECRET_KEY?: string;
  RESEND_API_KEY?: string;
};

export function localeFromRequest(request?: Request): Locale {
  const cookie = request?.headers.get("cookie") ?? "";
  return /(?:^|;\s*)locale=id(?:;|$)/.test(cookie) ? "id" : "en";
}

export function googleEnabled(env: AuthEnv) {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/** Builds Better Auth for this request's bindings. Cheap to call per request on Workers. */
export function createAuth(env: AuthEnv) {
  if (!env.AUTH_SECRET) throw new Error("AUTH_SECRET is not set");
  if (env.APP_ENV !== "development" && !env.TURNSTILE_SECRET_KEY) {
    throw new Error("TURNSTILE_SECRET_KEY must be set outside development");
  }
  const db = createDb(env.DB);
  // The new password is already saved, so a failed send is logged and never fails the request.
  const notifyPasswordChanged = (email: string) =>
    sendEmail(env, passwordChangedMessage(email, `${env.AUTH_URL.replace(/\/$/, "")}/forgot-password`)).catch((error) =>
      console.error("[email] password changed notice not sent", error),
    );

  return betterAuth({
    appName: "Kokoh Masyarakat",
    baseURL: env.AUTH_URL,
    secret: env.AUTH_SECRET,
    trustedOrigins: [env.AUTH_URL],
    database: drizzleAdapter(db, { provider: "sqlite", usePlural: true, schema }),
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      useSecureCookies: env.APP_ENV !== "development",
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
      database: { generateId: () => crypto.randomUUID() },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
    user: {
      additionalFields: {
        displayName: { type: "string", required: true, input: true },
        phone: { type: "string", required: false, input: false },
        city: { type: "string", required: false, input: false },
        deletedAt: { type: "date", required: false, input: false },
      },
      changeEmail: { enabled: true },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      maxPasswordLength: 128,
      // Unverified players may log in and browse; joining a tournament checks emailVerified.
      requireEmailVerification: false,
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }, request) => {
        await sendEmail(env, resetPasswordMessage(localeFromRequest(request), user.email, url));
      },
      // The link came to this inbox, so setting a password through it also confirms the email
      // (this is how an invited walk-in player activates their account).
      onPasswordReset: async ({ user }) => {
        await db.update(users).set({ emailVerified: true }).where(eq(users.id, user.id));
        // A login created seconds ago is an invited player's first password, not a change.
        const changed = await db
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, "credential"), lt(accounts.createdAt, new Date(Date.now() - 60_000))))
          .get();
        if (changed) await notifyPasswordChanged(user.email);
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: 60 * 60 * 24,
      sendVerificationEmail: async ({ user, url }, request) => {
        await sendEmail(env, verifyEmailMessage(localeFromRequest(request), user.email, url));
      },
    },
    socialProviders: googleEnabled(env)
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            // Google accounts have no display name yet; derive a unique one the player can change.
            mapProfileToUser: (profile) => ({
              displayName: `${(profile.given_name || profile.name || "player")
                .normalize("NFKD")
                .replace(/[^A-Za-z0-9]/g, "")
                .slice(0, 20) || "player"}.${crypto.randomUUID().slice(0, 6)}`,
            }),
          },
        }
      : {},
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Profile edits go through saveProfile, which validates them; this endpoint would skip that.
        // The admin plugin's own endpoints (set role, ban, impersonate, list users) are unused: the admin
        // screens write through requireAdmin, which also checks the master emails. Closed so they can't get around it.
        if (ctx.path.startsWith("/admin/")) throw new APIError("FORBIDDEN", { message: "ADMIN_API_CLOSED", code: "ADMIN_API_CLOSED" });
        if (ctx.path === "/update-user") throw new APIError("FORBIDDEN", { message: "USE_PROFILE_PAGE", code: "USE_PROFILE_PAGE" });
        if (ctx.path !== "/sign-up/email") return;
        if (ctx.body?.agree !== true) throw new APIError("BAD_REQUEST", { message: "CONSENT_REQUIRED", code: "CONSENT_REQUIRED" });
        // Not trimmed: Better Auth stores the body as sent, so "alice " would pass the check and be saved as a look-alike.
        const displayName = String(ctx.body?.displayName ?? "");
        if (!DISPLAY_NAME_RE.test(displayName)) {
          throw new APIError("BAD_REQUEST", { message: "INVALID_DISPLAY_NAME", code: "INVALID_DISPLAY_NAME" });
        }
        const taken = await db
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.displayName}) = lower(${displayName})`)
          .get();
        if (taken) {
          throw new APIError("BAD_REQUEST", { message: "DISPLAY_NAME_TAKEN", code: "DISPLAY_NAME_TAKEN" });
        }
      }),
      after: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/change-password") return;
        // Only a successful change returns the user; a refused one returns an error.
        const { user } = (ctx.context.returned ?? {}) as { user?: { email: string } };
        if (user) await notifyPasswordChanged(user.email);
      }),
    },
    plugins: [
      admin({ defaultRole: "player", adminRoles: ["admin"] }),
      ...(env.TURNSTILE_SECRET_KEY
        ? [captcha({ provider: "cloudflare-turnstile", secretKey: env.TURNSTILE_SECRET_KEY })]
        : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
