// Google Search Console (read only) with a service account: the account's JSON key is the Worker
// secret GSC_SERVICE_ACCOUNT_JSON, and its email must be added as a user of the property in
// Search Console. The token is signed here with WebCrypto (RS256), no Google SDK needed.

const b64url = (b: ArrayBuffer | string) =>
  btoa(typeof b === "string" ? b : String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function serviceAccountToken(json: string, fetcher: typeof fetch = fetch) {
  const sa = JSON.parse(json) as { client_email: string; private_key: string };
  const pem = sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(
    JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }),
  )}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const res = await fetcher("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error(`token ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

type Row = { keys?: string[]; clicks: number; impressions: number; ctr: number; position: number };
export type GscSummary = { from: string; to: string; totals: { clicks: number; impressions: number; ctr: number; position: number }; queries: Row[]; pages: Row[]; fetchedAt: number };

export async function searchConsoleSummary(json: string, property: string, days = 28, fetcher: typeof fetch = fetch): Promise<GscSummary> {
  const token = await serviceAccountToken(json, fetcher);
  // Search Console data lags about two days.
  const end = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
  const start = new Date(Date.now() - (days + 2) * 86_400_000).toISOString().slice(0, 10);
  const query = async (dimensions: string[], rowLimit: number) => {
    const res = await fetcher(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ startDate: start, endDate: end, dimensions, rowLimit }),
    });
    if (!res.ok) throw new Error(`searchAnalytics ${res.status}`);
    return ((await res.json()) as { rows?: Row[] }).rows ?? [];
  };
  const [totals, queries, pages] = await Promise.all([query([], 1), query(["query"], 15), query(["page"], 10)]);
  return { from: start, to: end, totals: totals[0] ?? { clicks: 0, impressions: 0, ctr: 0, position: 0 }, queries, pages, fetchedAt: Date.now() };
}
