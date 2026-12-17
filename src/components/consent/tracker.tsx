"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { CONSENT_EVENT, currentConsent } from "./consent-client";

type Fn = (...args: unknown[]) => void;
type W = Window & { dataLayer?: unknown[]; fbq?: Fn & { queue?: unknown[] }; gtag?: Fn; ttq?: { track: Fn; page: Fn }; __kmAds?: unknown };
type Config = { metaPixelId: string; ga4Id: string; googleAdsId: string; googleAdsSignupLabel: string; googleAdsEntryLabel: string; tiktokPixelId: string };

function addScript(src: string) {
  const s = document.createElement("script");
  s.async = true;
  s.src = src;
  document.head.appendChild(s);
}

/** Loads the configured pixels. Called only after marketing consent. */
async function loadPixels() {
  const w = window as W;
  if (w.__kmAds) return;
  const c: Config = await fetch("/api/t/config").then((r) => r.json());
  w.__kmAds = { googleAdsId: c.googleAdsId, signup: c.googleAdsSignupLabel, entry: c.googleAdsEntryLabel };
  if (c.ga4Id || c.googleAdsId) {
    w.dataLayer = w.dataLayer ?? [];
    w.gtag = function gtag() {
      w.dataLayer!.push(arguments);
    };
    w.gtag("js", new Date());
    if (c.ga4Id) w.gtag("config", c.ga4Id, { send_page_view: false });
    if (c.googleAdsId) w.gtag("config", c.googleAdsId);
    addScript(`https://www.googletagmanager.com/gtag/js?id=${c.ga4Id || c.googleAdsId}`);
  }
  if (c.metaPixelId) {
    const q: unknown[] = [];
    const fbq = ((...a: unknown[]) => void q.push(a)) as Fn & { queue?: unknown[]; callMethod?: Fn; push?: Fn; loaded?: boolean; version?: string };
    // The Meta loader replays fbq.queue once fbevents.js arrives.
    Object.assign(fbq, { queue: q, push: fbq, loaded: true, version: "2.0" });
    w.fbq = fbq;
    (w as unknown as { _fbq: Fn })._fbq = fbq;
    fbq("init", c.metaPixelId);
    addScript("https://connect.facebook.net/en_US/fbevents.js");
  }
  if (c.tiktokPixelId) {
    // TikTok's standard loader: a queue with the same methods, replayed by events.js.
    type Q = unknown[] & Record<string, unknown>;
    const ttq = [] as unknown as Q;
    const methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie"];
    const defer = (target: Q, m: string) => (target[m] = (...a: unknown[]) => void target.push([m, ...a]));
    methods.forEach((m) => defer(ttq, m));
    Object.assign(ttq, {
      methods,
      setAndDefer: defer,
      instance: (id: string) => {
        const e = ((ttq._i as Record<string, Q>)[id] ?? []) as Q;
        methods.forEach((m) => defer(e, m));
        return e;
      },
      _i: { [c.tiktokPixelId]: Object.assign([], { _u: "https://analytics.tiktok.com/i18n/pixel/events.js" }) },
      _t: { [c.tiktokPixelId]: Date.now() },
      _o: { [c.tiktokPixelId]: {} },
    });
    (w as unknown as Record<string, unknown>).TiktokAnalyticsObject = "ttq";
    w.ttq = ttq as unknown as W["ttq"];
    addScript(`https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(c.tiktokPixelId)}&lib=ttq`);
  }
}

function pixelPageView() {
  const w = window as W;
  w.fbq?.("track", "PageView");
  w.ttq?.page();
  w.gtag?.("event", "page_view", { page_location: location.href, page_title: document.title });
}

/**
 * Sends one page view to /api/t per route (fetch with keepalive, after the page has rendered, so it
 * never slows it). Third-party pixels load only with marketing consent.
 */
export function Tracker() {
  const pathname = usePathname();
  const search = useSearchParams();
  const first = useRef(true);
  const last = useRef("");

  useEffect(() => {
    const onConsent = () => currentConsent()?.marketing && loadPixels().then(pixelPageView).catch(() => undefined);
    onConsent();
    window.addEventListener(CONSENT_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_EVENT, onConsent);
  }, []);

  useEffect(() => {
    const qs = search.toString();
    const url = `${pathname}${qs ? `?${qs}` : ""}`;
    // One view per URL change (effects can run twice in development).
    if (url === last.current) return;
    last.current = url;
    let referrer = first.current ? document.referrer : "";
    const landing = first.current && (!referrer || new URL(referrer).host !== location.host);
    if (!first.current) referrer = "";
    const wasFirst = first.current;
    first.current = false;
    const send = () => fetch("/api/t", { method: "POST", body: JSON.stringify({ u: url, r: referrer, l: landing }), keepalive: true, credentials: "same-origin" }).catch(() => undefined);
    const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (idle) idle(send);
    else setTimeout(send, 1);
    if (!wasFirst && currentConsent()?.marketing) pixelPageView();
  }, [pathname, search]);

  return null;
}
