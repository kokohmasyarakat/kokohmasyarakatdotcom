/**
 * Seeds a D1 database with demo data so every page has something to show (BRIEF 11).
 *
 *   pnpm db:seed                    local D1 (default); refuses if users already exist
 *   pnpm db:seed -- --reset         local D1, wipes all rows first
 *   pnpm db:seed -- --preview       the preview D1 (remote); needs `wrangler login`
 *
 * It never targets production: there is no flag for it, and it stops if --env production
 * is passed in any form.
 *
 * Creates: one admin (ADMIN_EMAIL / ADMIN_INITIAL_PASSWORD from the environment or .dev.vars),
 * 40 players (player01@example.com ... player40@example.com, password "password123"),
 * one active series with 4 tournaments: 2 completed with published results, 1 open, 1 draft.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword } from "better-auth/crypto";
import { DEFAULT_BONUS_POINTS } from "../src/db/schema";
import { placeOfPlacement, placementFromPlace, pointsFor } from "../src/lib/leaderboard";

const args = process.argv.slice(2);
if (args.some((a) => a.includes("production"))) {
  console.error("Refusing to seed production.");
  process.exit(1);
}
const preview = args.includes("--preview");
const reset = args.includes("--reset");
const root = join(import.meta.dirname, "..");

function devVars(): Record<string, string> {
  const file = join(root, ".dev.vars");
  if (!existsSync(file)) return {};
  return Object.fromEntries(
    readFileSync(file, "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && l.includes("="))
      .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)]),
  );
}

const vars = { ...devVars(), ...process.env };
const adminEmail = (vars.ADMIN_EMAIL || "admin@example.com").toLowerCase();
const adminPassword = vars.ADMIN_INITIAL_PASSWORD ?? "";
if (!adminPassword || adminPassword.length < 8) {
  console.error("Set ADMIN_INITIAL_PASSWORD (8+ characters) in .dev.vars or the environment.");
  process.exit(1);
}

const wranglerArgs = preview ? ["--remote", "--env", "preview"] : ["--local"];
function wrangler(extra: string[]) {
  return execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", ...wranglerArgs, ...extra], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
}

const q = (v: unknown): string => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "1" : "0";
  if (v instanceof Date) return String(v.getTime());
  if (typeof v === "object") return q(JSON.stringify(v));
  return `'${String(v).replace(/'/g, "''")}'`;
};
const insert = (table: string, row: Record<string, unknown>) =>
  `INSERT INTO ${table} (${Object.keys(row).join(", ")}) VALUES (${Object.values(row).map(q).join(", ")});`;

// Deterministic pseudo-random numbers so the demo data is the same on every run.
let state = 20270214;
const rand = () => ((state = (state * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const shuffle = <T,>(xs: T[]) => xs.map((x) => [rand(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x);

const FIRST = ["Budi", "Siti", "Agus", "Dewi", "Rizky", "Putri", "Andi", "Rina", "Fajar", "Ayu", "Dimas", "Nadia", "Yoga", "Intan", "Hendra", "Maya", "Bayu", "Lestari", "Arif", "Wulan"];
const LAST = ["Santoso", "Wijaya", "Pratama", "Saputra", "Hidayat", "Kurniawan", "Lestari", "Nugroho", "Setiawan", "Halim"];
const CITIES = ["Jakarta", "Bandung", "Surabaya", "Bekasi", "Tangerang", "Depok", "Bogor", "Yogyakarta", null];

async function main() {
  const existing = JSON.parse(wrangler(["--json", "--command", "SELECT COUNT(*) AS n FROM users"]));
  const count = existing?.[0]?.results?.[0]?.n ?? 0;
  if (count > 0 && !reset) {
    console.error(`The database already has ${count} users. Run with --reset to wipe it first.`);
    process.exit(1);
  }

  const sql: string[] = [];
  if (reset) {
    for (const t of ["analytics_events", "visitor_links", "consents", "content_pages", "site_settings", "audit_log", "results", "registrations", "tournaments", "series", "sessions", "accounts", "verifications", "dev_email_outbox", "sponsors", "users"]) {
      sql.push(`DELETE FROM ${t};`);
    }
  }

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const stamp = { created_at: now, updated_at: now };

  const addUser = async (u: { name: string; displayName: string; email: string; role: "admin" | "player"; city?: string | null; password: string; createdAt?: number }) => {
    const id = crypto.randomUUID();
    sql.push(insert("users", { id, name: u.name, email: u.email, email_verified: true, display_name: u.displayName, city: u.city ?? null, role: u.role, banned: false, ...stamp, ...(u.createdAt ? { created_at: u.createdAt } : {}) }));
    sql.push(insert("accounts", { id: crypto.randomUUID(), account_id: id, provider_id: "credential", user_id: id, password: await hashPassword(u.password), ...stamp }));
    return id;
  };

  await addUser({ name: "Organizer", displayName: "organizer", email: adminEmail, role: "admin", password: adminPassword });

  const playerPassword = "password123";
  const players: string[] = [];
  for (let i = 1; i <= 40; i++) {
    const first = FIRST[(i - 1) % FIRST.length]!;
    const last = LAST[Math.floor(rand() * LAST.length)]!;
    players.push(
      await addUser({
        name: `${first} ${last}`,
        displayName: `${first.toLowerCase()}${i}`,
        email: `player${String(i).padStart(2, "0")}@example.com`,
        role: "player",
        city: CITIES[Math.floor(rand() * CITIES.length)] ?? null,
        password: playerPassword,
        // Spread sign-ups over the last 75 days so the analytics funnel has a shape.
        createdAt: now - Math.floor(rand() * 75) * day,
      }),
    );
  }

  const seriesId = crypto.randomUUID();
  sql.push(insert("series", {
    id: seriesId, name: "Kokoh Masyarakat Series 2027", slug: "series-2027", description: "Seri pertama Kokoh Masyarakat.",
    season_year: 2027, season: "2027/2028", status: "active", points_table: [], participation_points: 0, counting_rule: "best_n",
    best_n_count: 3, tiebreakers: ["most_wins", "best_single_finish"], ...stamp,
  }));

  // Open #2 shows a custom bonus table; the rest use the default.
  const bonusFor = (n: number) => (n === 2 ? { champion: 200, runnerUp: 100, top4: 50, top8: 20, top16: 5 } : DEFAULT_BONUS_POINTS);
  const tournament = (n: number, status: string, startsAt: number, extra: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID();
    sql.push(insert("tournaments", {
      id, series_id: seriesId, name: `Kokoh Masyarakat Open #${n}`, slug: `open-${n}`,
      description: `Turnamen ke-${n} dalam seri 2027.`, starts_at: startsAt, ends_at: startsAt + 6 * 60 * 60 * 1000,
      is_online: false, venue_name: "GOR Kokoh", venue_address: "Jl. Contoh No. 1, Jakarta", venue_map_url: "https://maps.google.com/?q=Jakarta",
      format: "Swiss, 5 ronde", rules: "Peraturan standar seri.", capacity: 32, waitlist_enabled: true,
      registration_opens_at: startsAt - 21 * day, registration_closes_at: startsAt - day, requires_approval: false,
      entry_fee_amount: 50000, entry_fee_notes: "Transfer ke BCA 1234567890 a.n. Kokoh Masyarakat.", bonus_points: bonusFor(n),
      status, ...stamp, ...extra,
    }));
    return id;
  };

  // Two completed tournaments with published results, points from src/lib/leaderboard.ts.
  for (const [n, daysAgo] of [[1, 60], [2, 30]] as const) {
    const startsAt = now - daysAgo * day;
    const id = tournament(n, "completed", startsAt, { results_published_at: startsAt + day });
    const field = shuffle(players).slice(0, 24);
    const placements = field.map((_, i) => placementFromPlace(i + 1));
    field.forEach((userId, i) => {
      const placement = placements[i]!;
      const place = placeOfPlacement(placement, placements);
      const record = { place, placement, wins: Math.max(0, 5 - Math.floor(i / 5)), losses: Math.min(5, Math.floor(i / 5)), noShowLosses: i % 7 === 6 ? 1 : 0 };
      sql.push(insert("registrations", { id: crypto.randomUUID(), tournament_id: id, user_id: userId, status: "confirmed", payment_status: "paid", checked_in_at: startsAt, ...stamp }));
      sql.push(insert("results", {
        id: crypto.randomUUID(), tournament_id: id, user_id: userId, place, placement, wins: record.wins,
        losses: record.losses, no_show_losses: record.noShowLosses, score: null, points_awarded: pointsFor(record, bonusFor(n), field.length), ...stamp,
      }));
    });
  }

  const openId = tournament(3, "registration_open", now + 14 * day, { registration_opens_at: now - 7 * day, registration_closes_at: now + 13 * day });
  shuffle(players).slice(0, 18).forEach((userId) => {
    sql.push(insert("registrations", { id: crypto.randomUUID(), tournament_id: openId, user_id: userId, status: "confirmed", payment_status: rand() > 0.4 ? "paid" : "unpaid", ...stamp }));
  });
  tournament(4, "draft", now + 45 * day);

  sql.push(insert("sponsors", { id: crypto.randomUUID(), name: "Toko Kartu Kokoh", website_url: "https://example.com", level: "title", weight: 4, sort_order: 0, active: true, ...stamp }));
  sql.push(insert("sponsors", { id: crypto.randomUUID(), name: "Marvel TCG", website_url: null, level: "partner", weight: 2, sort_order: 0, active: true, ...stamp }));

  seedDashboard(sql, { now, day, players, stamp });

  const file = join(root, "scripts", ".seed.sql");
  writeFileSync(file, sql.join("\n") + "\n");
  wrangler(["--file", file, "--yes"]);
  console.log(`Seeded ${preview ? "preview" : "local"} D1: 1 admin (${adminEmail}), 40 players, 1 series, 4 tournaments.`);
}

/**
 * Admin dashboard demo data: content pages (a published FAQ and recap, the privacy tracking draft
 * as a draft), 60 days of page views (anonymous and consented), consents and linked visitors.
 */
