"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setLocale } from "@/app/actions";
import { cn } from "@/lib/utils";

export function LocaleSwitch() {
  const locale = useLocale();
  const t = useTranslations("nav");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div role="group" aria-label={t("language")} className="flex rounded-lg border border-border text-xs font-semibold">
      {(["id", "en"] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          disabled={pending}
          onClick={() => start(async () => { await setLocale(l); router.refresh(); })}
          className={cn("min-h-9 min-w-9 px-2 uppercase first:rounded-l-lg last:rounded-r-lg", locale === l ? "bg-foreground text-white" : "hover:bg-muted")}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
