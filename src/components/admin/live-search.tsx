"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { cn } from "@/lib/utils";

/**
 * The `q` box of an admin list: the list updates as you type (after a short pause), keeping the
 * page's other filters. It stays inside the page's GET form, so Enter and the button still work.
 */
export function LiveSearch({ defaultValue, placeholder, className }: { defaultValue: string; placeholder: string; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const onChange = (value: string) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const next = new URLSearchParams(params);
      if (value.trim()) next.set("q", value.trim());
      else next.delete("q");
      const qs = next.toString();
      startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
    }, 250);
  };

  return (
    <input
      type="search"
      name="q"
      defaultValue={defaultValue}
      placeholder={placeholder}
      aria-label={placeholder}
      aria-busy={pending}
      autoComplete="off"
      onChange={(e) => onChange(e.target.value)}
      className={cn("h-10 w-full max-w-sm rounded-lg border border-border bg-surface px-3 text-sm transition-opacity", pending && "opacity-70", className)}
    />
  );
}
