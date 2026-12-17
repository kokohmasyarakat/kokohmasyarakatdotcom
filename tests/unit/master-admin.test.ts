import { describe, expect, it, vi } from "vitest";

describe("master admins", () => {
  it("needs both the admin role and a master email", async () => {
    const { isAdmin, isMasterEmail } = await import("@/lib/master-admin");
    expect(isAdmin({ role: "admin", email: "kokoh.masyarakat@gmail.com" })).toBe(true);
    expect(isAdmin({ role: "admin", email: " Yousuf@WeAreCollaborative.net " })).toBe(true);
    expect(isAdmin({ role: "player", email: "kokoh.masyarakat@gmail.com" })).toBe(false);
    expect(isAdmin({ role: "admin", email: "someone.else@gmail.com" })).toBe(false);
    expect(isAdmin(null)).toBe(false);
    expect(isMasterEmail(undefined)).toBe(false);
  });

  it("accepts the local seed admin only outside production builds", async () => {
    expect((await import("@/lib/master-admin")).isAdmin({ role: "admin", email: "admin@example.com" })).toBe(true);
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    try {
      const prod = await import("@/lib/master-admin");
      expect(prod.isAdmin({ role: "admin", email: "admin@example.com" })).toBe(false);
      expect(prod.isAdmin({ role: "admin", email: "kokoh.masyarakat@gmail.com" })).toBe(true);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
