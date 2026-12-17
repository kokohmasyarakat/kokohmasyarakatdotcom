"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { saveTournament } from "@/app/admin/tournaments/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Select, Textarea } from "@/components/ui/controls";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { BONUS_KEYS } from "@/lib/domain/forms";
import { FormStatus, Section, useAdminError } from "./form-bits";

export type TournamentDefaults = Record<string, string>;

export function TournamentForm({
  id,
  defaults,
  seriesOptions,
  created,
}: {
  id: string | null;
  defaults: TournamentDefaults;
  seriesOptions: { id: string; name: string }[];
  created?: boolean;
}) {
  const t = useTranslations("admin.tournaments");
  const ta = useTranslations("admin");
  const err = useAdminError();
  const [state, action, pending] = useActionState(saveTournament.bind(null, id), null);
  // After a failed save the form shows what was typed; checkboxes are absent from FormData when unticked.
  const v = (k: string) => (state?.values ? (state.values[k] ?? "") : (defaults[k] ?? ""));
  const checked = (k: string) => v(k) === "on";
  const e = (k: string) => err(state?.errors[k]);

  return (
    <form action={action} noValidate className="space-y-6">
      <FormStatus state={state} created={created} />
      <Section title={t("sections.basics")}>
        <Field label={t("name")} error={e("name")}>
          <Input name="name" required defaultValue={v("name")} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("slug")} hint={ta("series.slugHint")} error={e("slug")}>
            <Input name="slug" autoCapitalize="none" spellCheck={false} defaultValue={v("slug")} />
          </Field>
          <Field label={t("series")} error={e("seriesId")}>
            <Select name="seriesId" defaultValue={v("seriesId")}>
              <option value="">{t("noSeries")}</option>
              {seriesOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select>
          </Field>
        </div>
        <Field label={t("format")} hint={t("formatHint")} error={e("format")}>
          <Input name="format" defaultValue={v("format")} />
        </Field>
        <Field label={t("description")} hint={ta("series.descriptionHint")} error={e("description")}>
          <Textarea name="description" rows={5} defaultValue={v("description")} />
        </Field>
        <Field label={t("rules")} hint={ta("series.descriptionHint")} error={e("rules")}>
          <Textarea name="rules" rows={5} defaultValue={v("rules")} />
        </Field>
      </Section>

      <Section title={t("sections.when")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("startsAt")} error={e("startsAt")}>
            <Input type="datetime-local" name="startsAt" required defaultValue={v("startsAt")} />
          </Field>
          <Field label={t("endsAt")} error={e("endsAt")}>
            <Input type="datetime-local" name="endsAt" defaultValue={v("endsAt")} />
          </Field>
        </div>
      </Section>

      <Section title={t("sections.where")}>
        <Checkbox name="isOnline" label={t("isOnline")} defaultChecked={checked("isOnline")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("venueName")} error={e("venueName")}>
            <Input name="venueName" defaultValue={v("venueName")} />
          </Field>
          <Field label={t("venueMapUrl")} hint={t("venueMapUrlHint")} error={e("venueMapUrl")}>
            <Input type="url" name="venueMapUrl" inputMode="url" defaultValue={v("venueMapUrl")} />
          </Field>
        </div>
        <Field label={t("venueAddress")} error={e("venueAddress")}>
          <Textarea name="venueAddress" rows={2} className="min-h-16" defaultValue={v("venueAddress")} />
        </Field>
      </Section>

      <Section title={t("sections.entry")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("registrationOpensAt")} error={e("registrationOpensAt")}>
            <Input type="datetime-local" name="registrationOpensAt" defaultValue={v("registrationOpensAt")} />
          </Field>
          <Field label={t("registrationClosesAt")} error={e("registrationClosesAt")}>
            <Input type="datetime-local" name="registrationClosesAt" defaultValue={v("registrationClosesAt")} />
          </Field>
          <Field label={t("capacity")} hint={t("capacityHint")} error={e("capacity")}>
            <Input name="capacity" inputMode="numeric" defaultValue={v("capacity")} />
          </Field>
          <Field label={t("entryFeeAmount")} hint={t("entryFeeHint")} error={e("entryFeeAmount")}>
            <Input name="entryFeeAmount" inputMode="numeric" defaultValue={v("entryFeeAmount")} />
          </Field>
        </div>
        <Checkbox name="waitlistEnabled" label={t("waitlistEnabled")} defaultChecked={checked("waitlistEnabled")} />
        <Checkbox name="requiresApproval" label={t("requiresApproval")} defaultChecked={checked("requiresApproval")} />
        <Field label={t("entryFeeNotes")} hint={t("entryFeeNotesHint")} error={e("entryFeeNotes")}>
          <Textarea name="entryFeeNotes" rows={3} className="min-h-20" defaultValue={v("entryFeeNotes")} />
        </Field>
      </Section>

      <Section title={t("sections.points")}>
        <p className="text-sm text-muted-foreground">{t("bonusHint")}</p>
        <table className="w-full max-w-md text-sm">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-4 font-medium">{t("bonusPlacement")}</th>
              <th scope="col" className="py-2 font-medium">{t("bonusPoints")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {BONUS_KEYS.map((k) => (
              <tr key={k}>
                <th scope="row" className="py-2 pr-4 text-left font-medium"><label htmlFor={`bonus_${k}`}>{t(`bonus.${k}`)}</label></th>
                <td className="py-2">
                  <Input id={`bonus_${k}`} name={`bonus_${k}`} inputMode="numeric" className="max-w-32" defaultValue={v(`bonus_${k}`)} aria-invalid={Boolean(e(`bonus_${k}`))} />
                  {e(`bonus_${k}`) && <p role="alert" className="mt-1 text-xs text-danger">{e(`bonus_${k}`)}</p>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Button type="submit" disabled={pending}>{id ? ta("save") : ta("create")}</Button>
    </form>
  );
}
