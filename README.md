# kokohmasyarakat.com

Website for the Kokoh Masyarakat tournament series: players create an account, sign up for
tournaments the organizer creates, and follow results and the series leaderboard. Everything
runs on Cloudflare (Workers, D1, R2, KV, Queues, Turnstile, Cron Triggers).

The full specification is in [`BRIEF.md`](BRIEF.md). Choices that differ from it are in
[`DECISIONS.md`](DECISIONS.md).

## Status

| Phase | What | State |
|---|---|---|
| 1 | Foundation: Workers + OpenNext, D1 schema and migrations, auth (email, Google, Turnstile, rate limits), profile with R2 avatar, layout, Bahasa Indonesia and English, seed, CI | built |
| 2 | Series and tournaments (admin) and public listing and detail pages | built |
| 3 | Registration, waitlist, emails | built |
| 4 | Results, leaderboard, player pages, users, audit log, reminder cron | built; production launch waits on the Cloudflare setup below |

## Stack

Next.js 16 (App Router, TypeScript strict) deployed to Cloudflare Workers with
`@opennextjs/cloudflare`; D1 through Drizzle ORM; Better Auth; Tailwind CSS v4; React Hook
Form with Zod; next-intl; Vitest and Playwright; pnpm.

## Run it locally

Needs Node 22 or newer and pnpm 10 (`npm install -g pnpm`).

```bash
pnpm install
cp .dev.vars.example .dev.vars          # then set AUTH_SECRET and ADMIN_INITIAL_PASSWORD
pnpm db:migrate:local                   # creates the local D1 database in .wrangler/
pnpm db:seed                            # admin + 40 players + a demo series
pnpm dev                                # http://localhost:3000
```

- `next dev` gets the D1, R2, KV and Queue bindings from `wrangler.jsonc` (local copies
  under `.wrangler/state`).
- Locally `EMAIL_PROVIDER=log`: emails are printed in the terminal and stored in the
  `dev_email_outbox` table, so verification and reset links work without an email provider.
- Turnstile uses Cloudflare's public test keys locally (always passes).
- Seeded logins: the admin from `ADMIN_EMAIL` / `ADMIN_INITIAL_PASSWORD`
  (`admin@example.com` by default), and `player01@example.com` to `player40@example.com`
  with the password `password123`.
- `pnpm db:seed -- --reset` wipes the local database and seeds again.
- `pnpm preview` builds the real Worker and runs it in the Workers runtime (closest to
  production, including the queue consumer and cron handler).

## Tests

```bash
pnpm lint && pnpm typecheck
pnpm test                               # unit tests and the registration race tests (Vitest, local D1)
pnpm exec playwright install chromium   # once
pnpm test:e2e                           # end-to-end (Playwright), needs a seeded local DB
```

## Create the Cloudflare resources (once)

Log in first: `pnpm exec wrangler login`. Then create one set for preview and one for
production, and paste every id into `wrangler.jsonc` where it says `REPLACE_WITH_...`.

```bash
# D1 databases
pnpm exec wrangler d1 create kokohmasyarakat-preview
pnpm exec wrangler d1 create kokohmasyarakat-production

# R2 buckets (avatars and cover images)
pnpm exec wrangler r2 bucket create kokohmasyarakat-media-preview
pnpm exec wrangler r2 bucket create kokohmasyarakat-media

# KV namespaces (leaderboard cache)
pnpm exec wrangler kv namespace create kokohmasyarakat-cache-preview
pnpm exec wrangler kv namespace create kokohmasyarakat-cache-production

# Queues (email delivery)
pnpm exec wrangler queues create kokohmasyarakat-email-preview
pnpm exec wrangler queues create kokohmasyarakat-email
```

In the Cloudflare dashboard:

1. **Turnstile**: Turnstile, Add widget, mode Managed, hostnames `kokohmasyarakat.com` and
   the preview `workers.dev` host. Put the site key in `TURNSTILE_SITE_KEY` in
   `wrangler.jsonc` (preview and production) and the secret with `wrangler secret put` below.
