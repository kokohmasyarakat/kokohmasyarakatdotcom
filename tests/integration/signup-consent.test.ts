import { afterAll, beforeAll, expect, it } from "vitest";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { freshD1 } from "./d1";

let d1: D1Database;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ d1, close } = await freshD1(1));
}, 60_000);
afterAll(async () => {
  await close?.();
});

it("refuses a sign-up without consent and accepts one with it", async () => {
  const env = { DB: d1, APP_ENV: "development", AUTH_URL: "http://localhost:3000", AUTH_SECRET: "x".repeat(32), EMAIL_PROVIDER: "log", EMAIL_FROM: "a@example.com" } as unknown as AuthEnv;
  const signUp = (agree?: boolean, displayName = "budi", email = "budi@example.com") =>
    createAuth(env).handler(
      new Request("http://localhost:3000/api/auth/sign-up/email", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ name: "Budi S", displayName, email, password: "long enough", agree }),
      }),
    );
  expect((await signUp()).status).toBe(400);
  expect((await signUp(false)).status).toBe(400);
  expect((await signUp(true)).status).toBe(200);
  // A name with padding would be stored as sent, a look-alike of "budi2".
  expect((await signUp(true, "budi2\u3000", "budi2@example.com")).status).toBe(400);
  expect((await signUp(true, " budi2", "budi2@example.com")).status).toBe(400);
});
