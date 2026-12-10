import type { PointsTableRow } from "@/db/schema";

/** The brief's default for the first series (BRIEF 14.3). */
export const DEFAULT_POINTS_TABLE_TEXT = "1 = 100\n2 = 75\n3 = 60\n4 = 50\n5-8 = 35\n9-16 = 20";
export const DEFAULT_PARTICIPATION_POINTS = 5;
const MAX_PLACE = 256;

export type PointsBand = { from: number; to: number; points: number };
export type ParseResult = { ok: true; rows: PointsTableRow[] } | { ok: false; line: number };

/**
 * Parses one rule per line, "place = points" or "from-to = points" (":" also works), into one row
 * per place. Places must not repeat; blank lines are ignored. `line` is 1-based on failure.
 */
export function parsePointsTable(text: string): ParseResult {
  const rows: PointsTableRow[] = [];
  const seen = new Set<number>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = (lines[i] ?? "").trim();
    if (!line) continue;
    const m = line.match(/^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?\s*[=:]\s*(\d{1,6})$/);
    if (!m) return { ok: false, line: i + 1 };
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    const points = Number(m[3]);
    if (from < 1 || to < from || to > MAX_PLACE) return { ok: false, line: i + 1 };
    for (let place = from; place <= to; place++) {
      if (seen.has(place)) return { ok: false, line: i + 1 };
      seen.add(place);
      rows.push({ place, points });
    }
  }
  if (rows.length === 0) return { ok: false, line: 1 };
  rows.sort((a, b) => a.place - b.place);
  return { ok: true, rows };
}

/** Groups consecutive places with the same points: [1..4 distinct, 5-8 = 35, ...]. */
export function pointsBands(rows: PointsTableRow[]): PointsBand[] {
  const sorted = [...rows].sort((a, b) => a.place - b.place);
  const bands: PointsBand[] = [];
  for (const row of sorted) {
    const last = bands.at(-1);
    if (last && last.to + 1 === row.place && last.points === row.points) last.to = row.place;
    else bands.push({ from: row.place, to: row.place, points: row.points });
  }
  return bands;
}

/** The editable text form of a stored table; parsePointsTable(formatPointsTable(x)) returns x. */
export function formatPointsTable(rows: PointsTableRow[]) {
  return pointsBands(rows)
    .map((b) => (b.from === b.to ? `${b.from} = ${b.points}` : `${b.from}-${b.to} = ${b.points}`))
    .join("\n");
}
