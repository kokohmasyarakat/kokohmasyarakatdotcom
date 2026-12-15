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

## Phase 2

14. **Tournament status changes follow a fixed table** (`src/lib/domain/tournament-status.ts`).
    Draft, Announced (`published`), Registration open, Registration closed, In progress,
    Completed, with Cancelled possible from any status before Completed. Completed can go back
    to In progress so results can be corrected; Cancelled can only go back to Draft. The update
    is conditional on the status that was read, so two admins cannot both change it at once.

15. **Organizer-triggered emails are bilingual.** Players' language choice is a browser cookie,
    not stored on the account, so emails the organizer triggers (cancellation now, more in
    phase 3) carry Bahasa Indonesia first and English below. Storing a language per user is a
    small later change if wanted.

16. **The points table is edited as text** ("1 = 100", "5-8 = 35"), parsed into one row per
    place, and shown back grouped. The public series page explains it in plain words.

17. **Markdown is rendered with `react-markdown`**, raw HTML skipped and images not allowed,
    links open in a new tab with `nofollow`. Descriptions and rules are written only by admins,
    but they are still treated as untrusted.

18. **Link preview images use the tournament cover** when one is uploaded. A generated image
    per tournament (Next.js `ImageResponse`) would add a large WebAssembly renderer to the
    Worker bundle, so it is left out for now.

19. **Draft tournaments and series return 404 to the public** but render for admins, so the
    organizer can preview a page before announcing it. They are marked `noindex` and left out of
    the sitemap, which is built per request from D1.

20. **The audit log also records series and tournament changes** (create, edit, status, cover,
    duplicate), not only entries and results. Each record is written in the same `db.batch()`
    as the change.

21. **The tournament page showed a "registration opens here soon" note** in phase 2; phase 3
    replaced it with the Join button and confirmation step.

## Phase 3

22. **Capacity is decided inside one SQL statement** (`src/lib/registration.ts`). D1 has no
    interactive transactions but runs one statement at a time, so joining is a single
    `INSERT ... SELECT` that counts confirmed entries and picks confirmed, pending or waitlisted;
    withdrawing and promoting the next waitlisted player are one `db.batch()`. The integration
    test runs 30 players joining 5 places at once against a local D1 and gets exactly 5.

23. **The waitlist moves up when a confirmed player withdraws, is rejected or is moved to the
    waitlist**, not when they are marked a no-show (that happens at the event). With approval on,
    the promoted player goes to "waiting for approval" rather than straight to confirmed.

24. **A player can join again after withdrawing**, and goes to the back. A rejected or no-show
    player cannot rejoin on their own; the admin can re-add them.

25. **Admins can add players over capacity** ("Add player"), because at the venue the organizer
    decides. Approving a pending or waitlisted entry still respects capacity.

26. **Walk-ins get a placeholder account** with no password and an unreachable `.invalid` email,
    so their results and leaderboard points work like everyone else's. They are skipped by all
    emails and their email is left out of the CSV. Merging a walk-in into a real account later
    is not built.

27. **Entry emails are bilingual** like the cancellation email (see 15), and include the fee and
    payment instructions while the entry is unpaid.

28. **Join is rate limited per player** with the same Workers rate limit binding as auth.

29. **The CSV neutralises spreadsheet formulas** (cells starting with `=`, `+`, `-` or `@` get a
    leading quote), starts with a UTF-8 byte order mark for Excel, and gives times in WIB.

## Phase 4

30. **One ranking module** (`src/lib/leaderboard.ts`) holds the points formula, place validation
    and the leaderboard ordering; the admin, the public pages and the seed all use it. Points are
    stored on each result when published, so a later change to the points table does not move
    old results until the admin presses Recalculate.

31. **The leaderboard cache key comes from D1**: `leaderboard:<series>:v<version>`, where the
    version combines the series' `updated_at`, the newest tournament `updated_at` and the count
    of published results. Every results action touches the tournament, so a change shows at once
    without deleting keys. Entries live 10 minutes, which is also the most a renamed display name
    or new avatar can lag on the leaderboard.

32. **Places use competition ranking** (1, 2, 3, 3, 5) and saving refuses anything else. Players
    still level after every tiebreaker share a rank. Rank change compares with the board before
    the latest published tournament; a player not on that board shows "New".

33. **A completely empty row means the player did not play** and gets no result and no points.
    Participation points go to everyone with a place outside the table.

34. **Publishing marks the tournament completed** and is claimed with a conditional update, so a
    double click or two admins cannot email players twice. Tournaments without a series use the
    default points table.

35. **The reminder is claimed before any email is sent** (one conditional update sets
    `reminder_sent_at`), so overlapping cron runs send nothing twice. A failed send is not
    retried; the queue already retries delivery.

36. **Ban deletes the user's sessions** so it takes effect immediately. Admins cannot ban or
    demote themselves, which keeps at least the acting admin in place.

37. **The users list shows at most 100 rows**; search narrows it. Player pages never show email,
    phone or full name, and deleted accounts appear as "Former player" without a link.


## SEO, GEO and AEO

38. **One metadata helper (`pageMetadata`)** sets title, description, canonical, Open Graph and X
    tags. Next.js replaces a parent's `openGraph` instead of merging it, so every page sets the full set.

39. **English is the default language** (owner decision, 2026-12-14; it was Bahasa Indonesia).
    The language lives in a cookie, not the URL, so visitors without a choice, crawlers, link
    previews, OG images and `/llms.txt` all get English; there are no separate Indonesian URLs and
    therefore no hreflang. Visitors who picked Indonesian keep it through their cookie.

40. **OG images are drawn per request with next/og and cached** in the Cloudflare cache under a hash of
    what the card shows, so a data change draws a new image. Fonts (Inter, OFL) are static assets,
    not bundled. Geist was dropped because the image renderer spaced its words unevenly. Drafts and
    unknown pages get the site card, so a preview never reveals an unpublished tournament.
    Platforms cache images by URL, so a changed card can take a while to show on Facebook or WhatsApp.

41. **Structured data only describes what the page shows**: SportsEvent, EventSeries, ProfilePage
    (display name, city, avatar only), FAQPage (the FAQ on /about), ItemList, BreadcrumbList,
    Organization and WebSite. `/llms.txt` gives answer engines the schedule, series, results and FAQ.

42. **AI crawlers are allowed by name** in robots.txt (search and training bots alike); restricting
    training bots is an owner decision and a one-line change in `src/app/robots.ts`.

## Admin editing, sponsors and the home page (2026-12-15)

43. **Site text is edited in the database, not in code.** `site_texts` holds admin edits of a short
    list of messages (home headline and intro, about, rules, privacy, terms) per language; the
    request config merges them over `messages/<locale>.json`. An empty box or the original text
    removes the row. These texts render with `t.raw`, so `{` or `'` typed by an admin cannot break
    a page, and line breaks are kept.

44. **Sponsors are a table with an R2 logo** (`sponsors/<id>/`), an order number and a show/hide
    switch. The home page lists shown sponsors and hides the section when there are none. Sponsor
    links carry `rel="sponsored noopener noreferrer"`.

45. **Admins edit player profiles with the player's own form and rules** (`saveProfile` in
    `src/lib/profile.ts`), written to the audit log.

46. **The home page leads with the league**: the current series (status, season, description,
    tournament and player counts) beside its top-10 leaderboard, public without login.
