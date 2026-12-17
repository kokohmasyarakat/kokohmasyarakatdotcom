import { describe, expect, it } from "vitest";
import { displayNameSchema, emailSchema, phoneSchema, profileSchema, registerSchema, resetPasswordSchema } from "@/lib/validation";

describe("display names", () => {
  it.each(["abc", "budi_1", "siti.w", "A".repeat(30)])("accepts %s", (v) => expect(displayNameSchema.safeParse(v).success).toBe(true));
  it.each(["ab", "A".repeat(31), "budi santoso", "budi!", "émile", ""])("rejects %s", (v) =>
    expect(displayNameSchema.safeParse(v).success).toBe(false),
  );
});

describe("phone numbers", () => {
  it("converts Indonesian local numbers to E.164", () => {
    expect(phoneSchema.parse("0812-3456 7890")).toBe("+6281234567890");
  });
  it("keeps E.164 numbers", () => expect(phoneSchema.parse("+6281234567890")).toBe("+6281234567890"));
  it("rejects garbage", () => expect(phoneSchema.safeParse("12345").success).toBe(false));
});

describe("forms", () => {
  it("lowercases emails", () => expect(emailSchema.parse("  Budi@Example.COM ")).toBe("budi@example.com"));
  it("requires 8+ character passwords on sign up", () => {
    const base = { name: "Budi Santoso", displayName: "budi", email: "budi@example.com" };
    expect(registerSchema.safeParse({ ...base, password: "short" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...base, password: "long enough", agree: true }).success).toBe(true);
    expect(registerSchema.safeParse({ ...base, password: "long enough", agree: false }).success).toBe(false);
  });
  it("checks the password confirmation", () => {
    expect(resetPasswordSchema.safeParse({ password: "password123", confirm: "password124" }).success).toBe(false);
  });
  it("treats empty optional profile fields as absent", () => {
    const parsed = profileSchema.parse({ name: "Budi Santoso", displayName: "budi", phone: "", city: " " });
    expect(parsed.phone).toBeUndefined();
    expect(parsed.city).toBeUndefined();
  });
});
