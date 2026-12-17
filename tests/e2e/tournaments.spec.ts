import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BASE_URL, CONSENT_DECIDED } from "./env";

// BRIEF 11, end-to-end flows 2 and 3 (and the join half of flow 1). Runs against a seeded local
// D1; the interface is switched to English with the `locale` cookie so labels are stable.
const unique = () => Math.random().toString(36).slice(2, 7);
const adminPassword = () =>
  process.env.ADMIN_INITIAL_PASSWORD ??
  (existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8").match(/^ADMIN_INITIAL_PASSWORD=(.*)$/m)?.[1]?.trim() : undefined) ??
  "ci-admin-password";

/** "YYYY-MM-DDTHH:mm" in WIB (UTC+7), as the datetime-local inputs expect. */
const wib = (offsetHours: number) => new Date(Date.now() + offsetHours * 3_600_000 + 7 * 3_600_000).toISOString().slice(0, 16);

async function signIn(browser: Browser, email: string, password: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([{ name: "locale", value: "en", url: BASE_URL }, CONSENT_DECIDED]);
  const page = await context.newPage();
  await page.goto("/login");
  // Turnstile's test key passes without interaction once the page's scripts run, so waiting for its token
  // first also means the form is live: typing earlier can be lost when the page finishes loading.
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password$/).fill(password);
  await page.getByRole("button", { name: /^Log in$/ }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}
const player = (b: Browser, n: number) => signIn(b, `player${String(n).padStart(2, "0")}@example.com`, "password123");

async function createSeries(admin: Page) {
  const name = `E2E Series ${unique()}`;
  await admin.goto("/admin/series/new");
  await admin.locator("[name=name]").fill(name);
  await admin.locator("[name=status]").selectOption("active");
  await admin.locator("[name=bestNCount]").fill("5");
  await admin.getByRole("button", { name: /^Create$/ }).click();
  await expect(admin).toHaveURL(/\/admin\/series\/[\w-]+\?created=1/);
  return { id: admin.url().match(/series\/([\w-]+)/)![1]!, name, slug: await admin.locator("[name=slug]").inputValue() };
}

async function createTournament(admin: Page, opts: { seriesId?: string; capacity: number; approval?: boolean }) {
  const name = `E2E Cup ${unique()}`;
  await admin.goto(`/admin/tournaments/new${opts.seriesId ? `?series=${opts.seriesId}` : ""}`);
  await admin.locator("[name=name]").fill(name);
  await admin.locator("[name=startsAt]").fill(wib(72));
  await admin.locator("[name=registrationClosesAt]").fill(wib(48));
  await admin.locator("[name=capacity]").fill(String(opts.capacity));
  if (opts.approval) await admin.locator("[name=requiresApproval]").check();
  await admin.getByRole("button", { name: /^Create$/ }).click();
  // Wait for the redirect to the new tournament's id; /admin/tournaments/new itself also matches [\w-]+.
  await expect(admin).toHaveURL(/\/admin\/tournaments\/[0-9a-f]{8}-[0-9a-f-]{27}/);
  const id = admin.url().match(/tournaments\/([0-9a-f-]{36})/)![1]!;
  await setStatus(admin, "Registration open");
  const slug = await admin.locator("[name=slug]").inputValue();
  return { id, name, slug };
}

/** The status dropdown plus Apply, with its confirm dialog accepted. */
async function setStatus(admin: Page, status: string) {
  await admin.getByLabel("Change status to").selectOption({ label: status });
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Apply status" }).click();
  await expect(admin.getByText(`Current status: ${status}`)).toBeVisible();
}

async function join(page: Page, slug: string) {
  await page.goto(`/tournaments/${slug}`);
  await page.getByRole("button", { name: /^(Join tournament|Join the waitlist)$/ }).click();
  await page.getByLabel("I have read and accept the rules").check();
  await page.getByRole("button", { name: "Confirm entry" }).click();
  await expect(page.getByText("Your entry", { exact: true })).toBeVisible();
}

test("the tournament fills up, the next player is waitlisted, a withdrawal promotes them", async ({ browser }) => {
  const admin = await signIn(browser, "admin@example.com", adminPassword());
  const t = await createTournament(admin, { capacity: 1 });

  const first = await player(browser, 34);
  await join(first, t.slug);
  await expect(first.getByText("Your place is confirmed. See you there!")).toBeVisible();
  await first.goto("/me/tournaments");
  await expect(first.getByRole("link", { name: t.name })).toBeVisible();

  const second = await player(browser, 35);
  await join(second, t.slug);
  await expect(second.getByText(/You are on the waitlist at position 1/)).toBeVisible();

  await first.goto(`/tournaments/${t.slug}`);
  await first.getByRole("button", { name: "Withdraw" }).click();
  await first.getByRole("button", { name: "Yes, withdraw" }).click();
  await expect(first.getByRole("button", { name: "Join the waitlist" })).toBeVisible();

  await second.reload();
  await expect(second.getByText("Your place is confirmed. See you there!")).toBeVisible();
});

test("the admin runs a tournament from entries to a published leaderboard", async ({ browser }) => {
  const admin = await signIn(browser, "admin@example.com", adminPassword());
  const s = await createSeries(admin);
  const t = await createTournament(admin, { seriesId: s.id, capacity: 3, approval: true });

  for (const n of [30, 31, 32]) {
    const p = await player(browser, n);
    await join(p, t.slug);
    await expect(p.getByText(/The organizer will review your entry/)).toBeVisible();
    await p.context().close();
  }

  await admin.goto(`/admin/tournaments/${t.id}/entries`);
  // Bulk action: select every entry and confirm them in one go.
  await admin.getByLabel("Select all").check();
  await expect(admin.getByText("3 selected")).toBeVisible();
  await admin.getByLabel("Bulk action").selectOption({ label: "Confirm" });
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Apply to selected" }).click();
  await expect(admin.getByText("3 updated.")).toBeVisible();
  await expect(admin.getByText("3 / 3")).toBeVisible();

  await admin.goto(`/admin/tournaments/${t.id}`);
  await setStatus(admin, "Registration closed");

  await admin.goto(`/admin/tournaments/${t.id}/results`);
  const rows = admin.locator("tbody tr");
  await expect(rows).toHaveCount(3);
  const names: string[] = [];
  for (let i = 0; i < 3; i++) {
    names.push((await rows.nth(i).locator("td").first().locator("span").first().innerText()).trim());
    await rows.nth(i).getByRole("combobox").selectOption({ label: ["Champion", "Runner-up", "Top 4"][i]! });
  }
  // The final score is shown live: (0 + bonus) x 3 participants.
  await expect(rows.nth(0).locator("td").last()).toHaveText("450");
  await admin.getByRole("button", { name: "Publish results" }).click();
  await admin.getByRole("button", { name: "Yes, publish" }).click();
  await expect(admin.getByText(/Results published\. 3 players emailed\./)).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.context().addCookies([{ name: "locale", value: "en", url: BASE_URL }, CONSENT_DECIDED]);
  await visitor.goto(`/tournaments/${t.slug}`);
  await expect(visitor.getByRole("link", { name: names[0] }).first()).toBeVisible(); // in the results and the player list
  await visitor.goto(`/series/${s.slug}`);
  const board = visitor.locator("#leaderboard tbody tr");
  await expect(board).toHaveCount(3);
  // No wins or losses entered, so each score is the default bonus (champion 150 / runner-up 80 / top 4 40) x 3 participants.
  for (let i = 0; i < 3; i++) {
    await expect(board.nth(i)).toContainText(names[i]!);
    await expect(board.nth(i)).toContainText(String([450, 240, 120][i]));
  }
});
