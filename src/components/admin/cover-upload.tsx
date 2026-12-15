"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { MAX_IMAGE_BYTES } from "@/lib/images";

/** Image upload to an admin route (tournament cover or sponsor logo). Labels come from `ns`. */
export function CoverUpload({ endpoint, image, ns = "admin.tournaments", logo = false }: { endpoint: string; image: string | null; ns?: "admin.tournaments" | "admin.sponsors"; logo?: boolean }) {
  const t = useTranslations(ns);
  const tm = useTranslations("me.avatarErrors");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "POST" | "DELETE", file?: File) {
    setError(null);
    if (file && file.size > MAX_IMAGE_BYTES) return setError(tm("FILE_TOO_LARGE"));
    setBusy(true);
    const body = file ? new FormData() : undefined;
    if (file) body!.set("cover", file);
    const res = await fetch(endpoint, { method, body }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const code = ((await res?.json().catch(() => null)) as { code?: string } | null)?.code;
      return setError(tm(code === "FILE_TOO_LARGE" || code === "NOT_AN_IMAGE" ? code : "generic"));
    }
    router.refresh();
  }

  return (
    <div className="space-y-3">
      {image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className={logo ? "h-24 w-auto max-w-full rounded-lg bg-white object-contain p-2" : "aspect-[1.91/1] w-full rounded-lg object-cover"} />
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        aria-label={t("cover")}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void send("POST", file);
          e.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => input.current?.click()}>{t("coverUpload")}</Button>
        {image && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void send("DELETE")}>{t("coverRemove")}</Button>}
      </div>
      <p className="text-xs text-muted-foreground">{t("coverHint")}</p>
      {error && <FormMessage kind="error">{error}</FormMessage>}
    </div>
  );
}
