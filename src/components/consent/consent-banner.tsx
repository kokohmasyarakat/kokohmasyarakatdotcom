"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/controls";
import { currentConsent, OPEN_EVENT, saveConsent } from "./consent-client";

/**
 * First-visit consent banner. Accept and Reject are the same size and one click each; Settings
 * lets a visitor choose analytics and marketing separately. Reopened from the footer link.
 */
export function ConsentBanner() {
  const t = useTranslations("consent");
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState(false);
  const [analytics, setAnalytics] = useState(false);
  const [marketing, setMarketing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    // After hydration (the server cannot see the cookie), open on a first visit.
    const frame = requestAnimationFrame(() => !currentConsent() && setOpen(true));
    const reopen = () => {
      const now = currentConsent();
      setAnalytics(!!now?.analytics);
      setMarketing(!!now?.marketing);
      setSettings(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_EVENT, reopen);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener(OPEN_EVENT, reopen);
    };
  }, []);

  if (!open) return null;
  const choose = async (a: boolean, m: boolean) => {
    setBusy(true);
    setError(false);
    try {
      await saveConsent(a, m);
      setOpen(false);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="false" aria-labelledby="consent-title" className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface shadow-2xl">
      <div className="mx-auto max-w-5xl space-y-3 px-4 py-4">
        <h2 id="consent-title" className="font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("body")}{" "}
          <Link href="/privacy" className="underline">{t("privacyLink")}</Link>
        </p>
        {settings && (
          <div className="grid gap-1 sm:grid-cols-3">
            <Checkbox label={t("necessary")} hint={t("necessaryHint")} checked disabled readOnly />
            <Checkbox label={t("analytics")} hint={t("analyticsHint")} checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} />
            <Checkbox label={t("marketing")} hint={t("marketingHint")} checked={marketing} onChange={(e) => setMarketing(e.target.checked)} />
          </div>
        )}
        {error && <p className="text-sm text-danger">{t("error")}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => choose(true, true)}>{t("accept")}</Button>
          <Button type="button" size="sm" disabled={busy} onClick={() => choose(false, false)}>{t("reject")}</Button>
          {settings ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => choose(analytics, marketing)}>{t("save")}</Button>
          ) : (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setSettings(true)}>{t("settings")}</Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Footer link that reopens the banner, so consent can be changed or withdrawn at any time. */
export function ConsentSettingsLink({ label, className = "hover:underline" }: { label: string; className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.dispatchEvent(new Event(OPEN_EVENT))}>
      {label}
    </button>
  );
}
