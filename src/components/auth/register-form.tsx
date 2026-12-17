"use client";

import { trackConversion } from "@/components/consent/consent-client";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Turnstile } from "@/components/turnstile";
import { Button } from "@/components/ui/button";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient, authErrorKey } from "@/lib/auth-client";
import { registerSchema } from "@/lib/validation";
import { GoogleButton, useFieldError } from "./shared";

export function RegisterForm({ siteKey, google }: { siteKey: string; google: boolean }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const fieldError = useFieldError();
  const [captchaKey, setCaptchaKey] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    if (siteKey && !token) return setError(t("errors.captchaPending"));
    const { error } = await authClient.signUp.email({
      ...values,
      callbackURL: "/verify-email",
      fetchOptions: { headers: token ? { "x-captcha-response": token } : {} },
    });
    if (error) {
      setError(t(`errors.${authErrorKey(error)}` as "errors.generic"));
      setToken(null);
      setCaptchaKey((k) => k + 1);
      return;
    }
    trackConversion("sign_up");
    setDoneEmail(values.email);
    router.refresh();
  });

  if (doneEmail) {
    return (
      <div className="space-y-2" role="status">
        <h2 className="text-lg font-semibold">{t("register.doneTitle")}</h2>
        <p>{t("register.doneBody", { email: doneEmail })}</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {google && <GoogleButton next="/me" />}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Field label={t("name")} hint={t("nameHint")} error={fieldError("name", formState.errors.name)}>
          <Input autoComplete="name" {...register("name")} />
        </Field>
        <Field label={t("displayName")} hint={t("displayNameHint")} error={fieldError("displayName", formState.errors.displayName)}>
          <Input autoComplete="nickname" autoCapitalize="none" spellCheck={false} {...register("displayName")} />
        </Field>
        <Field label={t("email")} error={fieldError("email", formState.errors.email)}>
          <Input type="email" autoComplete="email" inputMode="email" {...register("email")} />
        </Field>
        <Field label={t("password")} hint={t("passwordHint")} error={fieldError("password", formState.errors.password)}>
          <Input type="password" autoComplete="new-password" {...register("password")} />
        </Field>
        <div className="space-y-1">
          <label className="flex gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4 shrink-0" aria-invalid={Boolean(formState.errors.agree)} {...register("agree")} />
            <span>
              {t.rich("register.consent", {
                terms: (c) => <Link href="/terms" target="_blank" className="font-semibold text-brand hover:underline">{c}</Link>,
                privacy: (c) => <Link href="/privacy" target="_blank" className="font-semibold text-brand hover:underline">{c}</Link>,
              })}
            </span>
          </label>
          {formState.errors.agree && <p role="alert" className="text-sm text-danger">{t("errors.agree")}</p>}
        </div>
        <Turnstile key={captchaKey} siteKey={siteKey} onToken={setToken} language={locale} />
        <Button type="submit" size="full" disabled={formState.isSubmitting}>{t("register.submit")}</Button>
      </form>
      <p className="text-sm">
        {t("register.haveAccount")} <Link href="/login" className="font-semibold text-brand hover:underline">{t("register.login")}</Link>
      </p>
    </div>
  );
}
