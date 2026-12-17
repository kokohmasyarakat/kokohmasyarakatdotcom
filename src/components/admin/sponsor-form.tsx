"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";
import { deleteSponsor, saveSponsor } from "@/app/admin/sponsors/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Select } from "@/components/ui/controls";
import { SPONSOR_LEVELS } from "@/db/schema";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, Section, useAdminError } from "./form-bits";

type Defaults = { name: string; websiteUrl: string; level: string; weight: string; sortOrder: string; active: boolean; logoUrl?: string | null };

export function SponsorForm({ id, defaults, created }: { id: string | null; defaults: Defaults; created?: boolean }) {
  const t = useTranslations("admin.sponsors");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveSponsor.bind(null, id), null);
  const [deleting, startDelete] = useTransition();
  const v = (k: "name" | "websiteUrl" | "level" | "weight" | "sortOrder") => state?.values?.[k] ?? defaults[k];
  const [preview, setPreview] = useState<string | null>(defaults.logoUrl ?? null);
  const e = (k: string) => err(state?.errors[k]);

  return (
    <form action={action} noValidate className="space-y-6">
      <FormStatus state={state} created={created} />
      <Section title={t("details")}>
        <Field label={t("name")} error={e("name")}>
          <Input name="name" required defaultValue={v("name")} />
        </Field>
        <Field label={t("websiteUrl")} hint={t("websiteUrlHint")} error={e("websiteUrl")}>
          <Input name="websiteUrl" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="marvel.co.id" defaultValue={v("websiteUrl")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("level")} hint={t("levelHint")} error={e("level")}>
            <Select name="level" defaultValue={v("level")}>
              {SPONSOR_LEVELS.map((l) => <option key={l} value={l}>{t(`levels.${l}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("weight")} hint={t("weightHint")} error={e("weight")}>
            <Select name="weight" defaultValue={v("weight")}>
              {[1, 2, 3, 4, 5].map((w) => <option key={w} value={w}>{t(`weights.${w}`)}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={t("logo")} hint={t("logoHint")} error={e("logo")}>
          <div className="flex items-center gap-3">
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={preview} alt="" className="h-14 w-24 rounded border border-border bg-white object-contain" />
            ) : (
              <span className="grid h-14 w-24 place-items-center rounded border border-dashed border-border text-xs text-muted-foreground">{t("noLogo")}</span>
            )}
            <input
              name="logo"
              type="file"
              aria-label={t("logo")}
              accept="image/png,image/jpeg,image/webp"
              className="text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-sm"
              onChange={(ev) => {
                const f = ev.target.files?.[0];
                setPreview(f ? URL.createObjectURL(f) : (defaults.logoUrl ?? null));
              }}
            />
          </div>
        </Field>
        <Field label={t("sortOrder")} hint={t("sortOrderHint")} error={e("sortOrder")}>
          <Input name="sortOrder" inputMode="numeric" defaultValue={v("sortOrder")} />
        </Field>
        <Checkbox name="active" label={t("active")} hint={t("activeHint")} defaultChecked={state?.values ? state.values.active === "on" : defaults.active} />
      </Section>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending}>{id ? ta("save") : ta("create")}</Button>
        {id && (
          <Button
            type="button"
            variant="danger"
            disabled={deleting}
            onClick={() => window.confirm(t("deleteConfirm")) && startDelete(() => deleteSponsor(id))}
          >
            {t("delete")}
          </Button>
        )}
      </div>
    </form>
  );
}
