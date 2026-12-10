"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { deleteAccount } from "@/app/me/actions";
import { useFieldError } from "@/components/auth/shared";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient, authErrorKey } from "@/lib/auth-client";
import { changeEmailSchema, changePasswordSchema } from "@/lib/validation";

type Msg = { kind: "error" | "success"; text: string } | null;

export function ChangePasswordForm() {
  const t = useTranslations();
  const fieldError = useFieldError();
  const [msg, setMsg] = useState<Msg>(null);
  const { register, handleSubmit, formState, reset } = useForm<z.input<typeof changePasswordSchema>>({ resolver: zodResolver(changePasswordSchema) });
  const onSubmit = handleSubmit(async ({ currentPassword, newPassword }) => {
    const { error } = await authClient.changePassword({ currentPassword, newPassword, revokeOtherSessions: true });
    if (error) return setMsg({ kind: "error", text: t(`auth.errors.${authErrorKey(error)}` as "auth.errors.generic") });
    reset();
    setMsg({ kind: "success", text: t("me.passwordChanged") });
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
      <Field label={t("me.currentPassword")} error={fieldError("currentPassword", formState.errors.currentPassword)}>
        <Input type="password" autoComplete="current-password" {...register("currentPassword")} />
      </Field>
      <Field label={t("me.newPassword")} hint={t("auth.passwordHint")} error={fieldError("newPassword", formState.errors.newPassword)}>
        <Input type="password" autoComplete="new-password" {...register("newPassword")} />
      </Field>
      <Field label={t("auth.confirmPassword")} error={fieldError("confirm", formState.errors.confirm)}>
        <Input type="password" autoComplete="new-password" {...register("confirm")} />
      </Field>
      <Button type="submit" disabled={formState.isSubmitting}>{t("me.changePassword")}</Button>
    </form>
  );
}

export function ChangeEmailForm() {
  const t = useTranslations();
  const fieldError = useFieldError();
  const [msg, setMsg] = useState<Msg>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof changeEmailSchema>>({ resolver: zodResolver(changeEmailSchema) });
  const onSubmit = handleSubmit(async ({ newEmail }) => {
    const { error } = await authClient.changeEmail({ newEmail, callbackURL: "/verify-email" });
    if (error) return setMsg({ kind: "error", text: t(`auth.errors.${authErrorKey(error)}` as "auth.errors.generic") });
    setMsg({ kind: "success", text: t("me.emailChangeSent") });
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
      <Field label={t("me.newEmail")} error={fieldError("newEmail", formState.errors.newEmail)}>
        <Input type="email" autoComplete="email" inputMode="email" {...register("newEmail")} />
      </Field>
      <Button type="submit" disabled={formState.isSubmitting}>{t("me.changeEmail")}</Button>
    </form>
  );
}

export function DeleteAccountForm() {
  const t = useTranslations("me");
  const router = useRouter();
  const [value, setValue] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          await deleteAccount(value);
          router.refresh();
        });
      }}
    >
      <p className="text-sm">{t("deleteBody")}</p>
      <Field label={t("deleteConfirmLabel")}>
        <Input value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
      </Field>
      <Button type="submit" variant="danger" disabled={pending || !["DELETE", "HAPUS"].includes(value.trim().toUpperCase())}>
        {t("deleteSubmit")}
      </Button>
    </form>
  );
}
