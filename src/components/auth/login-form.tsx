"use client";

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
import { loginSchema } from "@/lib/validation";
import { GoogleButton, useFieldError } from "./shared";

export function LoginForm({ siteKey, google, next }: { siteKey: string; google: boolean; next: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const router = useRouter();
  const fieldError = useFieldError();
  const [captchaKey, setCaptchaKey] = useState(0);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });

  const onSubmit = handleSubmit(async (values) => {
    setError(null);
    if (siteKey && !token) return setError(t("errors.captchaPending"));
    const { error } = await authClient.signIn.email({
      ...values,
      fetchOptions: { headers: token ? { "x-captcha-response": token } : {} },
    });
    if (error) {
      setError(t(`errors.${authErrorKey(error)}` as "errors.generic"));
      setToken(null);
      setCaptchaKey((k) => k + 1);
      return;
    }
    router.push(next);
    router.refresh();
  });

  return (
    <div className="space-y-5">
      {google && <GoogleButton next={next} />}
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <FormMessage kind="error">{error}</FormMessage>}
        <Field label={t("email")} error={fieldError("email", formState.errors.email)}>
          <Input type="email" autoComplete="email" inputMode="email" {...register("email")} />
        </Field>
        <Field label={t("password")} error={fieldError("password", formState.errors.password)}>
          <Input type="password" autoComplete="current-password" {...register("password")} />
        </Field>
        <Turnstile key={captchaKey} siteKey={siteKey} onToken={setToken} language={locale} />
        <Button type="submit" size="full" disabled={formState.isSubmitting}>{t("login.submit")}</Button>
      </form>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/forgot-password" className="text-brand hover:underline">{t("login.forgot")}</Link>
        <span>
          {t("login.noAccount")} <Link href="/register" className="font-semibold text-brand hover:underline">{t("login.register")}</Link>
        </span>
      </div>
    </div>
  );
}
