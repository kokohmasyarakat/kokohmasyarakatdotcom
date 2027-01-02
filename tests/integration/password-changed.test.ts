import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { freshD1 } from "./d1";

let d1: D1Database;
let env: AuthEnv;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ d1, close } = await freshD1(1));
  env = { DB: d1, APP_ENV: "development", AUTH_URL: "http://localhost:3000", AUTH_SECRET: "x".repeat(32), EMAIL_PROVIDER: "log", EMAIL_FROM: "a@example.com" } as unknown as AuthEnv;
}, 60_000);
afterAll(async () => {
  await close?.();
});

const post = (path: string, body: object, cookie = "", e = env) =>
  createAuth(e).handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3000", cookie },
      body: JSON.stringify(body),
    }),
  );
const notices = async (to: string) =>
  (await d1.prepare("SELECT count(*) AS n FROM dev_email_outbox WHERE \"to\" = ?1 AND subject LIKE '%password was changed%'").bind(to).first<{ n: number }>())!.n;
const resetToken = async (userId: string, token: string) => {
  const ctx = await createAuth(env).$context;
  await ctx.internalAdapter.createVerificationValue({ value: userId, identifier: `reset-password:${token}`, expiresAt: new Date(Date.now() + 60_000) });
};

it("emails the player after a password change or reset, but not for a first password", async () => {
  const email = "budi@example.com";
  const signUp = await post("/sign-up/email", { name: "Budi S", displayName: "budi", email, password: "first password", agree: true });
  const cookie = signUp.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const { user } = (await signUp.json()) as { user: { id: string } };
  expect(await notices(email)).toBe(0);

  expect((await post("/change-password", { currentPassword: "wrong password", newPassword: "second password" }, cookie)).status).toBe(400);
  expect(await notices(email)).toBe(0);
  expect((await post("/change-password", { currentPassword: "first password", newPassword: "second password" }, cookie)).status).toBe(200);
  expect(await notices(email)).toBe(1);

  await d1.prepare("UPDATE accounts SET created_at = 0 WHERE user_id = ?1").bind(user.id).run();
  await resetToken(user.id, "existing");
  expect((await post("/reset-password", { token: "existing", newPassword: "third password" })).status).toBe(200);
  expect(await notices(email)).toBe(2);

  // An invited walk-in (u0 has no login yet) sets a first password: nothing was "changed".
  await resetToken("u0", "invite");
  expect((await post("/reset-password", { token: "invite", newPassword: "walk-in password" })).status).toBe(200);
  expect(await notices("u0@example.com")).toBe(0);

  // The password is already saved when the email goes out, so a failing queue must not turn it into an error.
  const broken = { ...env, EMAIL_PROVIDER: "resend", EMAIL_QUEUE: { send: () => Promise.reject(new Error("queue down")) } } as unknown as AuthEnv;
  const signIn = await post("/sign-in/email", { email, password: "third password" });
  const cookie2 = signIn.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  expect((await post("/change-password", { currentPassword: "third password", newPassword: "fourth password" }, cookie2, broken)).status).toBe(200);
});
