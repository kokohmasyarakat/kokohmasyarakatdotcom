import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/safe-next";

describe("safeNext", () => {
  it("keeps same-site paths", () => expect(safeNext("/me/tournaments?x=1")).toBe("/me/tournaments?x=1"));
  it.each(["//evil.com", "/\\evil.com", "/\t/evil.com", "/\n/evil.com", "/\r\n/evil.com", "https://evil.com", "evil.com", "", null, undefined])("refuses %s", (v) => expect(safeNext(v)).toBe("/"));
});
