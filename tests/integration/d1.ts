import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

/** A fresh local D1 (Miniflare) with every migration applied. Call `close` in afterAll. */
export async function freshD1(players = 40) {
  const dir = mkdtempSync(join(tmpdir(), "km-d1-"));
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: "wrangler.jsonc", persist: { path: dir } });
  const d1 = proxy.env.DB;
  for (const file of readdirSync("drizzle/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    for (const s of readFileSync(join("drizzle/migrations", file), "utf8").split("--> statement-breakpoint")) if (s.trim()) await d1.prepare(s).run();
  }
  await d1.batch(
    Array.from({ length: players }, (_, i) =>
      d1.prepare("INSERT INTO users (id, name, email, email_verified, display_name, role, banned, created_at, updated_at) VALUES (?1, ?1, ?2, 1, ?1, 'player', 0, 0, 0)").bind(`u${i}`, `u${i}@example.com`),
    ),
  );
  return { d1, close: async () => { await proxy.dispose(); rmSync(dir, { recursive: true, force: true }); } };
}
