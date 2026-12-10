"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { MAX_IMAGE_BYTES } from "@/lib/images";

export function AvatarUpload({ image, initial }: { image: string | null; initial: string }) {
  const t = useTranslations("me");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    if (file.size > MAX_IMAGE_BYTES) return setError(t("avatarErrors.FILE_TOO_LARGE"));
    setBusy(true);
    const body = new FormData();
    body.set("avatar", file);
    const res = await fetch("/api/me/avatar", { method: "POST", body }).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      const code = ((await res?.json().catch(() => null)) as { code?: string } | null)?.code;
      return setError(t(code === "FILE_TOO_LARGE" || code === "NOT_AN_IMAGE" ? `avatarErrors.${code}` : "avatarErrors.generic"));
    }
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" width={80} height={80} className="size-20 rounded-full object-cover" />
      ) : (
        <span aria-hidden className="flex size-20 items-center justify-center rounded-full bg-brand text-2xl font-bold text-white">{initial}</span>
      )}
      <div className="space-y-1">
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label={t("avatar")}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = "";
          }}
        />
        <Button type="button" variant="outline" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? t("avatarUploading") : t("avatarUpload")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("avatarHint")}</p>
        {error && <FormMessage kind="error">{error}</FormMessage>}
      </div>
    </div>
  );
}
