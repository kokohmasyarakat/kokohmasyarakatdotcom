import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Page, type Request } from "@playwright/test";
import { BASE_URL, CONSENT_DECIDED } from "./env";

// A TO runs a small event on a phone, from the door to the final (docs/live-tournament-plan.md, stage 3).
const unique = () => Math.random().toString(36).slice(2, 7);
const adminPassword = () =>
  process.env.ADMIN_INITIAL_PASSWORD ??
  (existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8").match(/^ADMIN_INITIAL_PASSWORD=(.*)$/m)?.[1]?.trim() : undefined) ??
  "ci-admin-password";
const wib = (offsetHours: number) => new Date(Date.now() + offsetHours * 3_600_000 + 7 * 3_600_000).toISOString().slice(0, 16);

async function signIn(browser: Browser, email: string, password: string): Promise<Page> {
  const context = await browser.newContext();
  await context.addCookies([{ name: "locale", value: "en", url: BASE_URL }, CONSENT_DECIDED]);
  const page = await context.newPage();
  await page.goto("/login");
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^Password$/).fill(password);
  await page.getByRole("button", { name: /^Log in$/ }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

async function setStatus(admin: Page, status: string) {
  await admin.getByLabel("Change status to").selectOption({ label: status });
  admin.once("dialog", (d) => d.accept());
  await admin.getByRole("button", { name: "Apply status" }).click();
  await expect(admin.getByText(`Current status: ${status}`)).toBeVisible();
}

const results = (page: Page) => page.getByRole("combobox", { name: /^Result:/ });
/** The first player of every open match wins. */
async function enterAll(page: Page, score: string) {
  await expect(results(page).first()).toBeVisible(); // The round has just been published.
  const count = await results(page).count();
  for (let i = 0; i < count; i++) {
    const select = results(page).nth(i);
    if ((await select.inputValue()) !== "") continue;
    const winner = /^Result: (.+) vs /.exec((await select.getAttribute("aria-label"))!)![1]!;
    await select.selectOption({ label: `${winner} wins ${score}` });
    await expect(select).toBeEnabled();
  }
  await expect(page.getByText(`${count} of ${count} results`)).toBeVisible();
}

test("a TO runs an event; other players cannot", async ({ browser }) => {
  test.setTimeout(300_000);
  const admin = await signIn(browser, "admin@example.com", adminPassword());
  await admin.goto("/admin/tournaments/new");
  const name = `E2E Live ${unique()}`;
  await admin.locator("[name=name]").fill(name);
  await admin.locator("[name=startsAt]").fill(wib(72));
  await admin.locator("[name=registrationClosesAt]").fill(wib(48));
  await admin.getByRole("button", { name: /^Create$/ }).click();
  await expect(admin).toHaveURL(/\/admin\/tournaments\/[0-9a-f]{8}-[0-9a-f-]{27}/);
  const id = admin.url().match(/tournaments\/([0-9a-f-]{36})/)![1]!;
  await setStatus(admin, "Registration open");
  await setStatus(admin, "Registration closed");

  const to = await signIn(browser, "player33@example.com", "password123");
  await to.goto(`/organizer/${id}`);
  await expect(to).not.toHaveURL(/organizer/); // Not a TO yet.
  await admin.getByLabel("Add a TO: search an account").fill("player33@example.com");
  await admin.getByRole("button", { name: /^Make TO/ }).click();
  await expect(admin.getByRole("button", { name: /^Remove/ })).toBeVisible();

  await to.goto("/me/tournaments");
  await to.getByRole("link", { name }).click();
  await expect(to.getByText("Check in at least 4 players to start.")).toBeVisible();

  // The door: five walk-ins and one account.
  const tag = unique();
  const walkIn = async (n: number) => {
    await to.getByLabel("Full name").fill(`Tamu ${n}`);
    await to.getByLabel("Display name", { exact: true }).fill(`p${n}_${tag}`);
    await to.getByRole("button", { name: "Add walk-in" }).click();
    await expect(to.getByText(`p${n}_${tag} was added.`)).toBeVisible();
  };
  for (let n = 1; n <= 5; n++) await walkIn(n);
  await to.getByLabel("Player with an account").fill("34");
  await to.getByRole("button", { name: /^Add \w+34$/ }).click();
  await expect(to.getByText("Check-in: 6 of 6")).toBeVisible();
  expect(await to.content()).not.toMatch(/player34@|placeholder\.invalid/);

  await to.getByLabel("Match format").selectOption({ label: "Best of 3" });
  await to.getByLabel("Swiss rounds").fill("2");
  await to.getByLabel("Top cut").selectOption({ label: "Top 4" });
  await to.getByLabel("Third-place match").check();
  to.once("dialog", (d) => d.accept());
  await to.getByRole("button", { name: "Start the event" }).click();

  // A double click on Create round makes one round.
  await to.getByRole("button", { name: "Create: Round 1" }).dblclick();
  await expect(to.getByText("Draft: players cannot see it yet")).toBeVisible();
  const chips = to.locator("ol button");
  await expect(chips).toHaveCount(6);

  // A visitor's phone: the draft is not on it.
  await admin.reload();
  const slug = await admin.locator("[name=slug]").inputValue();
  const visitor = await (await browser.newContext()).newPage();
  await visitor.context().addCookies([{ name: "locale", value: "id", url: BASE_URL }, CONSENT_DECIDED]);
  await visitor.goto(`/tournaments/${slug}`);
  await visitor.getByRole("link", { name: "Ronde dan klasemen live" }).click();
  await expect(visitor.getByText("Ronde pertama belum diterbitkan.", { exact: false })).toBeVisible();
  await expect(visitor.getByText(`p1_${tag}`)).toHaveCount(0);

  // Swap the first player with the third.
  const names = await chips.allInnerTexts();
  let request: Request | undefined;
  to.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"] && r.postData()?.includes('"swap"')) request = r; });
  await chips.nth(0).click();
  await chips.nth(2).click();
  await expect(chips.nth(0)).toHaveText(names[2]!);
  await expect(chips.nth(2)).toHaveText(names[0]!);

  // A normal player opens the page, then sends the TO's own request again: neither works.
  const other = await signIn(browser, "player32@example.com", "password123");
  await other.goto(`/organizer/${id}`);
  await expect(other).not.toHaveURL(/organizer/);
  const headers = request!.headers();
  await other.request.post(request!.url(), { headers: { "next-action": headers["next-action"]!, "content-type": headers["content-type"]!, accept: "text/x-component", origin: BASE_URL }, data: request!.postData()!, maxRedirects: 0 });
  await to.reload();
  await expect(chips.nth(0)).toHaveText(names[2]!);

  await to.getByRole("button", { name: "Publish round" }).click();
  // The visitor's page follows by itself, without a reload.
  await expect(visitor.getByText("0 dari 3 hasil")).toBeVisible({ timeout: 30_000 });
  await visitor.getByLabel("Cari pemain").fill(`P1_${tag}`);
  await visitor.getByRole("button", { name: `Lihat pertandingan p1_${tag}` }).click();
  await expect(visitor.getByText("Belum dimainkan")).toBeVisible();
  await to.getByRole("button", { name: "Start timer" }).click();
  await expect(to.getByRole("timer")).toHaveText(/^(50:00|49:\d\d)$/);
  await enterAll(to, "2-1");
  await expect(visitor.getByText("3 dari 3 hasil")).toBeVisible({ timeout: 30_000 });
  await expect(visitor.getByText("Belum dimainkan")).toHaveCount(0); // The opened player card followed too.
  // Correct one result: it is saved, not only shown.
  await results(to).first().selectOption({ label: "Both lose" });
  await expect(results(to).first()).toBeEnabled();
  await to.reload();
  await expect(results(to).first()).toHaveValue("double_loss");

  // One player drops and one arrives late: still an even number.
  await to.getByRole("link", { name: "Players", exact: true }).click();
  to.once("dialog", (d) => d.accept());
  await to.getByRole("button", { name: `Drop p5_${tag}` }).click();
  await expect(to.getByText("Players: 5 of 6 still in")).toBeVisible();
  await walkIn(6);
  await expect(to.getByText("Players: 6 of 7 still in")).toBeVisible();

  await to.getByRole("link", { name: "Rounds", exact: true }).click();
  await to.getByRole("button", { name: "Create: Round 2" }).click();
  await expect(chips).toHaveCount(6);
  await expect(chips.filter({ hasText: `p5_${tag}` })).toHaveCount(0);
  await to.getByRole("button", { name: "Publish round" }).click();
  await enterAll(to, "2-0");

  await to.getByRole("link", { name: "Standings", exact: true }).click();
  await expect(to.locator("tbody tr")).toHaveCount(7);
  await expect(to.locator("tbody tr").first()).toContainText("2-0");

  await to.getByRole("link", { name: "Rounds", exact: true }).click();
  await to.getByRole("button", { name: "Create the Top 4 bracket" }).click();
  await to.getByRole("button", { name: "Publish round" }).click();
  await expect(results(to).first().locator("option", { hasText: "Both lose" })).toHaveCount(0);
  await enterAll(to, "2-0");
  await to.getByRole("button", { name: "Create: Final" }).click();
  await to.getByRole("button", { name: "Publish round" }).click();
  await expect(to.getByText("Third-place match")).toBeVisible();
  await enterAll(to, "2-1");
  await expect(to.getByText(/All rounds are finished/)).toBeVisible();

  await visitor.getByRole("button", { name: "Bagan" }).click({ timeout: 30_000 });
  await expect(visitor.getByText("Urutan akhir")).toBeVisible({ timeout: 30_000 });

  // The TO locks the event; the admin finds the results filled in and publishes them.
  to.once("dialog", (d) => d.accept());
  await to.getByRole("button", { name: "Lock and send results" }).click();
  await expect(to.getByRole("button", { name: "Unlock to correct" })).toBeVisible();
  await admin.goto(`/admin/tournaments/${id}/results`);
  await expect(admin.getByText("These results come from the live event.", { exact: false })).toBeVisible();
  const champion = admin.locator("tbody tr").first();
  await expect(champion.getByRole("combobox")).toHaveValue("champion");
  await expect(champion.getByRole("textbox").first()).toHaveValue(/^[12]$/);
  await admin.getByRole("button", { name: "Publish results" }).click();
  await admin.getByRole("button", { name: "Yes, publish" }).click();
  await expect(admin.getByText(/Results published\./)).toBeVisible();
  await visitor.goto(`/tournaments/${slug}`);
  await expect(visitor.getByRole("columnheader", { name: "Skor akhir" })).toBeVisible();

  // The admin takes the role away.
  await admin.goto(`/admin/tournaments/${id}`);
  await admin.getByRole("button", { name: /^Remove/ }).click();
  await expect(admin.getByText("No TO yet.", { exact: false })).toBeVisible();
  await to.reload();
  await expect(to).not.toHaveURL(/organizer/);
});
