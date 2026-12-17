/**
 * The only two accounts that may use the admin area and see unpublished content. An account
 * needs both the "admin" role and one of these emails, so promoting anyone else grants nothing.
 * Changing the list is a code change on purpose: it cannot be widened from the admin screens.
 */
export const MASTER_ADMIN_EMAILS: readonly string[] = ["yousuf@wearecollaborative.net", "kokoh.masyarakat@gmail.com"];

// The local seed and browser tests sign in as admin@example.com; a production build never accepts it.
const ALLOWED = process.env.NODE_ENV === "production" ? MASTER_ADMIN_EMAILS : [...MASTER_ADMIN_EMAILS, "admin@example.com"];

export const isMasterEmail = (email: string | null | undefined) => !!email && ALLOWED.includes(email.trim().toLowerCase());

export const isAdmin = (user: { role?: string | null; email?: string | null } | null | undefined) =>
  user?.role === "admin" && isMasterEmail(user.email);
