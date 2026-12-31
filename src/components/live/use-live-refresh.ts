"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const EVERY = 10_000;

/**
 * Asks every 10 seconds whether the event changed and only then loads the page's data again. It rests
 * while the phone is locked or the tab is hidden, and asks at once on return. True when the last try failed.
 */
export function useLiveRefresh(slug: string, version: number, active: boolean) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    // Up to 2 seconds extra, so a hall full of phones does not ask in the same moment.
    const plan = () => {
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(check, EVERY + Math.random() * 2_000);
    };
    async function check() {
      if (document.hidden) return; // Coming back starts it again.
      try {
        const r = await fetch(`/api/live/${encodeURIComponent(slug)}?v=${version}`, { cache: "no-store", signal: AbortSignal.timeout(8_000) });
        if (stopped) return;
        setOffline(!r.ok);
        if (r.status === 200) router.refresh();
      } catch {
        if (!stopped) setOffline(true);
      }
      plan();
    }
    const onVisible = () => {
      if (document.hidden) return clearTimeout(timer);
      clearTimeout(timer);
      void check();
    };
    plan();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [slug, version, active, router]);
  return offline;
}
