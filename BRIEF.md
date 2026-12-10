# Build brief: kokohmasyarakat.com

A website for running a series of tournaments. Players create an account, sign up
for tournaments that the organizer creates, and follow the results and the series
leaderboard. One organizer (the site owner) runs everything from an admin area.

This brief is written for a coding agent (Codex) building the site from an empty
repository. Build it in the phases in section 12, and stop at the end of each phase
with a working, tested app.

**Everything runs on Cloudflare**: the app on Workers, the database on D1, files on
R2, bot protection with Turnstile, scheduled jobs with Cron Triggers, and the domain's
DNS on Cloudflare. Section 7 has the full stack.

---

## 1. Goals

1. Players can register, verify their email, log in, reset their password and edit
   their profile.
2. The organizer creates series and tournaments, opens and closes registration,
   approves entries, records results and publishes them.
3. Players join a tournament through the website and see their status.
4. Anyone (logged in or not) can see tournaments, entrant lists, results and the
   leaderboards.
5. The site works well on a phone, because most players will open it from a
   WhatsApp or Instagram link.

### Not in scope for version 1
- Online payments (entry fees are tracked by hand, see 5.4).
- Live match brackets with automatic advancement (results are entered per
  tournament; brackets are a later phase, see 12, phase 5).
- Native mobile apps.
- Chat or messaging between players.

---

## 2. Users and roles

| Role | Who | Can do |
|---|---|---|
| Visitor | Anyone, not logged in | Browse tournaments, entrant lists, results, leaderboards, player profiles |
| Player | Registered, email verified | Everything a visitor can, plus join or withdraw from tournaments, edit own profile |
| Admin (organizer) | The site owner, plus any helpers the owner promotes | Everything, through `/admin` |

- The first admin is created by a seed script from environment variables
  (`ADMIN_EMAIL`, `ADMIN_INITIAL_PASSWORD`), never hard coded.
- An admin can promote or demote other users to admin from the admin area. An admin
  cannot demote themselves if they are the last admin.

---

## 3. Core concepts (domain model)

- **Series**: a season or circuit, for example "Kokoh Masyarakat Series 2027". Has
  its own points table and its own overall leaderboard.
- **Tournament**: one event inside a series (or standalone, with no series). Has a
  date, venue, format, capacity and registration window.
- **Registration (entry)**: a player's request to play in a tournament. Has a status.
- **Result**: a player's final placing in a tournament, plus optional stats.
- **Points table**: maps final placing to series points (for example 1st = 100,
  2nd = 75). Defined per series so it can change between seasons.
- **Leaderboard**: computed from published results. One per series, plus a results
  table per tournament.

Version 1 is for **individual players**. Design the schema so teams can be added
later (see 4, `entrant` note), but do not build team features now.

---

## 4. Data model

Use Cloudflare D1 (SQLite) through Drizzle ORM. All tables have `id` (text, a
UUID from `crypto.randomUUID()`), `created_at`, `updated_at`.

SQLite rules that apply to every table below:
- Timestamps are integers (Unix milliseconds, UTC) using Drizzle's
  `integer({ mode: "timestamp_ms" })`.
- Booleans are integers (Drizzle `integer({ mode: "boolean" })`).
- JSON fields (`points_table`, `tiebreakers`, audit `before`/`after`) are text
  columns with Drizzle `text({ mode: "json" })`, validated with Zod on read and
  write.
- Enums are text columns with a `CHECK` constraint, and a TypeScript union type.
- Decimals: store `points_multiplier` as an integer in hundredths (100 = 1.0x,
  200 = 2.0x) and `score` as a real. Never use floats for money.
- Add indexes for every foreign key and for the columns used to filter lists
  (`tournaments.status`, `tournaments.starts_at`, `registrations.status`).
- Turn on foreign key enforcement and use `ON DELETE` rules on purpose
  (results and registrations are never cascaded away when a user is anonymised).

