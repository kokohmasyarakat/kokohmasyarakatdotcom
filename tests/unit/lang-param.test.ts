import { describe, expect, it } from "vitest";
import { idPath, langFromUrl, withLocaleCookie } from "@/lib/lang-param";

describe("?lang= URLs", () => {
  it("reads only id or en", () => {
    expect(langFromUrl(new URL("https://x.test/a?lang=id"))).toBe("id");
    expect(langFromUrl(new URL("https://x.test/a?lang=en"))).toBe("en");
    expect(langFromUrl(new URL("https://x.test/a?lang=fr"))).toBeNull();
    expect(langFromUrl(new URL("https://x.test/a"))).toBeNull();
  });
  it("replaces the locale cookie and keeps the others", () => {
    const r = withLocaleCookie(new Request("https://x.test/", { headers: { cookie: "a=1; locale=en; b=2" } }), "id");
    expect(r.headers.get("cookie")).toBe("a=1; b=2; locale=id");
    expect(withLocaleCookie(new Request("https://x.test/"), "id").headers.get("cookie")).toBe("locale=id");
  });
  it("builds the Indonesian path", () => {
    expect(idPath("/")).toBe("/?lang=id");
    expect(idPath("/a?x=1")).toBe("/a?x=1&lang=id");
  });
});