2. **Domain**: `kokohmasyarakat.com` must be a zone on this account (nameservers at the
   registrar pointing to Cloudflare). The production Worker attaches itself as a custom domain
   on deploy. Add a redirect rule `www.kokohmasyarakat.com/*` to
   `https://kokohmasyarakat.com/${1}` (301), and a proxied `AAAA www 100::` record so the rule
   can fire. Set SSL/TLS to Full (strict) and turn on Always Use HTTPS.
3. **Media domain**: connect the production bucket to `media.kokohmasyarakat.com`:
   `pnpm exec wrangler r2 bucket domain add kokohmasyarakat-media --domain media.kokohmasyarakat.com --zone-id <ZONE_ID>`.
   Turn on Images, Transformations for the zone (used for resized avatars in a later phase).
4. **Security**: Security, WAF, turn on the Cloudflare managed ruleset; Security, Bots, turn
   on Bot Fight Mode.
5. **Web Analytics**: add the site and put the token in `CF_ANALYTICS_TOKEN` (production).
6. **Optional, admin lock**: Zero Trust, Access, Applications, add a self-hosted app for
   `kokohmasyarakat.com/admin*` allowing only the organizer's email. The app checks the admin
   role on every request either way.

### Secrets

Set each secret for both environments (`--env preview` and `--env production`):

```bash
pnpm exec wrangler secret put AUTH_SECRET --env production          # openssl rand -base64 32
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY --env production
pnpm exec wrangler secret put RESEND_API_KEY --env production       # while EMAIL_PROVIDER=resend
pnpm exec wrangler secret put GOOGLE_CLIENT_ID --env production     # optional
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET --env production # optional
```

