/**
 * `?lang=id` / `?lang=en` make each language reachable at its own URL, so search engines can index
 * both (hreflang). The locale itself still lives in the `locale` cookie: the Worker entry
 * (custom-worker.ts) swaps the request's cookie for the one the URL asks for and saves it.
 */
export const LANG_PARAM = "lang";

/** The locale a URL asks for, or null. */
export function langFromUrl(url: URL): "id" | "en" | null {
  const v = url.searchParams.get(LANG_PARAM);
  return v === "id" || v === "en" ? v : null;
}

/** The request with its `locale` cookie set to `locale`; other cookies are kept. */
export function withLocaleCookie(request: Request, locale: "id" | "en"): Request {
  const others = (request.headers.get("cookie") ?? "")
    .split(";")
    .map((c) => c.trim())
    .filter((c) => c && !c.startsWith("locale="));
  const headers = new Headers(request.headers);
  headers.set("cookie", [...others, `locale=${locale}`].join("; "));
  return new Request(request, { headers });
}

/** The path of the Indonesian version of a page. */
export const idPath = (path: string) => `${path}${path.includes("?") ? "&" : "?"}${LANG_PARAM}=id`;