function seedDashboard(sql: string[], { now, day, players, stamp }: { now: number; day: number; players: string[]; stamp: Record<string, number> }) {
  const draft = readFileSync(join(root, "docs", "privacy-tracking-draft.md"), "utf8");
  const en = draft.split("<!-- en -->")[1]!.split("<!-- id -->")[0]!.trim();
  const id = draft.split("<!-- id -->")[1]!.trim();
  const page = (o: Record<string, unknown>) => sql.push(insert("content_pages", { id: crypto.randomUUID(), body_en: "", body_id: "", indexable: true, faq: [], ...stamp, ...o }));
  page({ slug: "privacy", kind: "page", status: "draft", title_en: "Privacy policy (draft)", title_id: "Kebijakan privasi (draf)", body_en: en, body_id: id, indexable: false });
  page({
    slug: "faq", kind: "page", status: "published", published_at: now - 5 * day,
    title_en: "Frequently asked questions", title_id: "Pertanyaan yang sering diajukan",
    seo_description_en: "How to join a Kokoh Masyarakat tournament, what it costs, how series points work and where to find results.",
    seo_description_id: "Cara ikut turnamen Kokoh Masyarakat, biayanya, cara menghitung poin seri dan tempat melihat hasil.",
    body_en: "Everything players ask before their first tournament. Still stuck? See the [rules](/rules) or the [tournament list](/tournaments).",
    body_id: "Semua yang ditanyakan pemain sebelum turnamen pertama. Masih bingung? Lihat [peraturan](/rules) atau [daftar turnamen](/tournaments).",
    faq: [
      { qEn: "How do I join a tournament?", aEn: "Create a free account, verify your email, open the tournament and press Join tournament.", qId: "Bagaimana cara ikut turnamen?", aId: "Buat akun gratis, verifikasi email, buka halaman turnamen lalu tekan Ikut turnamen." },
      { qEn: "How much does it cost?", aEn: "Each tournament page shows its entry fee and how to pay.", qId: "Berapa biayanya?", aId: "Setiap halaman turnamen menampilkan biaya pendaftaran dan cara membayar." },
      { qEn: "How are series points counted?", aEn: "Points come from your record and your placement bonus; the series page shows which scores count.", qId: "Bagaimana poin seri dihitung?", aId: "Poin berasal dari catatan menang-kalah dan bonus peringkat; halaman seri menunjukkan skor mana yang dihitung." },
      { qEn: "Where do I see results?", aEn: "On the tournament page once the organizer publishes them, and on the leaderboard.", qId: "Di mana melihat hasil?", aId: "Di halaman turnamen setelah penyelenggara menerbitkannya, dan di klasemen." },
    ],
  });
  page({
    slug: "open-2-recap", kind: "post", status: "published", published_at: now - 28 * day,
    title_en: "Open #2 recap: 24 players, one new champion", title_id: "Laporan Open #2: 24 pemain, satu juara baru",
    seo_description_en: "Results and highlights from Kokoh Masyarakat Open #2: the top 8, the decks that won and what is next in the series.",
    seo_description_id: "Hasil dan sorotan Kokoh Masyarakat Open #2: 8 besar, deck pemenang dan jadwal seri berikutnya.",
    body_en: "Twenty-four players joined [Open #2](/tournaments/open-2). Full standings are on the [leaderboard](/leaderboard); the next stop is [Open #3](/tournaments/open-3).",
    body_id: "Dua puluh empat pemain ikut [Open #2](/tournaments/open-2). Klasemen lengkap ada di [klasemen](/leaderboard); berikutnya [Open #3](/tournaments/open-3).",
  });
  sql.push(insert("site_settings", { key: "seo", value: { primaryKeyword: "Marvel Hero Rush", sameAs: [], contactEmail: "" }, updated_at: now }));

  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]!;
  const SOURCES = [
    { ref: null, utm: null }, { ref: null, utm: null }, { ref: "instagram.com", utm: null }, { ref: "google.com", utm: null }, { ref: "google.com", utm: null },
    { ref: "l.facebook.com", utm: null }, { ref: "instagram.com", utm: { s: "instagram", m: "social", c: "open-3-launch" } }, { ref: null, utm: { s: "whatsapp", m: "chat", c: "open-3-launch" } },
    { ref: "tiktok.com", utm: { s: "tiktok", m: "paid", c: "december-promo" } },
  ] as const;
  const PAGES = ["/", "/", "/tournaments", "/tournaments/open-3", "/tournaments/open-3", "/tournaments/open-2", "/leaderboard", "/series/series-2027", "/about", "/faq", "/news/open-2-recap", "/register"];
  const PLACES = [["ID", "Jakarta"], ["ID", "Bekasi"], ["ID", "Tangerang"], ["ID", "Bandung"], ["ID", "Surabaya"], ["SG", "Singapore"]] as const;
  const DEVICES = [["mobile", "Instagram"], ["mobile", "Chrome"], ["mobile", "Chrome"], ["mobile", "Safari"], ["desktop", "Chrome"], ["tablet", "Safari"]] as const;
  // The first 12 players browse with analytics consent and log in; half of them accept marketing.
  const known = players.slice(0, 12).map((userId, i) => ({ userId, visitorId: crypto.randomUUID(), consentId: crypto.randomUUID(), marketing: i % 2 === 0 }));
  for (const k of known) {
    sql.push(insert("consents", { id: crypto.randomUUID(), consent_id: k.consentId, user_id: k.userId, analytics: true, marketing: k.marketing, version: "2026-12-17", created_at: now - 40 * day }));
    sql.push(insert("visitor_links", { visitor_id: k.visitorId, user_id: k.userId, created_at: now - 40 * day }));
  }
  for (let d = 59; d >= 0; d--) {
    const visitors = 8 + Math.floor(rand() * 18) + (d < 14 ? 12 : 0);
    for (let v = 0; v < visitors; v++) {
      const k = rand() < 0.25 ? pick(known) : null;
      const key = k ? k.visitorId : crypto.randomUUID().slice(0, 32);
      const session = k ? crypto.randomUUID() : key;
      const src = pick(SOURCES);
      const [country, city] = pick(PLACES);
      const [device, browser] = pick(DEVICES);
      const views = 1 + Math.floor(rand() * 4);
      for (let i = 0; i < views; i++) {
        sql.push(insert("analytics_events", {
          id: crypto.randomUUID(), ts: now - d * day - Math.floor(rand() * day) + i * 60_000, type: "pageview", path: i === 0 ? pick(PAGES) : pick(PAGES),
          referrer_host: i === 0 ? src.ref : null, utm_source: i === 0 && src.utm ? src.utm.s : null, utm_medium: i === 0 && src.utm ? src.utm.m : null,
          utm_campaign: i === 0 && src.utm ? src.utm.c : null, utm_content: null, utm_term: null, device, browser, country, city: k ? city : null,
          consented: !!k, visitor_key: key, session_key: session, visitor_id: k?.visitorId ?? null, user_id: k?.userId ?? null, is_landing: i === 0,
        }));
      }
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
