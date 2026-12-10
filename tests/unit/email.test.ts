import { describe, expect, it } from "vitest";
import { resetPasswordMessage, verifyEmailMessage } from "@/lib/email/templates";

describe("email templates", () => {
  it("builds a verification email in Indonesian with the link", () => {
    const m = verifyEmailMessage("id", "budi@example.com", "https://kokohmasyarakat.com/api/auth/verify-email?token=abc");
    expect(m.subject).toBe("Konfirmasi email kamu");
    expect(m.text).toContain("token=abc");
    expect(m.html).toContain("token=abc");
  });
  it("escapes the link in HTML", () => {
    const m = resetPasswordMessage("en", "a@b.c", 'https://x.test/?a=1&b="2"');
    expect(m.html).toContain("a=1&amp;b=&quot;2&quot;");
    expect(m.html).not.toContain('b="2"');
  });
});
