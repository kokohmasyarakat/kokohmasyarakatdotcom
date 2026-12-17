import { CONSENT_COOKIE, CONSENT_VERSION } from "../../src/lib/analytics/consent";

// E2E_PORT lets a second checkout run the suite while another dev server holds 3000; AUTH_URL in
// that checkout's .dev.vars must use the same port.
export const BASE_URL = `http://localhost:${process.env.E2E_PORT ?? 3000}`;

/** A "Reject all" consent cookie, so the banner does not cover buttons in tests about other things. */
export const CONSENT_DECIDED = { name: CONSENT_COOKIE, value: `00000000-0000-4000-8000-000000000000.${CONSENT_VERSION}.00.1765950000000`, url: BASE_URL };
