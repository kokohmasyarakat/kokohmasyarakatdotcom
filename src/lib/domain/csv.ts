/**
 * CSV for spreadsheets. Cells starting with = + - @ (or a tab/CR) are prefixed with a quote so a
 * spreadsheet never runs them as formulas (CSV injection), then every cell is quoted.
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function toCsv(rows: unknown[][]): string {
  // BOM so Excel opens UTF-8 names correctly; CRLF as RFC 4180 says.
  return "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
