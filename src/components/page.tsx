import type { ReactNode } from "react";

export function PageShell({ title, children, narrow }: { title: string; children: ReactNode; narrow?: boolean }) {
  return (
    <div className={narrow ? "mx-auto max-w-md" : "mx-auto max-w-3xl"}>
      <h1 className="mb-6 text-2xl font-bold sm:text-3xl">{title}</h1>
      <div className="space-y-6">{children}</div>
    </div>
  );
}
