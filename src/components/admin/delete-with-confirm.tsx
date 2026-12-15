"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** A delete button that asks for DELETE (or HAPUS) to be typed. `action` redirects on success. */
export function DeleteWithConfirm({ label, warning, action }: { label: string; warning: string; action: (confirmation: string) => Promise<{ ok: false; error: "confirm" | "generic" }> }) {
  const t = useTranslations("admin.delete");
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return <Button type="button" variant="ghost" size="sm" className="text-danger" onClick={() => setOpen(true)}>{label}</Button>;
  return (
    <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
      <p className="text-sm">{warning}</p>
      <label htmlFor="delete-confirm" className="block text-sm font-medium">{t("typeToConfirm")}</label>
      <Input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" autoComplete="off" className="max-w-48" />
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="danger"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setError(null);
              const r = await action(confirm);
              if (r && !r.ok) setError(r.error === "confirm" ? t("typeToConfirm") : t("failed"));
            })
          }
        >
          {label}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => { setOpen(false); setConfirm(""); setError(null); }}>{t("cancel")}</Button>
      </div>
    </div>
  );
}
