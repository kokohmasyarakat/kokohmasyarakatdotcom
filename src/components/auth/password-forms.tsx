"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient, authErrorKey } from "@/lib/auth-client";
import { forgotPasswordSchema, resetPasswordSchema } from "@/lib/validation";
import { useFieldError } from "./shared";

export function ForgotPasswordForm({ siteKey }: { siteKey: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const fieldError = useFieldError();
  const [captchaKey, setCaptchaKey] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "sent" | string>("idle");
  const { register, handleSubmit, formState } = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) });

  const onSubmit = handleSubmit(async ({ email }) => {
    if (siteKey && !token) return setState(t("errors.captchaPending"));
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
      fetchOptions: { headers: token ? { "x-captcha-response": token } : {} },
    });
    if (error) {
      setState(t(`errors.${authErrorKey(error)}` as "errors.generic"));
      setToken(null);
      setCaptchaKey((k) => k + 1);
      return;
    }
    setState("sent");
  });

  if (state === "sent") return <FormMessage kind="success">{t("forgot.sent")}</FormMessage>;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("forgot.body")}</p>
      {state !== "idle" && <FormMessage kind="error">{state}</FormMessage>}
      <Field label={t("email")} error={fieldError("email", formState.errors.email)}>
        <Input type="email" autoComplete="email" inputMode="email" {...register("email")} />
      </Field>
      <Turnstile key={captchaKey} siteKey={siteKey} onToken={setToken} language={locale} />
      <Button type="submit" size="full" disabled={formState.isSubmitting}>{t("forgot.submit")}</Button>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("auth");
  const fieldError = useFieldError();
  const [state, setState] = useState<"idle" | "done" | "invalid" | string>("idle");
  const { register, handleSubmit, formState } = useForm<z.input<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema) });

  const onSubmit = handleSubmit(async ({ password }) => {
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    if (!error) return setState("done");
    setState(error.code === "INVALID_TOKEN" ? "invalid" : t(`errors.${authErrorKey(error)}` as "errors.generic"));
  });

  if (state === "done")
    return (
      <div className="space-y-4">
        <FormMessage kind="success">{t("reset.done")}</FormMessage>
        <Link href="/login" className="font-semibold text-brand hover:underline">{t("login.submit")}</Link>
      </div>
    );
  if (state === "invalid") return <FormMessage kind="error">{t("reset.invalid")}</FormMessage>;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {state !== "idle" && <FormMessage kind="error">{state}</FormMessage>}
      <Field label={t("password")} hint={t("passwordHint")} error={fieldError("password", formState.errors.password)}>
        <Input type="password" autoComplete="new-password" {...register("password")} />
      </Field>
      <Field label={t("confirmPassword")} error={fieldError("confirm", formState.errors.confirm)}>
        <Input type="password" autoComplete="new-password" {...register("confirm")} />
      </Field>
      <Button type="submit" size="full" disabled={formState.isSubmitting}>{t("reset.submit")}</Button>
    </form>
  );
}
