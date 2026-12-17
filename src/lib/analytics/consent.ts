// Shared by the browser (banner, tracker, pixels) and the server (beacon, consent route).
import { safeDecode } from "@/lib/utils";

/** Bump when the privacy policy's tracking section changes: everyone is asked again. */
export const CONSENT_VERSION = "2026-12-17";
export const CONSENT_COOKIE = "km_consent";
export const VISITOR_COOKIE = "km_vid";
export const SESSION_COOKIE = "km_sid";
/** 13 months, the same as the analytics retention limit. */
export const RETENTION_DAYS = 395;
export const SESSION_MINUTES = 30;

export type Consent = { id: string; version: string; analytics: boolean; marketing: boolean; at: number };

/** Cookie value: "<id>.<version>.<a><m>.<unix ms>", for example "3f2c….2026-12-17.10.1765950000000". */
export function formatConsent(c: Consent) {
  return `${c.id}.${c.version}.${c.analytics ? 1 : 0}${c.marketing ? 1 : 0}.${c.at}`;
}

/** Parses the consent cookie; null when missing, malformed, or for an older policy version. */
export function parseConsent(value: string | null | undefined, version = CONSENT_VERSION): Consent | null {
  const m = /^([0-9a-f-]{36})\.([\w-]+)\.([01])([01])\.(\d{10,14})$/.exec(value ?? "");
  if (!m || m[2] !== version) return null;
  return { id: m[1]!, version: m[2]!, analytics: m[3] === "1", marketing: m[4] === "1", at: Number(m[5]) };
}

/** Reads one cookie from a Cookie header or document.cookie string. */
export function readCookie(header: string | null | undefined, name: string) {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return safeDecode(part.slice(i + 1).trim());
  }
  return null;
}