Google sign-in: in Google Cloud Console create an OAuth client (Web application) with the
redirect URI `https://kokohmasyarakat.com/api/auth/callback/google` (and the preview host's).
The button only appears when both Google values are set.

Email: verify the `kokohmasyarakat.com` domain in Resend (it gives DNS records to add in
Cloudflare). To switch to Cloudflare Email Service later, add a case in
`src/lib/email/send.ts`; nothing else changes.

## Deploy

```bash
pnpm db:migrate:production
pnpm exec opennextjs-cloudflare build && pnpm exec opennextjs-cloudflare deploy --env production

# first admin (production has no demo data; this creates only the admin)
ADMIN_EMAIL=you@example.com ADMIN_INITIAL_PASSWORD='a long password' pnpm admin:create -- --env production
```

Preview is the same with `--env preview` (`pnpm db:migrate:preview`, `pnpm deploy:preview`).
`pnpm db:seed -- --preview` fills the preview database with demo data; the seed script refuses
production.

### CI/CD

`.github/workflows/ci.yml` runs lint, type check, unit tests, a Worker build with a bundle size
check and the end-to-end tests on every push and pull request. Pull requests deploy to the
preview Worker; pushes to `main` migrate and deploy production. Add the repository secrets
`CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers" plus D1 edit) and
`CLOUDFLARE_ACCOUNT_ID`, and create GitHub environments `preview` and `production` (add a
required reviewer on `production` if deploys should wait for you).

## Configuration reference

Bindings (in `wrangler.jsonc`, per environment): `DB` (D1), `MEDIA` (R2), `CACHE` (KV),
`EMAIL_QUEUE` (Queue producer and consumer), `AUTH_RATE_LIMIT` (Rate Limiting, 5 per 60 s),
`ASSETS`, `WORKER_SELF_REFERENCE`, cron `*/15 * * * *`.

| Variable (wrangler.jsonc `vars`) | Meaning |
|---|---|
| `APP_ENV` | `development`, `preview` or `production` |
| `AUTH_URL` | Public base URL of the site |
| `EMAIL_PROVIDER` | `log` (local only) or `resend` |
| `EMAIL_FROM` | Sender, e.g. `Kokoh Masyarakat <noreply@kokohmasyarakat.com>` |
| `ADMIN_EMAIL` | The organizer's email |
| `TURNSTILE_SITE_KEY` | Public Turnstile site key |
| `MEDIA_PUBLIC_URL` | `/media` (served by the app) or `https://media.kokohmasyarakat.com` |
| `CF_ANALYTICS_TOKEN` | Cloudflare Web Analytics token, empty to disable |
| `APP_TIMEZONE` | `Asia/Jakarta` |

| Secret (`wrangler secret put`, `.dev.vars` locally) | Meaning |
|---|---|
| `AUTH_SECRET` | Signs sessions; long random string |
| `TURNSTILE_SECRET_KEY` | Turnstile secret (required outside development) |
| `RESEND_API_KEY` | Only with `EMAIL_PROVIDER=resend` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional Google sign-in |
| `ADMIN_INITIAL_PASSWORD` | Only read by the seed and admin scripts |

After changing `wrangler.jsonc`, run `pnpm cf-typegen` to refresh `cloudflare-env.d.ts`.

## Project layout

```
custom-worker.ts         Worker entry: Next.js fetch + email queue consumer + cron
src/app/                 Pages and route handlers (App Router)
src/components/          UI components (ui/ holds the shadcn-style primitives)
src/db/schema.ts         D1 schema (Drizzle); migrations in drizzle/migrations
src/lib/                 auth, email, validation, formatting, rate limits, queries
src/lib/domain/          pure rules: points tables, status changes, WIB times, admin form parsing
messages/{id,en}.json    All interface text
scripts/                 seed and create-admin
tests/unit, tests/e2e    Vitest and Playwright
```

## Organizer guide

Log in as an admin and open **Admin** in the account menu.

- **Series**: create one per season. The points table is one rule per line, for example
  `1 = 100` or `5-8 = 35`; the defaults are the ones in the brief. Choose whether all results
  or only the best N count, and the tiebreakers in order. A series in Draft is hidden from the
  public.
- **Tournaments**: new tournaments start as Draft (only admins can open the public page). Times
  are entered in WIB. Set capacity, waitlist, approval, entry fee and payment notes, and a
  points multiplier (2 for a major). Upload a cover image for the page and link previews.
- **Status** buttons on the tournament page move it along: Draft, Announced, Registration open,
  Registration closed, In progress, Completed. Cancel needs you to type CANCEL (or BATAL) and
  emails every player with an active entry. **Duplicate** copies a tournament into a new draft
  for the next event.
- **Entries** (button on the tournament page): every entry with status, payment, seed, check-in
  and notes. Confirm, reject, move to the waitlist or mark a no-show; confirming is refused when
  the tournament is full. When a confirmed player leaves before the event, the first player on
  the waitlist moves up and gets an email. **Add a player** by account email, or as a walk-in
  without an account (their results still count). **Download CSV** for a spreadsheet.
- Players join on the tournament page after accepting the rules, and can withdraw until
  registration closes. They get an email for every change to their entry.
- **Results** (button on the tournament page, once registration has closed): a row per confirmed
  player. Enter place, and optionally wins, losses, draws and score, or paste lines from a
  spreadsheet (`display_name, place, wins, losses, draws, score`) and press Fill the grid. Leave
  a row completely empty for someone who did not play. Ties share a place and skip the next ones
  (1, 2, 3, 3, 5); saving refuses places that do not add up. **Save draft** keeps it hidden;
  **Publish results** calculates points, marks the tournament completed and emails every player
  their place and points. After publishing you can still correct results: saving recomputes the
  points and is recorded in the audit log. **Recalculate** applies a changed points table.
- **Leaderboard**: on the series page (`/leaderboard` goes to the current series) and the top 10
  on the home page. It updates as soon as results change.
- **Users**: search players, see their entries, make admin or player, ban (signs them out and
  blocks login and joining; results stay) and unban. You cannot change your own account here.
- **Audit log**: every admin change, newest first, filterable by tournament or user. Open
  Details to see what changed.
- **Reminders**: about 24 hours before a tournament starts, every confirmed player gets an
  email with the time, venue and (if unpaid) the payment details. The cron runs every 15 minutes
  and sends each tournament's reminder once.

Schema changes: edit `src/db/schema.ts`, run `pnpm db:generate`, commit the new file in
`drizzle/migrations`, then `pnpm db:migrate:local`.
