import en from "../../messages/en.json";
import id from "../../messages/id.json";

const DEFAULTS = { en, id } as const;

/** The built-in text for a "namespace.key" message, before any admin edit. */
export function defaultText(locale: "en" | "id", key: string): string {
  const [ns, k] = key.split(".");
  return ((DEFAULTS[locale] as unknown as Record<string, Record<string, string>>)[ns!] ?? {})[k!] ?? "";
}
