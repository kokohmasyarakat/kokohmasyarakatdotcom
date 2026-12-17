"use client";

import { CONSENT_COOKIE, parseConsent, readCookie, type Consent } from "@/lib/analytics/consent";

export const CONSENT_EVENT = "km:consent";
export const OPEN_EVENT = "km:consent-open";

export const currentConsent = (): Consent | null => (typeof document === "undefined" ? null : parseConsent(readCookie(document.cookie, CONSENT_COOKIE)));

export async function saveConsent(analytics: boolean, marketing: boolean) {
  const before = currentConsent();
  const res = await fetch("/api/consent", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ analytics, marketing }) });
  if (!res.ok) throw new Error("consent");
  const next = currentConsent();
  // Pixels already on the page cannot be unloaded, so withdrawing marketing reloads the page.
  if (before?.marketing && !marketing) return window.location.reload();
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: next }));
}

type Fn = (...args: unknown[]) => void;
type PixelWindow = Window & { fbq?: Fn; gtag?: Fn; ttq?: { track: Fn; page: Fn }; __kmAds?: { googleAdsId: string; signup: string; entry: string } };

/** Reports a conversion to the pixels that are loaded (only ever after marketing consent). */
export function trackConversion(name: "sign_up" | "tournament_entry", eventId?: string) {
  const w = window as PixelWindow;
  if (!currentConsent()?.marketing) return;
  // The same event id as the server-side Conversions API event, so Meta counts it once.
  w.fbq?.("track", name === "sign_up" ? "CompleteRegistration" : "Lead", {}, eventId ? { eventID: eventId } : undefined);
  w.ttq?.track(name === "sign_up" ? "CompleteRegistration" : "SubmitForm");
  w.gtag?.("event", name);
  const ads = w.__kmAds;
  const label = name === "sign_up" ? ads?.signup : ads?.entry;
  if (ads?.googleAdsId && label) w.gtag?.("event", "conversion", { send_to: `${ads.googleAdsId}/${label}` });
}
