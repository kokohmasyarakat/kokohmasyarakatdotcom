import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { DEFAULT_BONUS_POINTS } from "@/db/schema";
import { checkResults, parsePlacement, parseResultsTable, splitDelimited } from "@/lib/domain/results-input";
import { computeLeaderboard, placeOfPlacement, pointsFor, storedBonus } from "@/lib/leaderboard";
import { readXlsxRows } from "@/lib/xlsx";

const players = [
  { userId: "u1", displayName: "budi", name: "Budi Santoso" },
  { userId: "u2", displayName: "sari", name: "Sari Dewi" },
  { userId: "u3", displayName: "andi", name: "Andi Wijaya" },
];

describe("parsePlacement", () => {
  it("reads band names in English and Indonesian, numbers and empty cells", () => {
    expect(parsePlacement("Champion")).toBe("champion");
    expect(parsePlacement("juara 2")).toBe("runnerUp");
    expect(parsePlacement("Top 4")).toBe("top4");
    expect(parsePlacement("7")).toBe("top8");
    expect(parsePlacement("")).toBeNull();
    expect(parsePlacement("first loser")).toBeUndefined();
  });
});

describe("parseResultsTable", () => {
  it("reads a header in any column order and matches display or full names", () => {
    const { rows, errors } = parseResultsTable(
      splitDelimited("W,Player,Placement,L,WO\n5,budi,champion,0,0\n3,Sari Dewi,top 4,2,1\n"),
      players,
    );
    expect(errors).toEqual([]);
    expect(rows).toEqual([
      { userId: "u1", placement: "champion", wins: 5, losses: 0, noShowLosses: 0 },
      { userId: "u2", placement: "top4", wins: 3, losses: 2, noShowLosses: 1 },
    ]);
  });
  it("falls back to player, placement, W, L, WO and reports bad lines", () => {
    const { rows, errors } = parseResultsTable(splitDelimited("budi\tchampion\t5\t0\t0\nnobody\ttop 4\t1\t1\t0\nbudi\ttop 8\t1\t1\t0\nandi\tsemi-pro\t1\t1\t0"), players);
    expect(rows).toHaveLength(1);
    expect(errors).toEqual([
      { line: 2, kind: "unknownPlayer" },
      { line: 3, kind: "duplicate" },
      { line: 4, kind: "placement" },
    ]);
  });
});

describe("checkResults", () => {
  const allowed = new Set(["u1", "u2", "u3"]);
  it("needs a placement on every row and respects band sizes", () => {
    expect(checkResults([{ userId: "u1", placement: null }], allowed)).toEqual({ kind: "missingPlace", userId: "u1" });
    expect(checkResults([{ userId: "u1", placement: "champion" }, { userId: "u2", placement: "champion" }], allowed)).toEqual({ kind: "tooMany", placement: "champion", max: 1 });
    expect(checkResults([{ userId: "u1", placement: "champion" }, { userId: "u2", placement: "top4" }, { userId: "u3", placement: "top4" }], allowed)).toBeNull();
  });
});

describe("placement points", () => {
  it("derives tie places and scores with the band's bonus", () => {
    const all = ["champion", "runnerUp", "top4", "top4", "top8"] as const;
    expect(all.map((p) => placeOfPlacement(p, all))).toEqual([1, 2, 3, 3, 5]);
    // (5×3 + 2×2 + 1×0 + 40) × 5 players
    expect(pointsFor({ place: 3, placement: "top4", wins: 3, losses: 2, noShowLosses: 0 }, DEFAULT_BONUS_POINTS, 5)).toBe(295);
  });
});

describe("stored scores", () => {
  it("reads the bonus back out of a stored final score", () => {
    expect(storedBonus({ wins: 4, losses: 1, noShowLosses: null, pointsAwarded: (20 + 2 + 80) * 29 }, 29)).toBe(80);
    expect(storedBonus({ wins: 1, losses: 0, noShowLosses: 0, pointsAwarded: null }, 29)).toBeNull();
  });
  it("ranks the best single finish by placement band", () => {
    const row = (userId: string, placement: "top4" | "top8" | "none", place: number) => ({ userId, tournamentId: "t", startsAt: 0, place, placement, pointsAwarded: 100 });
    const board = computeLeaderboard([row("a", "top8", 5), row("b", "top4", 3), row("c", "none", 9)], { countingRule: "all", bestNCount: null, tiebreakers: ["best_single_finish"] });
    expect(board.map((s) => [s.userId, s.bestFinish, s.rank])).toEqual([["b", "top4", 1], ["a", "top8", 2], ["c", "none", 3]]);
  });
});

/** A minimal .xlsx: a zip with one stored and one deflated entry, as Excel writes them. */
function xlsx(files: Record<string, string>) {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  Object.entries(files).forEach(([name, text], i) => {
    const raw = enc.encode(text);
    const deflate = i % 2 === 1;
    const data = deflate ? new Uint8Array(deflateRawSync(raw)) : raw;
    const nameBytes = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, deflate ? 8 : 0, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    locals.push(new Uint8Array(local.buffer), nameBytes, data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(10, deflate ? 8 : 0, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, raw.length, true);
    dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  });
  const dirSize = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, offset, true);
  const parts = [...locals, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((n, b) => n + b.length, 0));
  let p = 0;
  for (const b of parts) (out.set(b, p), (p += b.length));
  return out.buffer;
}

describe("readXlsxRows", () => {
  it("reads shared strings, numbers, inline strings and gaps from the first sheet", async () => {
    const buf = xlsx({
      "xl/workbook.xml": '<workbook><sheets><sheet name="Results" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/sharedStrings.xml": "<sst><si><t>Player</t></si><si><t>budi &amp; co</t></si><si><r><t>Top</t></r><r><t xml:space=\"preserve\"> 4</t></r></si></sst>",
      "xl/worksheets/sheet1.xml":
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>W</t></is></c></row>' +
        '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3" t="s"><v>2</v></c><c r="C3"><v>5</v></c></row></sheetData></worksheet>',
    });
    expect(await readXlsxRows(buf)).toEqual([["Player", "", "W"], [], ["budi & co", "Top 4", "5"]]);
  });
});
