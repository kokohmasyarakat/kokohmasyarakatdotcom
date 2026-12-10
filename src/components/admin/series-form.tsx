"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveSeries } from "@/app/admin/series/actions";
import { Button } from "@/components/ui/button";
import { Select, Textarea } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { COUNTING_RULES, SERIES_STATUSES, TIEBREAKERS } from "@/db/schema";
import { FormStatus, Section, useAdminError } from "./form-bits";

export type SeriesDefaults = Record<string, string>;

export function SeriesForm({ id, defaults, created }: { id: string | null; defaults: SeriesDefaults; created?: boolean }) {
  const t = useTranslations("admin.series");
  const ta = useTranslations("admin");
  const ts = useTranslations("series");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveSeries.bind(null, id), null);
  const v = (k: string) => state?.values?.[k] ?? defaults[k] ?? "";
  const e = (k: string) => err(state?.errors[k]);

  return (
    <form action={action} noValidate className="space-y-6">
      <FormStatus state={state} created={created} />
      <Section title={t("name")}>
        <Field label={t("name")} error={e("name")}>
          <Input name="name" required defaultValue={v("name")} />
        </Field>
        <Field label={t("slug")} hint={t("slugHint")} error={e("slug")}>
          <Input name="slug" autoCapitalize="none" spellCheck={false} defaultValue={v("slug")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("seasonYear")} error={e("seasonYear")}>
            <Input name="seasonYear" inputMode="numeric" defaultValue={v("seasonYear")} />
          </Field>
          <Field label={t("status")} error={e("status")}>
            <Select name="status" defaultValue={v("status") || "draft"}>
              {SERIES_STATUSES.map((s) => <option key={s} value={s}>{ts(`status.${s}`)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={t("description")} hint={t("descriptionHint")} error={e("description")}>
          <Textarea name="description" rows={4} defaultValue={v("description")} />
        </Field>
      </Section>
      <Section title={ts("pointsTitle")}>
        <Field label={t("pointsTable")} hint={t("pointsTableHint")} error={e("pointsTable")}>
          <Textarea name="pointsTable" rows={8} className="font-mono text-sm" defaultValue={v("pointsTable")} />
        </Field>
        <Field label={t("participation")} hint={t("participationHint")} error={e("participationPoints")}>
          <Input name="participationPoints" inputMode="numeric" defaultValue={v("participationPoints")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("countingRule")} error={e("countingRule")}>
            <Select name="countingRule" defaultValue={v("countingRule") || "all"}>
              {COUNTING_RULES.map((r) => <option key={r} value={r}>{r === "all" ? t("countAll") : t("countBest")}</option>)}
            </Select>
          </Field>
          <Field label={t("bestN")} error={e("bestNCount")}>
            <Input name="bestNCount" inputMode="numeric" defaultValue={v("bestNCount")} />
          </Field>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">{t("tiebreakers")}</p>
          {e("tiebreakers") && <p role="alert" className="text-sm text-danger">{e("tiebreakers")}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <Field key={n} label={t("tiebreaker", { n })}>
                <Select name={`tiebreaker${n}`} defaultValue={v(`tiebreaker${n}`)}>
                  <option value="">{t("none")}</option>
                  {TIEBREAKERS.map((tb) => <option key={tb} value={tb}>{ts(`tiebreakers.${tb}`)}</option>)}
                </Select>
              </Field>
            ))}
          </div>
        </div>
      </Section>
      <Button type="submit" disabled={pending}>{id ? ta("save") : ta("create")}</Button>
    </form>
  );
}
