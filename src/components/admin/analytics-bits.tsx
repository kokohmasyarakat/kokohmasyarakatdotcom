import type { ReactNode } from "react";
import { Card, CardTitle } from "@/components/ui/card";

const nf = new Intl.NumberFormat("id-ID");
export const num = (n: number | null | undefined) => nf.format(n ?? 0);
export const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : "–");

export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </Card>
  );
}

/** Ranked rows with a thin magnitude bar behind the label; the number is always printed. */
export function BarList({ title, rows, empty, valueLabel }: { title: string; rows: { label: string; value: number; sub?: string }[]; empty: string; valueLabel: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card className="p-4 sm:p-5">
      <CardTitle className="mb-3 text-base">{title}</CardTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <table className="w-full text-sm">
          <thead className="sr-only">
            <tr><th>{title}</th><th>{valueLabel}</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} title={`${r.label}: ${num(r.value)} ${valueLabel}${r.sub ? ` · ${r.sub}` : ""}`}>
                <td className="relative py-1 pr-2">
                  <span aria-hidden className="absolute inset-y-0.5 left-0 rounded-r bg-brand/15" style={{ width: `${(r.value / max) * 100}%` }} />
                  <span className="relative block truncate px-1.5">{r.label}</span>
                </td>
                <td className="w-16 py-1 text-right tabular-nums">{num(r.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** Visitors per day as thin bars on one axis, with a tooltip per bar and the max labelled. */
export function DailyChart({ title, days, label }: { title: string; days: { day: string; visitors: number; pageviews: number }[]; label: (d: { day: string; visitors: number; pageviews: number }) => string }) {
  const max = Math.max(1, ...days.map((d) => d.visitors));
  const w = 720;
  const h = 140;
  const step = w / Math.max(days.length, 1);
  const bw = Math.max(2, Math.min(18, step - 2));
  return (
    <Card className="p-4 sm:p-5">
      <div className="mb-2 flex items-baseline justify-between">
        <CardTitle className="text-base">{title}</CardTitle>
        <span className="text-xs text-muted-foreground">max {num(max)}</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h + 18}`} className="h-auto w-full" role="img" aria-label={title}>
        <line x1="0" x2={w} y1={h} y2={h} stroke="currentColor" strokeOpacity="0.15" />
        {days.map((d, i) => {
          const bh = Math.max(d.visitors ? 2 : 0, (d.visitors / max) * (h - 6));
          const x = i * step + (step - bw) / 2;
          return (
            <g key={d.day}>
              <rect x={i * step} y={0} width={step} height={h} fill="transparent">
                <title>{label(d)}</title>
              </rect>
              <rect x={x} y={h - bh} width={bw} height={bh} rx={Math.min(4, bw / 2)} className="fill-brand" pointerEvents="none" />
            </g>
          );
        })}
        {days.length > 0 && (
          <>
            <text x="0" y={h + 14} fontSize="11" className="fill-muted-foreground">{days[0]!.day}</text>
            <text x={w} y={h + 14} fontSize="11" textAnchor="end" className="fill-muted-foreground">{days[days.length - 1]!.day}</text>
          </>
        )}
      </svg>
    </Card>
  );
}

export function Funnel({ title, steps }: { title: string; steps: { label: string; count: number }[] }) {
  // Bars scale to the largest step: sign-ups can outnumber tracked visitors (tracking started later,
  // ad blockers), and scaling to the first step drew bars past the card.
  const top = Math.max(1, ...steps.map((s) => s.count));
  return (
    <Card className="p-4 sm:p-5">
      <CardTitle className="mb-3 text-base">{title}</CardTitle>
      <ol className="space-y-2">
        {steps.map((s, i) => (
          <li key={s.label} className="grid grid-cols-[8rem_1fr_6rem] items-center gap-3 text-sm">
            <span>{s.label}</span>
            <span className="h-3 min-w-0 overflow-hidden rounded-r bg-muted">
              <span className="block h-3 rounded-r bg-brand" style={{ width: `${Math.max(s.count ? 1 : 0, (s.count / top) * 100)}%` }} />
            </span>
            <span className="text-right tabular-nums">
              {num(s.count)} <span className="text-xs text-muted-foreground">{i > 0 && s.count <= steps[i - 1]!.count ? pct(s.count, steps[i - 1]!.count) : ""}</span>
            </span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function RangeTabs({ base, days, labels }: { base: string; days: number; labels: Record<number, string> }): ReactNode {
  return (
    <div className="flex gap-1 rounded-lg border border-border bg-surface p-1 text-sm">
      {[7, 30, 90].map((d) => (
        <a key={d} href={`${base}?days=${d}`} aria-current={d === days ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${d === days ? "bg-brand text-white" : "hover:bg-muted"}`}>
          {labels[d]}
        </a>
      ))}
    </div>
  );
}
