export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Kokoh Masyarakat Open #5" to "kokoh-masyarakat-open-5". */
export function slugify(input: string) {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
}
