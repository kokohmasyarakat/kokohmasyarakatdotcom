"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveContentPage } from "@/app/admin/pages/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Select, Textarea } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, Section, useAdminError } from "./form-bits";

export type ContentFormValues = Record<string, string> & { indexable: string };

/** Title, Markdown body, FAQ and SEO fields in English and Indonesian, side by side. */
export function ContentPageForm({ id, defaults, created }: { id: string | null; defaults: ContentFormValues; created?: boolean }) {
  const t = useTranslations("admin.pages");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveContentPage.bind(null, id), null);
  const v = (k: string) => state?.values?.[k] ?? defaults[k] ?? "";
  const e = (k: string) => err(state?.errors[k]);
  const pair = (name: string, label: string, opts: { rows?: number; hint?: string; max?: number } = {}) => (
    <div className="grid gap-4 md:grid-cols-2">
      {(["En", "Id"] as const).map((l) => (
        <Field key={l} label={`${label} · ${t(`lang.${l}`)}`} hint={opts.hint} error={e(`${name}${l}`)}>
          {opts.rows ? <Textarea name={`${name}${l}`} rows={opts.rows} defaultValue={v(`${name}${l}`)} /> : <Input name={`${name}${l}`} maxLength={opts.max} defaultValue={v(`${name}${l}`)} />}
        </Field>
      ))}
    </div>
  );
  return (
    <form action={action} noValidate className="space-y-6" key={state?.ok ? "saved" : "form"}>
      <FormStatus state={state} created={created} />
      <Section title={t("basics")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t("slug")} hint={t("slugHint")} error={e("slug")}>
            <Input name="slug" defaultValue={v("slug")} />
          </Field>
          <Field label={t("kind")} error={e("kind")}>
            <Select name="kind" defaultValue={v("kind") || "page"}>
              <option value="page">{t("kinds.page")}</option>
              <option value="post">{t("kinds.post")}</option>
            </Select>
          </Field>
          <Field label={t("status")} error={e("status")}>
            <Select name="status" defaultValue={v("status") || "draft"}>
              <option value="draft">{t("statuses.draft")}</option>
              <option value="published">{t("statuses.published")}</option>
            </Select>
          </Field>
        </div>
        {pair("title", t("pageTitle"), { max: 150 })}
        {pair("body", t("body"), { rows: 14, hint: t("bodyHint") })}
      </Section>
      <Section title={t("faq")}>
        <p className="text-sm text-muted-foreground">{t("faqHint")}</p>
        {pair("faq", t("faq"), { rows: 8 })}
      </Section>
      <Section title={t("seo")}>
        {pair("seoTitle", t("seoTitle"), { hint: t("seoTitleHint"), max: 70 })}
        {pair("seoDescription", t("seoDescription"), { rows: 3, hint: t("seoDescriptionHint") })}
        <Field label={t("ogImage")} hint={t("ogImageHint")} error={e("ogImageUrl")}>
          <Input name="ogImageUrl" defaultValue={v("ogImageUrl")} placeholder="https://…" />
        </Field>
        <Checkbox name="indexable" label={t("indexable")} hint={t("indexableHint")} defaultChecked={(state?.values ? state.values.indexable === "on" : defaults.indexable === "on")} />
      </Section>
      <Button type="submit" disabled={pending}>{id ? ta("save") : ta("create")}</Button>
    </form>
  );
}
