"use client";

import { adminClient, inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import type { Auth } from "@/lib/auth";

export const authClient = createAuthClient({
  plugins: [adminClient(), inferAdditionalFields<Auth>()],
});

/** Maps Better Auth / our route error codes to message keys under auth.errors. */
export function authErrorKey(error: { code?: string; status?: number } | null | undefined) {
  if (!error) return "generic";
  if (error.status === 429 || error.code === "RATE_LIMITED") return "rateLimited";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return "invalidCredentials";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "emailTaken";
    case "DISPLAY_NAME_TAKEN":
      return "displayNameTaken";
    case "CONSENT_REQUIRED":
      return "agree";
    case "INVALID_DISPLAY_NAME":
      return "displayName";
    case "BANNED_USER":
      return "banned";
    case "INVALID_PASSWORD":
      return "wrongPassword";
    case "MISSING_RESPONSE":
    case "VERIFICATION_FAILED":
    case "UNKNOWN_ERROR":
      return error.status === 400 || error.status === 403 ? "captcha" : "generic";
    default:
      return error.status === 403 ? "captcha" : "generic";
  }
}
