"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

type Labels = Record<"dashboard" | "series" | "tournaments" | "users" | "sponsors" | "pages" | "content" | "analytics" | "audiences" | "seo" | "settings" | "audit", string>;

export function AdminNav({ labels }: { labels: Labels }) {
  const path = usePathname();
  const items = [
    { href: "/admin", label: labels.dashboard, active: path === "/admin" },
    { href: "/admin/tournaments", label: labels.tournaments, active: path.startsWith("/admin/tournaments") },
    { href: "/admin/series", label: labels.series, active: path.startsWith("/admin/series") },
    { href: "/admin/users", label: labels.users, active: path.startsWith("/admin/users") },
    { href: "/admin/sponsors", label: labels.sponsors, active: path.startsWith("/admin/sponsors") },
    { href: "/admin/pages", label: labels.pages, active: path.startsWith("/admin/pages") },
    { href: "/admin/content", label: labels.content, active: path.startsWith("/admin/content") },
    { href: "/admin/analytics", label: labels.analytics, active: path.startsWith("/admin/analytics") },
    { href: "/admin/audiences", label: labels.audiences, active: path.startsWith("/admin/audiences") },
    { href: "/admin/seo", label: labels.seo, active: path.startsWith("/admin/seo") },
    { href: "/admin/settings", label: labels.settings, active: path.startsWith("/admin/settings") },
    { href: "/admin/audit", label: labels.audit, active: path.startsWith("/admin/audit") },
  ];
  return (
    <nav aria-label="Admin" className="mx-auto flex max-w-5xl gap-1 overflow-x-auto rounded-lg border border-border bg-surface p-1">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn("min-h-9 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium", i.active ? "bg-foreground text-white" : "hover:bg-muted")}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
