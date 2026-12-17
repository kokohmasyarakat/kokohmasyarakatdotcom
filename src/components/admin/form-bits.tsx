"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { FormMessage } from "@/components/ui/field";
import type { FormState } from "@/lib/domain/forms";

/** Turns an admin.errors key into text. */
export function useAdminError() {
  const t = useTranslations("admin.errors");
  return (code: string | undefined) => (code ? t(code as "generic") : undefined);
}

export function FormStatus({ state, created }: { state: FormState; created?: boolean }) {
  const t = useTranslations("admin");
  if (state?.ok || (created && !state)) return <FormMessage kind="success">{t("saved")}</FormMessage>;
  if (state && !state.ok) return <FormMessage kind="error">{t(`errors.${state.errors.form ?? "form"}` as "errors.form")}</FormMessage>;
  return null;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    // min-w-0: a fieldset is never narrower than its content by default, so a file input widened the page on phones.
    <fieldset className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-border bg-surface p-5 sm:p-6">
      <legend className="px-1 text-lg font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}
