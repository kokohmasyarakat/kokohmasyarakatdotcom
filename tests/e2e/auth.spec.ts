import { expect, test, type Page } from "@playwright/test";

const unique = () => Math.random().toString(36).slice(2, 8);

async function latestEmail(page: Page, to: string) {
  for (let i = 0; i < 20; i++) {
    const res = await page.request.get(`/api/dev/outbox?to=${encodeURIComponent(to)}`);
    if (res.ok()) return (await res.json()) as { subject: string; text: string };
    await page.waitForTimeout(250);
  }
  throw new Error(`no email for ${to}`);
}

async function waitForCaptcha(page: Page) {
  // Turnstile's test site key passes without interaction; the form refuses to submit until the token is in.
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveValue(/.+/, { timeout: 20_000 });
}

test("a visitor signs up, confirms their email and logs back in", async ({ page }) => {
  const id = unique();
  const email = `e2e-${id}@example.com`;
  const password = "correct horse battery";

  await page.goto("/register");
  await waitForCaptcha(page);
  await page.getByLabel(/Nama lengkap|Full name/).fill("Pemain Uji");
  await page.getByLabel(/Nama tampilan|Display name/).fill(`e2e_${id}`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^(Kata sandi|Password)$/).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^(Daftar|Sign up)$/ }).last().click();
  await expect(page.getByRole("heading", { name: /Cek email kamu|Check your email/ })).toBeVisible();

  // Unverified: banner asks to confirm.
  await page.goto("/");
  await expect(page.getByText(/Confirm your email to join tournaments|Konfirmasi email kamu untuk bisa ikut turnamen/)).toBeVisible();

  const mail = await latestEmail(page, email);
  const link = mail.text.match(/https?:\/\/\S+/)?.[0];
  expect(link).toBeTruthy();
  await page.goto(link!);
  await expect(page.getByText(/Your email is confirmed|Email kamu sudah terkonfirmasi/)).toBeVisible();
  await page.goto("/");
  await expect(page.getByText(/Confirm your email to join tournaments|Konfirmasi email kamu untuk bisa ikut turnamen/)).toHaveCount(0);

  // Log out and back in.
  await page.context().clearCookies();
  await page.goto("/login");
  await waitForCaptcha(page);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel(/^(Kata sandi|Password)$/).fill(password);
  await page.getByRole("button", { name: /^(Masuk|Log in)$/ }).last().click();
  await expect(page).toHaveURL("/");
  await page.goto("/me");
  await expect(page.getByRole("heading", { name: /My profile|Profil saya/ })).toBeVisible();
});

test("a duplicate display name is refused", async ({ page }) => {
  await page.goto("/register");
  await waitForCaptcha(page);
  await page.getByLabel(/Nama lengkap|Full name/).fill("Penyusup");
  await page.getByLabel(/Nama tampilan|Display name/).fill("ORGANIZER");
  await page.getByLabel("Email").fill(`dup-${unique()}@example.com`);
  await page.getByLabel(/^(Kata sandi|Password)$/).fill("password123");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /^(Daftar|Sign up)$/ }).last().click();
  await expect(page.getByText(/That display name is taken|Nama tampilan itu sudah dipakai/)).toBeVisible();
});

test("a player cannot reach /admin", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login\?next=(%2F|\/)admin$/);

  await page.goto("/login");
  await waitForCaptcha(page);
  await page.getByLabel("Email").fill("player01@example.com");
  await page.getByLabel(/^(Kata sandi|Password)$/).fill("password123");
  await page.getByRole("button", { name: /^(Masuk|Log in)$/ }).last().click();
  await expect(page).toHaveURL("/");
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
});

test("the language switch moves between English (the default) and Indonesian", async ({ page }) => {
  // The switch is in both the header and the mobile menu; use the one on screen.
  const lang = (name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Latest results" })).toBeVisible();
  await lang("id").click();
  await expect(page.getByRole("heading", { name: "Hasil terbaru" })).toBeVisible();
  await lang("en").click();
  await expect(page.getByRole("heading", { name: "Latest results" })).toBeVisible();
});
