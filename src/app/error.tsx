"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("errors");
  return (
    <div className="mx-auto max-w-md py-12 text-center">
      <p className="text-5xl font-bold text-brand">500</p>
      <h1 className="mt-4 text-2xl font-bold">{t("errorTitle")}</h1>
      <p className="mt-2 text-muted-foreground">{t("errorBody")}</p>
      <Button className="mt-6" onClick={reset}>{t("retry")}</Button>
    </div>
  );
}
