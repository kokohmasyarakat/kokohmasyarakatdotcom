import { describe, expect, it, vi } from "vitest";
import { checkRateLimit, rateLimitKeys } from "@/lib/rate-limit";

describe("rateLimitKeys", () => {
  it("limits per IP and per lowercased email", () => {
    expect(rateLimitKeys("/api/auth/sign-in/email", "1.2.3.4", " Budi@Example.com")).toEqual([
      "/api/auth/sign-in/email:ip:1.2.3.4",
      "/api/auth/sign-in/email:email:budi@example.com",
    ]);
  });
  it("still limits by IP without an email", () => {
    expect(rateLimitKeys("/x", null, null)).toEqual(["/x:ip:unknown"]);
  });
});

describe("checkRateLimit", () => {
  it("fails when any key is over the limit", async () => {
    const limit = vi.fn(async ({ key }: { key: string }) => ({ success: !key.includes("email") }));
    expect(await checkRateLimit({ limit }, ["a:ip:1", "a:email:b"])).toBe(false);
  });
  it("passes when every key is under the limit", async () => {
    expect(await checkRateLimit({ limit: async () => ({ success: true }) }, ["a", "b"])).toBe(true);
  });
});
