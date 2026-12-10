/**
 * Creates the first admin, and nothing else, in any environment (BRIEF 2). Safe for production:
 * it only inserts the admin if no user with ADMIN_EMAIL exists yet, and never deletes anything.
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_INITIAL_PASSWORD='...' pnpm admin:create -- --env production
 *   pnpm admin:create                      local D1, reading .dev.vars
 *
 * Change the password after the first login (Settings, Change password).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword } from "better-auth/crypto";

const root = join(import.meta.dirname, "..");
const args = process.argv.slice(2);
const envIndex = args.indexOf("--env");
const target = envIndex >= 0 ? args[envIndex + 1] : undefined;
if (target && !["preview", "production"].includes(target)) {
  console.error("--env must be preview or production");
  process.exit(1);
}

const devVars: Record<string, string> = existsSync(join(root, ".dev.vars"))
  ? Object.fromEntries(
      readFileSync(join(root, ".dev.vars"), "utf8")
        .split("\n")
        .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
        .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
    )
  : {};
const vars = target ? process.env : { ...devVars, ...process.env };
const email = (vars.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = vars.ADMIN_INITIAL_PASSWORD ?? "";
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || password.length < 12) {
  console.error("Set ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD (12+ characters).");
  process.exit(1);
}

const where = target ? ["--remote", "--env", target] : ["--local"];
const d1 = (extra: string[]) =>
  execFileSync("pnpm", ["exec", "wrangler", "d1", "execute", "DB", ...where, ...extra], {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
const q = (v: string | number) => (typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);

const existing = JSON.parse(d1(["--json", "--command", `SELECT id, role FROM users WHERE email = ${q(email)}`]));
const row = existing?.[0]?.results?.[0];
if (row) {
  if (row.role !== "admin") {
    d1(["--command", `UPDATE users SET role = 'admin', updated_at = ${Date.now()} WHERE id = ${q(row.id)}`]);
    console.log(`${email} already existed; promoted to admin.`);
  } else {
    console.log(`${email} is already an admin. Nothing to do.`);
  }
  process.exit(0);
}

const id = crypto.randomUUID();
const now = Date.now();
const hash = await hashPassword(password);
d1([
  "--command",
  `INSERT INTO users (id, name, email, email_verified, display_name, role, banned, created_at, updated_at) VALUES (${q(id)}, 'Organizer', ${q(email)}, 1, 'organizer', 'admin', 0, ${now}, ${now}); ` +
    `INSERT INTO accounts (id, account_id, provider_id, user_id, password, created_at, updated_at) VALUES (${q(crypto.randomUUID())}, ${q(id)}, 'credential', ${q(id)}, ${q(hash)}, ${now}, ${now});`,
]);
console.log(`Created admin ${email} (display name "organizer") in ${target ?? "local"} D1.`);
