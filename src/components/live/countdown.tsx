"use client";

import { useEffect, useState } from "react";

/** The clock of a round, by the phone's own time. It stays empty until the page runs, so the server and phone never disagree. */
export function Countdown({ endsAt, label, over }: { endsAt: number; label: string; over: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => (clearTimeout(first), clearInterval(timer));
  }, []);
  const left = now === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  if (left === 0) return <p role="alert" className="font-display text-3xl text-danger">{over}</p>;
  return <p role="timer" aria-label={label} className="font-display text-3xl tabular-nums">{left === null ? "--:--" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</p>;
}
