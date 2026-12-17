import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageShell({
  title,
  children,
  narrow,
  wide,
  actions,
}: {
  title: string;
  children: ReactNode;
  narrow?: boolean;
  wide?: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className={cn("mx-auto", narrow ? "max-w-md" : wide ? "max-w-6xl" : "max-w-3xl")}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl sm:text-5xl">{title}</h1>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className="space-y-6">{children}</div>
    </div>
  );
}