### users
- `email` (unique, lowercased), `email_verified_at`
- `password_hash` (handled by the auth library)
- `name` (full name, required), `display_name` (unique, shown publicly, 3 to 30
  characters, letters, numbers, `_` and `.`)
- `phone` (optional, private, E.164 format, used only by the organizer to contact)
- `city` (optional), `avatar_url` (optional)
- `role`: `player` | `admin`
- `is_banned` (boolean), `banned_reason`

### series
- `name`, `slug` (unique), `description`, `season_year`
- `status`: `draft` | `active` | `completed` | `archived`
- `points_table`: JSON array of `{ place: number, points: number }`, plus
  `participation_points` (points for anyone who played but placed outside the
  table, default 0)
- `counting_rule`: `all` | `best_n` with `best_n_count` (for example, only a
  player's best 5 results count)
- `tiebreakers`: ordered list, default `[ "most_wins", "best_single_finish",
  "most_events_played", "earliest_registration" ]`

### tournaments
- `series_id` (nullable), `name`, `slug` (unique), `description` (Markdown)
- `starts_at`, `ends_at` (stored in UTC, shown in `Asia/Jakarta`)
- `venue_name`, `venue_address`, `venue_map_url` (all optional, or `is_online`)
- `format`: free text label for now (for example "Swiss, 5 rounds"), plus
  `rules` (Markdown)
- `capacity` (nullable means unlimited), `waitlist_enabled` (boolean)
- `registration_opens_at`, `registration_closes_at`
- `requires_approval` (boolean): if true, entries start as `pending`
- `entry_fee_amount` (integer, IDR, nullable), `entry_fee_notes` (for example the
  bank transfer details shown to players)
- `points_multiplier` (integer hundredths, default 100 = 1.0x, so a "major" can
  be worth 200 = 2x)
- `status`: `draft` | `published` | `registration_open` | `registration_closed` |
  `in_progress` | `completed` | `cancelled`
- `results_published_at` (nullable)
- `cover_image_url` (optional)

### registrations
- `tournament_id`, `user_id`, unique together
- `status`: `pending` | `confirmed` | `waitlisted` | `withdrawn` | `rejected` |
  `no_show`
- `waitlist_position` (nullable)
- `payment_status`: `not_required` | `unpaid` | `paid` | `refunded`
- `seed` (nullable integer), `player_note` (optional text from the player),
  `admin_note` (private)
- `checked_in_at` (nullable)

### results
- `tournament_id`, `user_id`, unique together
- `place` (integer, ties allowed: two players can share 3rd)
- `wins`, `losses`, `draws` (optional integers)
- `score` (optional decimal, for games scored by points)
- `points_awarded` (computed and stored when results are published, so a later
  change to the points table does not silently rewrite history; recompute only
  through an explicit admin action)

### audit_log
- `actor_user_id`, `action` (for example `registration.approved`,
  `result.updated`), `entity_type`, `entity_id`, `before` JSON, `after` JSON

### Future proofing
Add an `entrant` concept later (a user or a team). For now, keep `user_id` on
registrations and results, and keep all leaderboard logic in one module so it is
easy to change.

---

## 5. Features in detail

### 5.1 Accounts
- Sign up with email and password. Also offer "Continue with Google".
- Email verification is required before joining a tournament. Unverified users can
  log in and browse, and see a banner asking them to verify.
- Log in, log out, "forgot password" (emailed link, expires in 1 hour), change
  password, change email (re-verify).
- Profile page: edit name, display name, phone, city, avatar.
- Public player page at `/players/[display_name]`: display name, city, avatar,
  series standings, tournament history with places. Never show email or phone.
- Delete account: anonymises the user (display name becomes "Former player",
  personal fields cleared) but keeps results so leaderboards stay correct.
- Rate limit login, sign up and password reset (for example 5 attempts per 15
  minutes per IP and per email) with the Workers Rate Limiting binding.
- Cloudflare Turnstile (invisible or managed mode) on sign up, log in and forgot
  password, verified on the server.

### 5.2 Browsing (public)
- Home: next upcoming tournament, open registrations, current series leaderboard
  top 10, latest results.
- `/tournaments`: list with filters (upcoming, open for registration, past) and by
  series.
- `/tournaments/[slug]`: details, rules, schedule, venue with map link, capacity
  ("18 / 32 spots taken"), registration window, entrant list (confirmed players by
  display name), results once published.
- `/series/[slug]`: description, list of its tournaments, full leaderboard, points
  table explained in plain words.
- `/leaderboard`: redirects to the active series leaderboard.

### 5.3 Joining a tournament (player)
- "Join" button is shown when the tournament is `registration_open`, now is inside
  the registration window, and the player is logged in and verified.
- Show a confirmation step with the rules, entry fee and payment notes, and a
  checkbox to accept the rules.
- Resulting status:
  - spot available and no approval needed: `confirmed`
  - approval needed: `pending`
  - full and waitlist enabled: `waitlisted` with a position
  - full and no waitlist: button is disabled with "Tournament full"
- **Capacity must be safe under concurrency.** Two players clicking at the same time
  for the last spot must not both get `confirmed`. D1 has no interactive
  transactions or row locks, but it runs each statement on a database one at a
  time, so make the decision inside **one SQL statement**: a conditional
  `INSERT ... SELECT ... WHERE (SELECT COUNT(*) FROM registrations WHERE
  tournament_id = ? AND status = 'confirmed') < capacity`, then read back which
  status was written (insert as `waitlisted` when the confirmed insert wrote no
  row). Use `db.batch()` for any other multi-statement change that must succeed or
  fail together (for example withdraw plus waitlist promotion). Test the race with
  many parallel requests against local D1.
- Player can withdraw until registration closes. Withdrawing a confirmed spot
  promotes the first waitlisted player automatically and emails them.
- "My tournaments" page: upcoming and past entries with status and payment status.
- Emails: entry received, entry confirmed, moved off waitlist, entry rejected,
  reminder 24 hours before start, results published.
- Emails are sent through a Cloudflare Queue (the request puts a message on the
  queue, a queue consumer sends it and retries on failure), so a slow email
  provider never slows down or breaks a page.
- The 24 hour reminder runs from a Cron Trigger (for example every 15 minutes) that
  finds tournaments starting in the next 24 hours whose reminder has not been sent
  yet, and records that it was sent so it is never sent twice.

### 5.4 Admin area (`/admin`, admins only)
- **Dashboard**: upcoming tournaments, pending approvals count, unpaid entries
  count, recent sign ups.
- **Series**: create, edit, set points table, counting rule and tiebreakers,
  change status.
- **Tournaments**: create, edit, duplicate (to make the next event fast), change
  status, cancel (emails all entrants).
- **Entries** for a tournament: table with search and filters; approve, reject,
  move to waitlist, mark paid or unpaid, set seed, check in, mark no-show, add a
  player manually (by email, or create a placeholder account for walk-ins), export
  to CSV.
- **Results** for a tournament: grid of confirmed and checked-in players; enter
  place, wins, losses, draws, score. Support bulk paste from a spreadsheet (CSV with
  `display_name,place,wins,losses,draws,score`). Validate before saving (every
  player has a place, places make sense, no unknown players).
  - Results are saved as a draft first. A "Publish results" button computes points,
    stores `points_awarded`, sets `results_published_at` and emails players.
  - Editing after publishing is allowed, writes to the audit log, and recomputes
    that tournament's points.
- **Users**: search, view, ban or unban, promote to admin, see a user's entries.
- **Audit log**: read-only list, filterable by tournament or user.

### 5.5 Leaderboard rules
- A player's series total = sum over that series' tournaments with published results
  of `points_awarded`, where
  `points_awarded = round((points_table[place] or participation_points) * points_multiplier)`.
- Ties in place share the points for that place (two players tied for 3rd both get
  3rd place points; the next place is 5th).
- If `counting_rule = best_n`, only the player's best N results count. Show both the
  counted total and the number of events played.
- Order by total points, then the series tiebreakers in order. If still tied, show
  the same rank (1, 2, 2, 4).
- Leaderboard columns: rank, player (link), events played, wins (1st places), best
  finish, total points, and a rank change arrow compared with before the most recent
  tournament.
- Tournament results table: place, player, wins/losses/draws, score, points awarded.
- Put all ranking logic in one pure module (for example `lib/leaderboard.ts`) with
  thorough unit tests, including ties, best N, multipliers and players with zero
  events.
- Cache leaderboards in Workers KV (key per series, for example
  `leaderboard:<series_id>:v<version>`), and invalidate by bumping the version when
  results are published or edited.

---

## 6. Pages and routes

Public: `/`, `/tournaments`, `/tournaments/[slug]`, `/series/[slug]`,
`/leaderboard`, `/players/[displayName]`, `/about`, `/rules` (general),
`/privacy`, `/terms`.

Auth: `/login`, `/register`, `/verify-email`, `/forgot-password`,
`/reset-password`.

Player: `/me` (profile), `/me/tournaments`, `/me/settings`.

Admin: `/admin`, `/admin/series`, `/admin/series/[id]`, `/admin/tournaments`,
`/admin/tournaments/new`, `/admin/tournaments/[id]`, `/admin/tournaments/[id]/entries`,
`/admin/tournaments/[id]/results`, `/admin/users`, `/admin/audit`.

---

## 7. Tech stack (Cloudflare)

Use this unless there is a strong reason not to; if you deviate, say why in
`DECISIONS.md`. Check the current Cloudflare and OpenNext documentation before
setting up, because these products change often.

- **Framework**: Next.js (latest version supported by the OpenNext Cloudflare
  adapter, App Router) with TypeScript, strict mode.
- **Hosting**: Cloudflare Workers, deployed with `@opennextjs/cloudflare` and
  Wrangler (not Cloudflare Pages, and not the Edge runtime: use the Node.js runtime
  with the `nodejs_compat` compatibility flag). Read bindings on the server with
  `getCloudflareContext()`.
- **Database**: Cloudflare D1 (one database for production, one for preview, local
  D1 for development and tests).
- **ORM and migrations**: Drizzle ORM (`drizzle-orm/d1`). Generate migration files
  with `drizzle-kit`, commit them, and apply them with
  `wrangler d1 migrations apply`.
- **Auth**: Better Auth with its Drizzle adapter on D1, email and password plus
  Google OAuth, database sessions in HTTP-only, secure, SameSite=Lax cookies.
  Password hashing must work inside Workers (use the library's default scrypt or a
  WebCrypto based hash; native bcrypt or argon2 modules do not run on Workers).
- **Bot protection**: Cloudflare Turnstile on public auth forms.
- **Rate limiting**: Workers Rate Limiting binding.
- **Files**: avatars and tournament cover images in an R2 bucket, uploaded through
  the app (images only, max 2 MB, checked by content type and size on the server),
  served from a custom domain on the bucket (for example
  `media.kokohmasyarakat.com`) with Cloudflare Image Transformations for resizing.
- **Cache**: Workers KV for leaderboards; also the OpenNext incremental cache if
  the adapter needs one.
- **Background work**: Cloudflare Queues for email sending, Cron Triggers for
  reminders. If OpenNext cannot host the queue consumer and cron handler in the
  same Worker, put them in a small second Worker in the same repository that
  shares the D1 binding.
- **Email**: Cloudflare Email Service if it is available on the account for sending
  to any address; otherwise Resend. Templates with React Email. Hide the provider
  behind one `sendEmail()` function so it can be swapped.
- **UI**: Tailwind CSS and shadcn/ui. Mobile first.
- **Forms and validation**: React Hook Form with Zod; the same Zod schemas validate
  on the server.
- **Domain and DNS**: `kokohmasyarakat.com` on Cloudflare DNS, attached to the
  Worker as a custom domain; `www` redirects to the apex with a Cloudflare redirect
  rule. SSL mode Full (strict), "Always Use HTTPS" on.
- **Analytics**: Cloudflare Web Analytics (no cookie banner needed).
- **Tests**: Vitest for unit tests (with `@cloudflare/vitest-pool-workers` for code
  that touches bindings), Playwright for end-to-end tests against `wrangler dev`
  or the OpenNext preview.
- **CI/CD**: GitHub Actions running lint, type check and tests, then
  `wrangler d1 migrations apply` and deploy, on push to `main`; preview deploys on
  pull requests to a separate preview Worker with its own D1 database.
- **Package manager**: pnpm.

### Configuration
- `wrangler.jsonc` declares every binding: `DB` (D1), `MEDIA` (R2), `CACHE` (KV),
  `EMAIL_QUEUE` (Queue), `AUTH_RATE_LIMIT` (Rate Limiting), and the cron schedule,
  with separate `env.preview` and `env.production` sections.
- Secrets are set with `wrangler secret put` (and `.dev.vars` locally, which is
  git ignored): `AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY` (only if Resend is used),
  `ADMIN_INITIAL_PASSWORD`.
- Plain variables in `wrangler.jsonc`: `AUTH_URL`, `EMAIL_FROM`, `ADMIN_EMAIL`,
  `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `MEDIA_PUBLIC_URL`, `APP_TIMEZONE=Asia/Jakarta`.
- Commit a `.dev.vars.example` listing every secret with no values. Never commit
  real values.
- Generate binding types with `wrangler types` and commit the result.

### Limits to design around
- Keep each request well inside the Workers CPU time limit: no heavy work in a
  request; compute leaderboards with SQL plus the pure ranking module, and cache.
- The Worker bundle has a size limit; avoid large dependencies and check the
  bundle size in CI.
- D1 has a per-database size limit and single-writer throughput; that is far more
  than this site needs, but keep queries indexed and batched.

---

## 8. Language, time and money

- Default language is **Bahasa Indonesia**, with English as a second language
  (language switch in the header). Use `next-intl` or similar, with all text in
  message files, not hard coded.
- All times are stored in UTC and shown in `Asia/Jakarta` (WIB), for example
  "Sabtu, 14 Feb 2027, 19.00 WIB".
- Money is IDR stored as integers, shown as "Rp 50.000".

---

## 9. Security and privacy requirements

- Every admin route and server action checks the role on the server. Hiding a
  button is not security.
- Optionally protect `/admin` a second time with Cloudflare Access (a free Zero
  Trust policy that only lets the organizer's email reach it); the app's own role
  check stays in place either way.
- Every player action checks that the player owns the record they are changing.
- Validate all input on the server with Zod.
- CSRF protection on all mutations (the framework's server actions or tokens).
- Rate limiting on auth endpoints and the join action.
- Passwords: minimum 8 characters, hashed by the auth library with a hash that
  runs on Workers (scrypt or WebCrypto PBKDF2 with a high iteration count).
- Public pages never show email, phone or admin notes.
- Security headers: CSP (allowing Turnstile and Web Analytics), HSTS,
  X-Content-Type-Options, Referrer-Policy.
- Cloudflare WAF managed rules and Bot Fight Mode on the zone.
- Audit log for every admin change to entries and results.
- Basic privacy policy and terms pages (placeholder text the owner will edit).

---

## 10. Quality requirements

- Lighthouse on mobile: performance 90 or above, accessibility 95 or above on public
  pages.
- Accessible forms (labels, error messages linked to fields, keyboard navigation).
- Good link previews: Open Graph title, description and image per tournament and
  series page (these links will be shared on WhatsApp and Instagram).
- SEO: sitemap.xml, robots.txt, structured data (`SportsEvent`) on tournament pages.
- Empty states and loading states everywhere (no blank tables).
- Error pages: 404 and 500 in both languages.

---

## 11. Testing (required, not optional)

Unit tests:
- Leaderboard calculation: ties, best N, multipliers, participation points,
  tiebreakers, zero-event players.
- Registration state machine: every allowed and disallowed transition.
- Capacity and waitlist: last spot race, promotion after withdrawal.

End-to-end tests (Playwright):
1. A visitor signs up, verifies email (use a test inbox or capture the email in
   test mode), joins a tournament and sees it under "My tournaments".
2. The tournament fills up; the next player is waitlisted; a confirmed player
   withdraws; the waitlisted player is promoted.
3. The admin creates a series and a tournament, approves entries, enters results,
   publishes them, and the series leaderboard shows the right order and points.
4. A player cannot reach `/admin` or any admin action.

Seed script (`pnpm db:seed`, runs against local D1, and against preview with a
flag; never against production by accident): one admin, 40 fake players, one series with 4
tournaments (2 completed with results, 1 open, 1 draft), so every page has data in
development.

---

## 12. Build phases

Stop after each phase with the app running, tests passing and a short summary of
what was built and what is next.

1. **Foundation**: project setup on Workers with OpenNext, `wrangler.jsonc` with
   all bindings, D1 schema and migrations, auth (sign up, verify, log in, reset,
   Google, Turnstile, rate limits), profile with R2 avatar upload, layout, language
   switch, seed script, CI deploying a preview Worker.
2. **Tournaments**: admin creates series and tournaments; public listing and detail
   pages.
3. **Registration**: join, withdraw, approval, capacity, waitlist, "My tournaments",
   admin entries table, CSV export, emails.
4. **Results and leaderboard**: admin results entry and bulk paste, publish flow,
   points calculation, tournament results, series leaderboard with KV cache, player
   pages, audit log, reminder cron, production deploy on `kokohmasyarakat.com`.
5. **Later (do not build until asked)**: brackets with match-by-match results, teams,
   online payment (for example Midtrans or Xendit for Indonesian payment methods),
   check-in by QR code, WhatsApp notifications.

---

## 13. Deliverables

- The source code in a Git repository with a clear README: how to run locally, how
  to run tests, how to create the Cloudflare resources (D1, R2, KV, Queue, Turnstile
  widget) with exact `wrangler` commands, how to deploy, and every binding, secret
  and variable.
- D1 migrations committed.
- `.dev.vars.example` with every secret and no real values.
- A short `DECISIONS.md` noting any choices that differ from this brief.

---

## 14. Open questions for the owner (answer before or during phase 1)

Codex should use the defaults in brackets if there is no answer yet.

1. What game or sport are the tournaments for? [generic; format is a text label]
2. Individual players only, or teams too? [individual only in version 1]
3. Points per place for the first series? [1st 100, 2nd 75, 3rd 60, 4th 50, 5th to
   8th 35, 9th to 16th 20, participation 5]
4. Do all results count, or only a player's best few? [all]
5. Entry fees: is there one, and how is it paid? [optional, paid by bank transfer,
   marked paid by the admin]
6. Should entries need admin approval? [no, first come first served]
7. Login options: email and Google only, or also phone number (WhatsApp OTP)?
   [email and Google]
8. Brand: logo, colours and fonts? [clean neutral theme with one accent colour,
   easy to change in one theme file]
9. Is the domain already on your Cloudflare account? [assume yes; if not, add the
   site to Cloudflare and change the nameservers at the registrar first]
10. Which Cloudflare plan? [Workers Paid ($5 a month), because Queues and the higher
    CPU limits need it; everything else fits in free tiers at this size]
