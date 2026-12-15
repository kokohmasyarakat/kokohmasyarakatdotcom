import { validatePlaces } from "@/lib/leaderboard";

export type ResultRow = { userId: string; place: number | null; wins: number | null; losses: number | null; noShowLosses: number | null; score: number | null };

export type PasteError = { line: number; kind: "columns" | "unknownPlayer" | "number" | "duplicate" };

const num = (s: string | undefined, decimal = false): number | null | undefined => {
  const v = (s ?? "").trim().replace(",", decimal ? "." : ",");
  if (v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!decimal && !Number.isInteger(n))) return undefined;
  return n;
};

/**
 * Parses pasted rows `display_name,place,wins,losses,wo,score` (wo = no-show losses) (comma, semicolon or tab, so a
 * copy from Excel or Google Sheets works; a header line is skipped). Display names are matched
 * without regard to capitals against the players in the grid.
 */
export function parseResultsPaste(text: string, players: { userId: string; displayName: string }[]): { rows: ResultRow[]; errors: PasteError[] } {
  const byName = new Map(players.map((p) => [p.displayName.toLowerCase(), p.userId]));
  const rows: ResultRow[] = [];
  const errors: PasteError[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const cells = line.split(line.includes("\t") ? "\t" : line.includes(";") ? ";" : ",").map((c) => c.trim().replace(/^"|"$/g, ""));
    if (i === 0 && /display/i.test(cells[0] ?? "")) return;
    if (cells.length < 2) return void errors.push({ line: i + 1, kind: "columns" });
    const userId = byName.get((cells[0] ?? "").replace(/^@/, "").toLowerCase());
    if (!userId) return void errors.push({ line: i + 1, kind: "unknownPlayer" });
    if (seen.has(userId)) return void errors.push({ line: i + 1, kind: "duplicate" });
    seen.add(userId);
    const [place, wins, losses, noShowLosses] = [1, 2, 3, 4].map((k) => num(cells[k]));
    const score = num(cells[5], true);
    if ([place, wins, losses, noShowLosses, score].includes(undefined) || place === null || place === 0)
      return void errors.push({ line: i + 1, kind: "number" });
    rows.push({ userId, place: place!, wins: wins!, losses: losses!, noShowLosses: noShowLosses!, score: score! });
  });
  return { rows, errors };
}

export type ResultsProblem =
  | { kind: "missingPlace"; userId: string }
  | { kind: "unknownPlayer"; userId: string }
  | { kind: "places"; expected: number; got: number }
  | { kind: "empty" };

/** Checks before saving (BRIEF 5.4): every player has a place, places make sense, no unknown players. */
export function checkResults(rows: ResultRow[], allowedUserIds: Set<string>): ResultsProblem | null {
  if (rows.length === 0) return { kind: "empty" };
  for (const r of rows) {
    if (!allowedUserIds.has(r.userId)) return { kind: "unknownPlayer", userId: r.userId };
    if (r.place === null || r.place < 1) return { kind: "missingPlace", userId: r.userId };
  }
  const bad = validatePlaces(rows.map((r) => r.place!));
  return bad ? { kind: "places", ...bad } : null;
}
