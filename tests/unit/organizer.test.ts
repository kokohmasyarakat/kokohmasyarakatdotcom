import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import id from "../../messages/id.json";
import { resultKey, resultOptions } from "@/lib/tournament/result-options";
import { isValidResult, sideWins } from "@/lib/tournament/swiss";

describe("results a TO can choose", () => {
  it("are all allowed by the rules, all different, and never a draw", () => {
    for (const bestOf of [1, 3] as const) for (const topCut of [false, true]) {
      const options = resultOptions(bestOf, topCut);
      expect(options.every((r) => isValidResult({ b: "x" }, r, bestOf))).toBe(true);
      expect(new Set(options.map(resultKey)).size).toBe(options.length);
      expect(options.some((r) => r.kind === "win" && r.games[0] === r.games[1])).toBe(false);
      // Someone always advances in the top cut.
      if (topCut) expect(options.every((r) => sideWins(r, "a") !== sideWins(r, "b"))).toBe(true);
    }
    expect(resultOptions(1, false)).toHaveLength(6);
    expect(resultOptions(3, false)).toHaveLength(10);
  });
});

describe.each(["organizer", "live"] as const)("texts of the %s pages", (page) => {
  const keys = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [`${p}${k}`] : keys(v, `${p}${k}.`)));
  it("exist in both languages, with the same values filled in", () => {
    expect(keys(id[page])).toEqual(keys(en[page]));
    const vars = (s: string) => [...s.matchAll(/\{(\w+)/g)].map((m) => m[1]).sort();
    const get = (o: object, k: string) => k.split(".").reduce<unknown>((x, y) => (x as Record<string, unknown>)[y], o) as string;
    for (const k of keys(en[page])) expect([k, vars(get(id[page], k))]).toEqual([k, vars(get(en[page], k))]);
  });
});
