"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormMessage } from "@/components/ui/field";
import type { FormState } from "@/lib/domain/forms";

/** Turns an admin.errors key (optionally "key:n") into text. */
export function useAdminError() {
  const t = useTranslations("admin.errors");
  return (code: string | undefined) => {
    if (!code) return undefined;
    const [key, n] = code.split(":");
    return key === "pointsLine" ? t("pointsLine", { line: Number(n) }) : t((key ?? "generic") as "generic");
  };
}

export function FormStatus({ state, created }: { state: FormState; created?: boolean }) {
  const t = useTranslations("admin");
  if (state?.ok || (created && !state)) return <FormMessage kind="success">{t("saved")}</FormMessage>;
  if (state && !state.ok) return <FormMessage kind="error">{t(`errors.${state.errors.form ?? "form"}` as "errors.form")}</FormMessage>;
  return null;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-[var(--radius-card)] border border-border bg-surface p-5 sm:p-6">
      <legend className="px-1 text-lg font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}
