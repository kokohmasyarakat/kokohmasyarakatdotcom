"use client";

import { useRef, type ReactNode } from "react";

/**
 * A <details> menu that opens while the pointer is over it and closes when it leaves. Click,
 * touch and keyboard still toggle it as a normal <details>.
 */
export function HoverMenu({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const set = (open: boolean, pointerType: string) => {
    if (pointerType !== "mouse" || !ref.current) return;
    clearTimeout(timer.current);
    // A short delay on close lets the pointer cross the gap between the button and the panel.
    if (open) ref.current.open = true;
    else timer.current = setTimeout(() => ref.current && (ref.current.open = false), 150);
  };
  return (
    <details
      ref={ref}
      className="relative"
      onPointerEnter={(e) => set(true, e.pointerType)}
      onPointerLeave={(e) => set(false, e.pointerType)}
    >
      {summary}
      {children}
    </details>
  );
}
