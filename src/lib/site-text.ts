/** The message keys admins can edit from /admin/content. Each one is a plain-text paragraph. */
export const EDITABLE_TEXTS = ["home.heroTitle", "home.heroBody", "pages.aboutBody", "pages.rulesBody", "pages.privacyBody", "pages.termsBody"] as const;
export type EditableText = (typeof EDITABLE_TEXTS)[number];

/** Returns a copy of `messages` with each "namespace.key" override written in. Unknown keys are ignored. */
export function applyOverrides<T extends Record<string, unknown>>(messages: T, overrides: Record<string, string>): T {
  const out = structuredClone(messages) as Record<string, Record<string, unknown>>;
  for (const [path, value] of Object.entries(overrides)) {
    const [ns, key] = path.split(".");
    if (!(EDITABLE_TEXTS as readonly string[]).includes(path) || !ns || !key || typeof out[ns] !== "object") continue;
    out[ns]![key] = value;
  }
  return out as T;
}
