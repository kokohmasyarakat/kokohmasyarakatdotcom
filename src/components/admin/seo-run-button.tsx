"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { runSeoAudit } from "@/app/admin/seo/actions";
import { Button } from "@/components/ui/button";

export function SeoRunButton() {
  const t = useTranslations("admin.seo");
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex items-center gap-2">
      {failed && <span className="text-sm text-danger">{t("runFailed")}</span>}
      <Button type="button" size="sm" disabled={pending} onClick={() => start(async () => setFailed(!(await runSeoAudit()).ok))}>
        {pending ? t("running") : t("run")}
      </Button>
    </div>
  );
}
