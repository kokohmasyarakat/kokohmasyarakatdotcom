"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveSettings } from "@/app/admin/settings/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, Section, useAdminError } from "./form-bits";

export function SettingsForm({ defaults, secrets }: { defaults: Record<string, string>; secrets: { metaCapi: boolean; gsc: boolean } }) {
  const t = useTranslations("admin.settings");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveSettings, null);
  const f = (name: string, opts: { placeholder?: string; area?: boolean } = {}) => (
    <Field label={t(`fields.${name}`)} hint={t.has(`hints.${name}`) ? t(`hints.${name}`) : undefined} error={err(state?.errors[name])}>
      {opts.area ? <Textarea name={name} rows={3} defaultValue={state?.values?.[name] ?? defaults[name]} placeholder={opts.placeholder} /> : <Input name={name} defaultValue={state?.values?.[name] ?? defaults[name]} placeholder={opts.placeholder} />}
    </Field>
  );
  const secret = (on: boolean, name: string) => (
    <p className="text-sm">
      <span className={`mr-2 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${on ? "bg-success/15 text-success" : "bg-muted"}`}>{on ? t("secretSet") : t("secretMissing")}</span>
      <code className="text-xs">{name}</code> · {t(`secrets.${name}`)}
    </p>
  );
  return (
    <form action={action} noValidate className="space-y-6">
      <FormStatus state={state} />
      <Section title={t("pixels")}>
        <p className="text-sm text-muted-foreground">{t("pixelsIntro")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {f("metaPixelId", { placeholder: "123456789012345" })}
          {f("tiktokPixelId", { placeholder: "C1A2B3C4D5E6F7G8H9I0" })}
          {f("ga4Id", { placeholder: "G-XXXXXXXXXX" })}
          {f("googleAdsId", { placeholder: "AW-123456789" })}
          {f("googleAdsSignupLabel")}
          {f("googleAdsEntryLabel")}
        </div>
        {secret(secrets.metaCapi, "META_CAPI_TOKEN")}
      </Section>
      <Section title={t("searchConsole")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {f("verification", { placeholder: '<meta name="google-site-verification" content="…">' })}
          {f("property", { placeholder: "sc-domain:kokohmasyarakat.com" })}
        </div>
        {secret(secrets.gsc, "GSC_SERVICE_ACCOUNT_JSON")}
      </Section>
      <Section title={t("seo")}>
        <div className="grid gap-4 sm:grid-cols-2">
          {f("primaryKeyword", { placeholder: "Marvel Hero Rush TCG" })}
          {f("contactEmail", { placeholder: "halo@kokohmasyarakat.com" })}
        </div>
        {f("sameAs", { area: true, placeholder: "https://instagram.com/…" })}
      </Section>
      <Button type="submit" disabled={pending}>{ta("save")}</Button>
    </form>
  );
}
