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
    for (const t of ["audit_log", "results", "registrations", "tournaments", "series", "sessions", "accounts", "verifications", "dev_email_outbox", "users"]) {
      sql.push(`DELETE FROM ${t};`);
    }
  }

  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const stamp = { created_at: now, updated_at: now };

  const addUser = async (u: { name: string; displayName: string; email: string; role: "admin" | "player"; city?: string | null; password: string }) => {
    const id = crypto.randomUUID();
    sql.push(insert("users", { id, name: u.name, email: u.email, email_verified: true, display_name: u.displayName, city: u.city ?? null, role: u.role, banned: false, ...stamp }));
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
      }),
    );
  }

  const pointsTable = [
    { place: 1, points: 100 }, { place: 2, points: 75 }, { place: 3, points: 60 }, { place: 4, points: 50 },
    ...[5, 6, 7, 8].map((place) => ({ place, points: 35 })),
    ...Array.from({ length: 8 }, (_, i) => ({ place: 9 + i, points: 20 })),
  ];
  const seriesId = crypto.randomUUID();
  sql.push(insert("series", {
    id: seriesId, name: "Kokoh Masyarakat Series 2027", slug: "series-2027", description: "Seri pertama Kokoh Masyarakat.",
    season_year: 2027, status: "active", points_table: pointsTable, participation_points: 5, counting_rule: "all",
    best_n_count: null, tiebreakers: ["most_wins", "best_single_finish", "most_events_played", "earliest_registration"], ...stamp,
  }));

  const tournament = (n: number, status: string, startsAt: number, extra: Record<string, unknown> = {}) => {
    const id = crypto.randomUUID();
    sql.push(insert("tournaments", {
      id, series_id: seriesId, name: `Kokoh Masyarakat Open #${n}`, slug: `open-${n}`,
      description: `Turnamen ke-${n} dalam seri 2027.`, starts_at: startsAt, ends_at: startsAt + 6 * 60 * 60 * 1000,
      is_online: false, venue_name: "GOR Kokoh", venue_address: "Jl. Contoh No. 1, Jakarta", venue_map_url: "https://maps.google.com/?q=Jakarta",
      format: "Swiss, 5 ronde", rules: "Peraturan standar seri.", capacity: 32, waitlist_enabled: true,
      registration_opens_at: startsAt - 21 * day, registration_closes_at: startsAt - day, requires_approval: false,
      entry_fee_amount: 50000, entry_fee_notes: "Transfer ke BCA 1234567890 a.n. Kokoh Masyarakat.", points_multiplier: n === 2 ? 200 : 100,
      status, ...stamp, ...extra,
    }));
    return id;
  };

  // Two completed tournaments with results. Points use the same formula as BRIEF 5.5;
  // phase 4 moves this into lib/leaderboard.ts and recomputes through the app.
  for (const [n, daysAgo] of [[1, 60], [2, 30]] as const) {
    const startsAt = now - daysAgo * day;
    const multiplier = n === 2 ? 200 : 100;
    const id = tournament(n, "completed", startsAt, { results_published_at: startsAt + day });
    const field = shuffle(players).slice(0, 24);
    field.forEach((userId, i) => {
      const place = i + 1;
      const base = pointsTable.find((r) => r.place === place)?.points ?? 5;
      sql.push(insert("registrations", { id: crypto.randomUUID(), tournament_id: id, user_id: userId, status: "confirmed", payment_status: "paid", checked_in_at: startsAt, ...stamp }));
      sql.push(insert("results", {
        id: crypto.randomUUID(), tournament_id: id, user_id: userId, place, wins: Math.max(0, 5 - Math.floor(i / 5)),
        losses: Math.min(5, Math.floor(i / 5)), draws: 0, score: null, points_awarded: Math.round((base * multiplier) / 100), ...stamp,
      }));
    });
  }

  const openId = tournament(3, "registration_open", now + 14 * day, { registration_opens_at: now - 7 * day, registration_closes_at: now + 13 * day });
  shuffle(players).slice(0, 18).forEach((userId) => {
    sql.push(insert("registrations", { id: crypto.randomUUID(), tournament_id: openId, user_id: userId, status: "confirmed", payment_status: rand() > 0.4 ? "paid" : "unpaid", ...stamp }));
  });
  tournament(4, "draft", now + 45 * day);

  const file = join(root, "scripts", ".seed.sql");
  writeFileSync(file, sql.join("\n") + "\n");
  wrangler(["--file", file, "--yes"]);
  console.log(`Seeded ${preview ? "preview" : "local"} D1: 1 admin (${adminEmail}), 40 players, 1 series, 4 tournaments.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
