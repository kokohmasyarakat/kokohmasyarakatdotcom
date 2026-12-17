import { PLACEMENTS, type Placement } from "@/db/schema";
import { PLACEMENT_LIMITS, placementFromPlace } from "@/lib/leaderboard";

/** One result as the admin enters it. The place is derived from the placement on the server. */
export type ResultRow = { userId: string; placement: Placement | null; wins: number | null; losses: number | null; noShowLosses: number | null };

export type ImportError = { line: number; kind: "columns" | "unknownPlayer" | "number" | "duplicate" | "placement" };

const num = (s: string | undefined): number | null | undefined => {
  const v = (s ?? "").trim();
  if (v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
};

/**
 * A placement from a sheet cell: a band name in English or Indonesian ("Champion", "Juara",
 * "Runner-up", "Top 4", "top8", ...), or a finishing place (1, 2, "3rd", 12), or empty / "-" for
 * no placement bonus. Returns undefined when the cell cannot be read.
 */
export function parsePlacement(cell: string | undefined): Placement | null | undefined {
  const v = (cell ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (v === "") return null;
  if (["champion", "winner", "juara", "juara1", "1st"].includes(v)) return "champion";
  if (["runnerup", "finalist", "juara2", "2nd"].includes(v)) return "runnerUp";
  if (["none", "noplacement", "participant", "peserta", "tidakada"].includes(v) || /^[-–]$/.test(v)) return "none";
  const top = v.match(/^top(4|8|16)$/);
  if (top) return `top${top[1]}` as Placement;
  if ((PLACEMENTS as readonly string[]).includes(v)) return v as Placement;
  const place = v.match(/^(\d+)(st|nd|rd|th)?$/);
  if (place && Number(place[1]) > 0) return placementFromPlace(Number(place[1]));
  return undefined;
}

type Column = "player" | "placement" | "wins" | "losses" | "noShowLosses";
const HEADERS: [Column, RegExp][] = [
  ["noShowLosses", /^(wo|w\.o\.?|noshow.*|no.show.*|walkover)$/],
  ["placement", /^(placement|place|rank|posisi|peringkat|juara|finish)$/],
  ["wins", /^(w|win|wins|menang)$/],
  ["losses", /^(l|loss|losses|kalah)$/],
  ["player", /^(display.?name|player|name|username|nama|pemain|nama.?tampilan)$/],
];

/** Column positions from a header row, or null when the row is not a header. */
function readHeader(cells: string[]): Record<Column, number> | null {
  const found: Partial<Record<Column, number>> = {};
  cells.forEach((c, i) => {
    const key = c.trim().toLowerCase();
    const col = HEADERS.find(([, re]) => re.test(key))?.[0];
    if (col && found[col] === undefined) found[col] = i;
  });
  if (found.player === undefined || found.placement === undefined) return null;
  return { player: found.player, placement: found.placement, wins: found.wins ?? -1, losses: found.losses ?? -1, noShowLosses: found.noShowLosses ?? -1 };
}

const POSITIONAL: Record<Column, number> = { player: 0, placement: 1, wins: 2, losses: 3, noShowLosses: 4 };

/**
 * Reads results from rows of cells (a CSV, an Excel sheet, or a paste). With a header row the
 * columns may come in any order (player, placement, W, L, WO); without one they are
 * `player, placement, wins, losses, wo`. Players are matched, ignoring capitals, by display name
 * or, when unique, by full name.
 */
export function parseResultsTable(
  table: string[][],
  players: { userId: string; displayName: string; name?: string }[],
): { rows: ResultRow[]; errors: ImportError[] } {
  const byName = new Map(players.map((p) => [p.displayName.toLowerCase(), p.userId]));
  const fullNames = new Map<string, string | null>();
  for (const p of players) if (p.name) fullNames.set(p.name.toLowerCase(), fullNames.has(p.name.toLowerCase()) ? null : p.userId);
  const rows: ResultRow[] = [];
  const errors: ImportError[] = [];
  const seen = new Set<string>();
  const firstUsed = table.findIndex((r) => r.some((c) => c.trim() !== ""));
  const header = firstUsed >= 0 ? readHeader(table[firstUsed]!) : null;
  const cols = header ?? POSITIONAL;

  table.forEach((cells, i) => {
    if ((header && i <= firstUsed) || cells.every((c) => c.trim() === "")) return;
    const line = i + 1;
    const at = (c: Column) => (cols[c] < 0 ? "" : (cells[cols[c]] ?? ""));
    const key = at("player").trim().replace(/^@/, "").toLowerCase();
    if (!key || cells.length < 2) return void errors.push({ line, kind: "columns" });
    const userId = byName.get(key) ?? fullNames.get(key) ?? undefined;
    if (!userId) return void errors.push({ line, kind: "unknownPlayer" });
    if (seen.has(userId)) return void errors.push({ line, kind: "duplicate" });
    seen.add(userId);
    const placement = parsePlacement(at("placement"));
    if (placement === undefined) return void errors.push({ line, kind: "placement" });
    const [wins, losses, noShowLosses] = (["wins", "losses", "noShowLosses"] as const).map((c) => num(at(c)));
    if ([wins, losses, noShowLosses].includes(undefined)) return void errors.push({ line, kind: "number" });
    rows.push({ userId, placement, wins: wins!, losses: losses!, noShowLosses: noShowLosses! });
  });
  return { rows, errors };
}

/** Splits CSV or pasted text into cells: comma, semicolon or tab separated, quotes allowed. */
export function splitDelimited(text: string): string[][] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const sample = lines.find((l) => l.trim()) ?? "";
  const sep = sample.includes("\t") ? "\t" : sample.includes(";") ? ";" : ",";
  return lines.map((line) => {
    const cells: string[] = [];
    let cur = "";
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
        else if (ch === '"') quoted = false;
        else cur += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === sep) cells.push(cur), (cur = "");
      else cur += ch;
    }
    cells.push(cur);
    return cells.map((c) => c.trim());
  });
}

export type ResultsProblem =
  | { kind: "missingPlace"; userId: string }
  | { kind: "unknownPlayer"; userId: string }
  | { kind: "tooMany"; placement: Placement; max: number }
  | { kind: "empty" };

/** Checks before saving: every player has a placement, no band is over-full, no unknown players. */
export function checkResults(rows: { userId: string; placement: Placement | null }[], allowedUserIds: Set<string>): ResultsProblem | null {
  if (rows.length === 0) return { kind: "empty" };
  for (const r of rows) {
    if (!allowedUserIds.has(r.userId)) return { kind: "unknownPlayer", userId: r.userId };
    if (!r.placement) return { kind: "missingPlace", userId: r.userId };
  }
  for (const p of PLACEMENTS) {
    const max = PLACEMENT_LIMITS[p];
    if (rows.filter((r) => r.placement === p).length > max) return { kind: "tooMany", placement: p, max };
  }
  return null;
}
