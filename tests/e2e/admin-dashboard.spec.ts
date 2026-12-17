import { existsSync, readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { BASE_URL } from "./env";

// The consent banner, and the admin dashboard sections (pages, analytics, audiences, SEO,
// settings). Runs against the seeded local D1 like the other specs.
const unique = () => Math.random().toString(36).slice(2, 7);
const adminPassword = () =>
  process.env.ADMIN_INITIAL_PASSWORD ??
  (existsSync(".dev.vars") ? readFileSync(".dev.vars", "utf8").match(/^ADMIN_INITIAL_PASSWORD=(.*)$/m)?.[1]?.trim() : undefined) ??
  "ci-admin-password";

const cookie = async (page: Page, name: string) => (await page.context().cookies()).find((c) => c.name === name)?.value;

test.describe("consent banner", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("Reject is one click, sets no tracking cookie, and the choice can be changed from the footer", async ({ page }) => {
    await page.context().addCookies([{ name: "locale", value: "en", url: BASE_URL }]);
    await page.goto("/");
    const banner = page.getByRole("dialog", { name: "Your privacy choices" });
    await expect(banner).toBeVisible();
    const accept = banner.getByRole("button", { name: "Accept all" });
    const reject = banner.getByRole("button", { name: "Reject all" });
    // Reject is as easy as Accept: same place, same size.
    const [a, r] = [await accept.boundingBox(), await reject.boundingBox()];
    expect(Math.abs(a!.height - r!.height)).toBeLessThan(2);

    await reject.click();
    await expect(banner).toBeHidden();
    expect(await cookie(page, "km_consent")).toMatch(/\.00\.\d+$/);
    await page.goto("/faq");
    await page.waitForResponse((res) => res.url().endsWith("/api/t"));
    expect(await cookie(page, "km_vid")).toBeUndefined();

    // Change of mind: analytics only.
    await page.getByRole("button", { name: "Cookie settings" }).click();
    await banner.getByLabel(/^Analytics/).check();
    await banner.getByRole("button", { name: "Save choices" }).click();
    await expect(banner).toBeHidden();
    expect(await cookie(page, "km_consent")).toMatch(/\.10\.\d+$/);
    await page.goto("/tournaments");
    await expect.poll(() => cookie(page, "km_vid")).toMatch(/^[0-9a-f-]{36}$/);

    // Withdrawal removes the visitor cookie again.
    await page.getByRole("button", { name: "Cookie settings" }).click();
    await banner.getByRole("button", { name: "Reject all" }).click();
    await expect.poll(() => cookie(page, "km_vid")).toBeUndefined();
  });

  test("Indonesian visitors get the banner in Indonesian", async ({ page }) => {
    await page.context().addCookies([{ name: "locale", value: "id", url: BASE_URL }]);
    await page.goto("/");
    const banner = page.getByRole("dialog", { name: "Pilihan privasi Anda" });
    await expect(banner.getByRole("button", { name: "Tolak semua" })).toBeVisible();
    await expect(banner.getByRole("button", { name: "Terima semua" })).toBeVisible();
  });
});

async function admin(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  await context.addCookies([
    { name: "locale", value: "en", url: BASE_URL },
    { name: "km_consent", value: `00000000-0000-4000-8000-000000000000.2026-12-17.00.1765950000000`, url: BASE_URL },
  ]);
  const page = await context.newPage();
  await page.goto("/login");
  // Wait for the Turnstile token first: it only appears once the form is live, so no typing is lost.
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
  await page.getByLabel("Email").fill("admin@example.com");
  await page.getByLabel(/^Password$/).fill(adminPassword());
  await page.getByRole("button", { name: /^Log in$/ }).last().click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

test("an admin publishes a bilingual page with FAQ data, and it reaches the sitemap", async ({ browser }) => {
  const page = await admin(browser);
  const slug = `e2e-${unique()}`;
  await page.goto("/admin/pages/new");
  await page.locator("[name=slug]").fill(slug);
  await page.locator("[name=status]").selectOption("published");
  await page.locator("[name=titleEn]").fill("Sponsor with us");
  await page.locator("[name=titleId]").fill("Jadi sponsor");
  await page.locator("[name=bodyEn]").fill("Reach Indonesia's TCG players. See [tournaments](/tournaments).");
  await page.locator("[name=faqEn]").fill("Q: Who plays?\nA: Players across Jakarta.");
  await page.locator("[name=faqId]").fill("Q: Siapa yang main?\nA: Pemain di Jakarta.");
  await page.locator("[name=seoDescriptionEn]").fill("Sponsor the Kokoh Masyarakat trading card game league and reach players across Jakarta and Bekasi.");
  await page.getByRole("button", { name: /^Create$/ }).click();
  await expect(page).toHaveURL(/\/admin\/pages\/[\w-]+\?created=1/);

  await page.goto(`/p/${slug}`);
  await expect(page.getByRole("heading", { level: 1, name: "Sponsor with us" })).toBeVisible();
  await expect(page.getByText("Who plays?")).toBeVisible();
  expect(await page.locator('script[type="application/ld+json"]').allTextContents()).toEqual(expect.arrayContaining([expect.stringContaining('"FAQPage"')]));
  expect(await page.locator('meta[name="description"]').getAttribute("content")).toContain("Sponsor the Kokoh");
  const sitemap = await (await page.request.get("/sitemap.xml")).text();
  expect(sitemap).toContain(`/p/${slug}`);
});

test("analytics, audiences with an audited export, settings and the SEO check", async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await admin(browser);
  await page.goto("/admin/analytics?days=90");
  await expect(page.getByRole("heading", { name: "Funnel" })).toBeVisible();
  await expect(page.getByText("Signed up", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "UTM campaigns" })).toBeVisible();

  await page.goto("/admin/audiences");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download CSV" }).first().click();
  const csv = readFileSync((await (await download).path())!, "utf8");
  expect(csv).toMatch(/^﻿"email","display_name"/);
  await page.goto("/admin/audit");
  await expect(page.getByText("audience.exported").first()).toBeVisible();

  await page.goto("/admin/settings");
  await page.locator("[name=metaPixelId]").fill("not-a-pixel");
  await page.getByRole("button", { name: /^Save$/ }).click();
  await expect(page.getByText("This value is not valid.")).toBeVisible();
  await page.locator("[name=metaPixelId]").fill("");
  await page.getByRole("button", { name: /^Save$/ }).click();
  await expect(page.getByText(/^Saved/)).toBeVisible();

  await page.goto("/admin/seo");
  await page.getByRole("button", { name: "Run check" }).click();
  await expect(page.getByRole("heading", { name: "Issues and fixes" })).toBeVisible({ timeout: 200_000 });
  await expect(page.getByRole("link", { name: "/faq", exact: true })).toBeVisible();
});
