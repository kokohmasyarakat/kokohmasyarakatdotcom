"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts up from 0 when it scrolls into view; renders the final value on the server and under reduced motion. */
export function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || value === 0) return;
    setShown(0);
    let frame = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const p = Math.min(1, (now - start) / 1200);
        setShown(Math.round(value * (1 - (1 - p) ** 3)));
        if (p < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(frame); };
  }, [value]);
  return <span ref={ref} className="tabular-nums">{shown.toLocaleString("en-US")}</span>;
}

/** Days, hours, minutes and seconds until `to`; empty until mounted so server and client agree. */
export function Countdown({ to, labels }: { to: string; labels: [string, string, string, string] }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick);
    const id = setInterval(tick, 1000);
    return () => { clearTimeout(first); clearInterval(id); };
  }, []);
  const left = now === null ? null : Math.max(0, new Date(to).getTime() - now);
  const parts = left === null ? [null, null, null, null] : [86_400_000, 3_600_000, 60_000, 1000].map((unit, i, all) => Math.floor((i ? left % all[i - 1]! : left) / unit));
  return (
    <div className="grid grid-cols-4 gap-2" role="timer" aria-live="off">
      {parts.map((n, i) => (
        <div key={labels[i]} className="skew-panel bg-white/5 px-2 py-2 text-center ring-1 ring-white/10">
          <div className="font-display text-3xl tabular-nums sm:text-4xl">{n === null ? "--" : String(n).padStart(2, "0")}</div>
          <div className="font-cond text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">{labels[i]}</div>
        </div>
      ))}
    </div>
  );
}

/** Feeds pointer position into --rx / --ry so the 3D stage leans toward the cursor. */
export function Tilt({ children, className, max = 10 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || !window.matchMedia("(pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--rx", `${((e.clientX - r.left) / r.width - 0.5) * max * 2}deg`);
      el.style.setProperty("--ry", `${-((e.clientY - r.top) / r.height - 0.5) * max}deg`);
    };
    const leave = () => { el.style.removeProperty("--rx"); el.style.removeProperty("--ry"); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => { el.removeEventListener("pointermove", move); el.removeEventListener("pointerleave", leave); };
  }, [max]);
  return <div ref={ref} className={className}>{children}</div>;
}

/** Card with a front and back; a real button flips it, so it works by tap, click and keyboard. */
export function FlipCard({ front, back, showLabel, hideLabel, className }: { front: ReactNode; back: ReactNode; showLabel: string; hideLabel: string; className?: string }) {
  const [flipped, setFlipped] = useState(false);
  return (
    // Flex column: with h-full the card took the wrapper's whole height and pushed the button under the next card.
    <div className={`flex flex-col [perspective:1200px] ${className ?? ""}`}>
      <div className={`relative grid flex-1 transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? "[transform:rotateY(180deg)]" : ""}`}>
        <div className="[grid-area:1/1] [backface-visibility:hidden]" inert={flipped}>{front}</div>
        <div className="[grid-area:1/1] [backface-visibility:hidden] [transform:rotateY(180deg)]" inert={!flipped}>{back}</div>
      </div>
      <button type="button" aria-expanded={flipped} onClick={() => setFlipped((f) => !f)} className="relative z-10 mt-1 min-h-8 self-start font-cond text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground">
        ⟲ {flipped ? hideLabel : showLabel}
      </button>
    </div>
  );
}
