"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function VerifyBanner({ email }: { email: string }) {
  const t = useTranslations("verifyBanner");
  const [sent, setSent] = useState(false);
  return (
    <div role="status" className="border-b border-amber-400/30 bg-amber-400/10 text-amber-200">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
        <span>{t("text", { email })}</span>
        {sent ? (
          <span className="font-semibold">{t("sent")}</span>
        ) : (
          <button
            type="button"
            className="font-semibold underline underline-offset-2"
            onClick={async () => {
              await authClient.sendVerificationEmail({ email, callbackURL: "/verify-email?status=success" });
              setSent(true);
            }}
          >
            {t("resend")}
          </button>
        )}
      </div>
    </div>
  );
}
