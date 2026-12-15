"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { updateProfile } from "@/app/me/actions";
import { useFieldError } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { profileSchema } from "@/lib/validation";

type Values = z.input<typeof profileSchema>;

/** The profile form. `save` defaults to the player's own update; admins pass their own action. */
export function ProfileForm({ defaults, save = updateProfile }: { defaults: Values; save?: (values: Values) => Promise<{ ok: boolean; error?: string }> }) {
  const t = useTranslations();
  const router = useRouter();
  const fieldError = useFieldError();
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const { register, handleSubmit, formState, setError } = useForm<Values>({ resolver: zodResolver(profileSchema), defaultValues: defaults });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    const result = await save(values);
    if (result.ok) {
      setMessage({ kind: "success", text: t("me.saved") });
      router.refresh();
    } else if (!result.ok && result.error === "displayNameTaken") {
      setError("displayName", { message: "taken" });
      setMessage({ kind: "error", text: t("auth.errors.displayNameTaken") });
    } else {
      setMessage({ kind: "error", text: t("auth.errors.generic") });
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {message && <FormMessage kind={message.kind}>{message.text}</FormMessage>}
      <Field label={t("auth.name")} hint={t("auth.nameHint")} error={fieldError("name", formState.errors.name)}>
        <Input autoComplete="name" {...register("name")} />
      </Field>
      <Field label={t("auth.displayName")} hint={t("auth.displayNameHint")} error={fieldError("displayName", formState.errors.displayName)}>
        <Input autoCapitalize="none" spellCheck={false} {...register("displayName")} />
      </Field>
      <Field label={t("me.phone")} hint={t("me.phoneHint")} error={fieldError("phone", formState.errors.phone)}>
        <Input type="tel" autoComplete="tel" inputMode="tel" {...register("phone")} />
      </Field>
      <Field label={t("me.city")}>
        <Input autoComplete="address-level2" {...register("city")} />
      </Field>
      <Button type="submit" disabled={formState.isSubmitting}>{t("me.save")}</Button>
    </form>
  );
}
