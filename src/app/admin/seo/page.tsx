import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { num } from "@/components/admin/analytics-bits";
import { SeoRunButton } from "@/components/admin/seo-run-button";
import { PageShell } from "@/components/page";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { formatDateTime, type Locale } from "@/lib/format";
import { getEnv } from "@/lib/env";
import { searchConsoleSummary, type GscSummary } from "@/lib/search-console";
import { SEO_AUDIT_KEY, type Issue, type SiteAudit } from "@/lib/seo-audit";
import { requireAdmin } from "@/lib/session";
import { getJson, getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const SEVERITY_ORDER = { error: 0, warning: 1, notice: 2 } as const;
const badge = { error: "bg-danger/15 text-danger", warning: "bg-amber-100 text-amber-900", notice: "bg-muted text-muted-foreground" } as const;

function Check({ ok, label, hint }: { ok: boolean | null; label: string; hint?: string }) {
  return (
    <li className="flex gap-2 text-sm">
      <span aria-hidden className={ok === null ? "text-muted-foreground" : ok ? "text-success" : "text-danger"}>{ok === null ? "–" : ok ? "✓" : "✕"}</span>
      <span>
        {label}
        <span className="sr-only">{ok === null ? "" : ok ? " (ok)" : " (issue)"}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
    </li>
  );
}

async function gscData(env: Awaited<ReturnType<typeof getEnv>> & { GSC_SERVICE_ACCOUNT_JSON?: string }, property: string): Promise<GscSummary | "error" | null> {
  if (!env.GSC_SERVICE_ACCOUNT_JSON || !property) return null;
  const key = `gsc:summary:${property}`;
  const cached = await env.CACHE.get<GscSummary>(key, "json");
  if (cached) return cached;
  try {
    const data = await searchConsoleSummary(env.GSC_SERVICE_ACCOUNT_JSON, property);
    await env.CACHE.put(key, JSON.stringify(data), { expirationTtl: 6 * 3600 });
    return data;
  } catch (e) {
    console.warn("[gsc] unavailable", e);
    return "error";
  }
}

export default async function SeoPage() {
  await requireAdmin();
  const t = await getTranslations("admin.seo");
  const locale = (await getLocale()) as Locale;
  const env = (await getEnv()) as Awaited<ReturnType<typeof getEnv>> & { GSC_SERVICE_ACCOUNT_JSON?: string };
  const [stored, gscSettings] = await Promise.all([getJson<SiteAudit>(env.DB, SEO_AUDIT_KEY), getSetting(env.DB, "searchConsole")]);
  const gsc = await gscData(env, gscSettings.property);
  const audit = stored?.value;

  const grouped = new Map<string, { issue: Issue; paths: string[] }>();
  for (const p of audit?.pages ?? []) for (const i of p.issues) {
    const g = grouped.get(i.code) ?? { issue: i, paths: [] };
    g.paths.push(p.path);
    if (SEVERITY_ORDER[i.severity] < SEVERITY_ORDER[g.issue.severity]) g.issue = i;
    grouped.set(i.code, g);
  }
  const issues = [...grouped.entries()].sort((a, b) => SEVERITY_ORDER[a[1].issue.severity] - SEVERITY_ORDER[b[1].issue.severity] || b[1].paths.length - a[1].paths.length);
  const indexable = audit?.pages.filter((p) => !p.noindex) ?? [];
  const aeoAvg = indexable.length ? Math.round(indexable.reduce((s, p) => s + p.aeoScore, 0) / indexable.length) : 0;

  return (
    <PageShell wide title={t("title")} actions={<SeoRunButton />}>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      {!audit ? (
        <EmptyState>{t("never")}</EmptyState>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">{t("lastRun", { at: formatDateTime(new Date(audit.ranAt), locale), pages: audit.pages.length, skipped: audit.skipped })}</p>
          <div className="grid gap-4 md:grid-cols-3">
            <Card className="p-4 sm:p-5">
              <CardTitle className="mb-3 text-base">{t("crawl")}</CardTitle>
              <ul className="space-y-2">
                <Check ok={audit.robots.status === 200 && !audit.robots.blocksAll} label={t("robots", { status: audit.robots.status })} />
                <Check ok={audit.robots.sitemapListed} label={t("robotsSitemap")} />
                <Check ok={audit.sitemap.status === 200 && audit.sitemap.urls > 0} label={t("sitemap", { n: audit.sitemap.urls })} />
                <Check ok={gscSettings.verification !== ""} label={t("gscVerified")} hint={t("gscVerifiedHint")} />
              </ul>
            </Card>
            <Card className="p-4 sm:p-5">
              <CardTitle className="mb-3 text-base">{t("geo")}</CardTitle>
              <ul className="space-y-2">
                <Check ok={audit.llms.status === 200} label={t("llms", { words: audit.llms.words })} />
                <Check ok={audit.llms.mentionsKeyword} label={t("llmsKeyword")} hint={audit.llms.mentionsKeyword === null ? t("setKeyword") : undefined} />
                <Check ok={audit.entity.organization} label={t("organization")} />
                <Check ok={audit.entity.sameAs} label={t("sameAs")} />
                <Check ok={audit.entity.contact} label={t("contact")} />
                <Check ok={audit.entity.keywordInHomeTitle} label={t("keywordTitle")} hint={audit.entity.keywordInHomeTitle === null ? t("setKeyword") : undefined} />
              </ul>
            </Card>
            <Card className="p-4 sm:p-5">
              <CardTitle className="mb-1 text-base">{t("aeo")}</CardTitle>
              <p className="text-3xl font-bold tabular-nums">{aeoAvg}<span className="text-base font-normal text-muted-foreground">/100</span></p>
              <p className="mb-3 text-xs text-muted-foreground">{t("aeoHint")}</p>
              <ul className="space-y-2">
                <Check ok={indexable.some((p) => p.ldTypes.includes("FAQPage"))} label={t("faqSchema")} />
                <Check ok={indexable.some((p) => p.path === "/faq" && p.questions >= 3)} label={t("faqPage")} />
                <Check ok={indexable.filter((p) => p.hreflang.length > 0).length > 0} label={t("hreflang")} hint={t("hreflangHint")} />
              </ul>
            </Card>
          </div>

          <Card className="p-4 sm:p-5">
            <CardTitle className="mb-3 text-base">{t("issues")}</CardTitle>
            {issues.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noIssues")}</p>
            ) : (
              <ul className="divide-y divide-border">
                {issues.map(([code, g]) => (
                  <li key={code} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge[g.issue.severity]}`}>{t(`severity.${g.issue.severity}`)}</span>
                      <span className="font-medium">{t(`issueText.${code}.title`)}</span>
                      <span className="text-xs text-muted-foreground">{t("onPages", { n: g.paths.length })}</span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">{t(`issueText.${code}.fix`)}</p>
                    <p className="mt-1 truncate text-xs text-muted-foreground" title={g.paths.join(", ")}>{g.paths.slice(0, 8).join(" · ")}{g.paths.length > 8 ? " …" : ""}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="overflow-x-auto p-4 sm:p-5">
            <CardTitle className="mb-3 text-base">{t("pages")}</CardTitle>
            <table className="w-full min-w-[48rem] text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr>
                  <th className="py-2 font-medium">{t("cols.page")}</th>
                  <th className="py-2 font-medium">{t("cols.title")}</th>
                  <th className="py-2 text-right font-medium">{t("cols.description")}</th>
                  <th className="py-2 font-medium">{t("cols.data")}</th>
                  <th className="py-2 text-right font-medium">{t("cols.words")}</th>
                  <th className="py-2 text-right font-medium">{t("cols.links")}</th>
                  <th className="py-2 text-right font-medium">{t("cols.aeo")}</th>
                  <th className="py-2 text-right font-medium">{t("cols.issues")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {audit.pages.map((p) => (
                  <tr key={p.path} className={p.noindex ? "text-muted-foreground" : undefined}>
                    <td className="py-2"><a href={p.path} className="font-medium hover:underline">{p.path}</a>{p.noindex && <span className="ml-1 text-xs">noindex</span>}</td>
                    <td className="max-w-56 truncate py-2" title={p.title}>{p.title || "–"}</td>
                    <td className="py-2 text-right tabular-nums">{p.description.length || "–"}</td>
                    <td className="max-w-48 truncate py-2 text-xs" title={p.ldTypes.join(", ")}>{p.ldTypes.join(", ") || "–"}</td>
                    <td className="py-2 text-right tabular-nums">{num(p.words)}</td>
                    <td className="py-2 text-right tabular-nums">{p.internalLinks}</td>
                    <td className="py-2 text-right tabular-nums">{p.aeoScore}</td>
                    <td className="py-2 text-right tabular-nums">{p.issues.filter((i) => i.severity !== "notice").length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}

      <Card className="p-4 sm:p-5">
        <CardTitle className="mb-3 text-base">{t("gsc")}</CardTitle>
        {gsc === null ? (
          <p className="text-sm text-muted-foreground">{t("gscSetup")}</p>
        ) : gsc === "error" ? (
          <p className="text-sm text-danger">{t("gscError")}</p>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-muted-foreground">{t("gscRange", { from: gsc.from, to: gsc.to })}</p>
            <div className="grid gap-3 sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">{t("clicks")}</p><p className="text-2xl font-bold tabular-nums">{num(gsc.totals.clicks)}</p></div>
              <div><p className="text-xs text-muted-foreground">{t("impressions")}</p><p className="text-2xl font-bold tabular-nums">{num(gsc.totals.impressions)}</p></div>
              <div><p className="text-xs text-muted-foreground">CTR</p><p className="text-2xl font-bold tabular-nums">{(gsc.totals.ctr * 100).toFixed(1)}%</p></div>
              <div><p className="text-xs text-muted-foreground">{t("position")}</p><p className="text-2xl font-bold tabular-nums">{gsc.totals.position.toFixed(1)}</p></div>
            </div>
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground"><tr><th className="py-1 font-medium">{t("query")}</th><th className="py-1 text-right font-medium">{t("clicks")}</th><th className="py-1 text-right font-medium">{t("impressions")}</th><th className="py-1 text-right font-medium">{t("position")}</th></tr></thead>
              <tbody className="divide-y divide-border">
                {gsc.queries.map((q) => (
                  <tr key={q.keys?.[0]}><td className="py-1">{q.keys?.[0]}</td><td className="py-1 text-right tabular-nums">{num(q.clicks)}</td><td className="py-1 text-right tabular-nums">{num(q.impressions)}</td><td className="py-1 text-right tabular-nums">{q.position.toFixed(1)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageShell>
  );
}
