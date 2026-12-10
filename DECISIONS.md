# Decisions that differ from the brief

Each entry says what changed, and why.

## Phase 1

1. **Users table follows Better Auth.** Better Auth owns `users`, `sessions`, `accounts` and
   `verifications`. So the user has `email_verified` (true/false) instead of
   `email_verified_at`, `image` instead of `avatar_url`, and `banned` / `ban_reason` /
   `ban_expires` (from Better Auth's admin plugin) instead of `is_banned` / `banned_reason`.
   Passwords live in `accounts.password`, not on the user. The admin plugin also gives bans and
   role checks that the admin area (phase 2 onward) will use.

2. **Display names are unique regardless of capitals** (`Budi` and `budi` cannot both exist),
   through a unique index on `lower(display_name)`.

3. **Rate limit window is 5 per 60 seconds, not 5 per 15 minutes.** The Workers Rate Limiting
   binding only supports 10 or 60 second periods. Limits apply per IP and per email on sign
   in, sign up and password reset. Better Auth's own in-memory limiter stays on as a second
   layer.

4. **`TURNSTILE_SITE_KEY` instead of `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.** `NEXT_PUBLIC_`
   values are baked in at build time, so preview and production would need separate builds. The
   key is read at request time from the Worker's variables and passed to the forms.

5. **Plain HTML email templates instead of React Email.** Two short transactional emails do
   not justify the extra bundle size on Workers. They live in `src/lib/email/templates.ts`
   behind the same `sendEmail()` function, so switching to React Email later is local.

6. **Email provider is Resend, with Cloudflare Email Service left as a slot.** Resend is
   implemented and tested by type; a `cloudflare` case can be added to
   `src/lib/email/send.ts` once the account has Email Service. Locally, `EMAIL_PROVIDER=log`
   prints emails and stores them in a `dev_email_outbox` table that only exists for
   development and tests (`/api/dev/outbox` returns 404 anywhere else).

7. **Account deletion also bans the anonymised record** and moves its email to
   `deleted+<id>@deleted.invalid`, so the old email can register again and nobody can log in
   to the anonymised account. Results and registrations stay (foreign keys use `RESTRICT`).

8. **No incremental cache for OpenNext.** Every page is rendered per request; the leaderboard
   cache (phase 4) uses KV directly as the brief says. This avoids an extra R2 bucket.

9. **No Next.js middleware/proxy.** Auth and role checks run in each server page, action and
   route handler (`requireUser`, `requireAdmin`), which is what the brief requires anyway and
   avoids middleware limits on Workers. Security headers are set in `next.config.ts`.

10. **A separate `create-admin` script for production.** The seed script refuses production
    by design (BRIEF 11), so `pnpm admin:create -- --env production` creates only the first
    admin, never deletes, and does nothing if the admin exists.

11. **Image resizing comes later.** Avatars are validated by their real bytes (JPEG, PNG,
    WebP only, 2 MB), stored in R2 and served from `media.kokohmasyarakat.com`. Cloudflare
    Image Transformations URLs will be added when the pages that show many avatars (leaderboards,
    phase 4) exist.

12. **The CSP allows inline scripts.** Next.js needs them for hydration, and a nonce-based CSP
    would need middleware (see 9). Everything else is locked down (`frame-ancestors 'none'`,
    only Cloudflare's Turnstile and analytics hosts allowed).

13. **Seed data includes results computed with the brief's formula.** Phase 4 moves the
    calculation into `src/lib/leaderboard.ts` and should recompute seeded results through it.
