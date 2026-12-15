"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveSiteTexts } from "@/app/admin/content/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { EDITABLE_TEXTS } from "@/lib/site-text";
import { FormStatus, Section, useAdminError } from "./form-bits";

/** One section per editable text, with the English and Indonesian versions side by side. */
export function SiteTextsForm({ values }: { values: Record<string, string> }) {
  const t = useTranslations("admin.content");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveSiteTexts, null);
  const v = (k: string) => state?.values?.[k] ?? values[k] ?? "";
  return (
    <form action={action} noValidate className="space-y-6">
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      <FormStatus state={state} />
      {EDITABLE_TEXTS.map((key) => (
        <Section key={key} title={t(`keys.${key.replace(".", "_")}` as "keys.home_heroTitle")}>
          <div className="grid gap-4 md:grid-cols-2">
            {(["en", "id"] as const).map((locale) => (
              <Field key={locale} label={t(`lang.${locale}`)} error={err(state?.errors[`${locale}:${key}`])}>
                <Textarea name={`${locale}:${key}`} rows={key.startsWith("home.heroTitle") ? 2 : 6} defaultValue={v(`${locale}:${key}`)} />
              </Field>
            ))}
          </div>
        </Section>
      ))}
      <Button type="submit" disabled={pending}>{ta("save")}</Button>
    </form>
  );
}
