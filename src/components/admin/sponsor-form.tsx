"use client";

import { useTranslations } from "next-intl";
import { useActionState, useTransition } from "react";
import { deleteSponsor, saveSponsor } from "@/app/admin/sponsors/actions";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormStatus, Section, useAdminError } from "./form-bits";

export function SponsorForm({ id, defaults, created }: { id: string | null; defaults: { name: string; websiteUrl: string; sortOrder: string; active: boolean }; created?: boolean }) {
  const t = useTranslations("admin.sponsors");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveSponsor.bind(null, id), null);
  const [deleting, startDelete] = useTransition();
  const v = (k: "name" | "websiteUrl" | "sortOrder") => state?.values?.[k] ?? defaults[k];
  const e = (k: string) => err(state?.errors[k]);

  return (
    <form action={action} noValidate className="space-y-6">
      <FormStatus state={state} created={created} />
      <Section title={t("details")}>
        <Field label={t("name")} error={e("name")}>
          <Input name="name" required defaultValue={v("name")} />
        </Field>
        <Field label={t("websiteUrl")} hint={t("websiteUrlHint")} error={e("websiteUrl")}>
          <Input name="websiteUrl" type="url" inputMode="url" autoCapitalize="none" spellCheck={false} defaultValue={v("websiteUrl")} />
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
