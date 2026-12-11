"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { userAction } from "@/app/admin/users/actions";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function UserControls({ userId, role, banned, self }: { userId: string; role: "player" | "admin"; banned: boolean; self: boolean }) {
  const t = useTranslations("admin.users");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  const [askBan, setAskBan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (self) return <p className="text-sm text-muted-foreground">{t("self")}</p>;
  const run = (input: unknown) =>
    start(async () => {
      setError(null);
      const r = await userAction(userId, input);
      if (!r.ok) return setError(t(`errors.${r.error}`));
      setAskBan(false);
      router.refresh();
    });
  return (
    <div className="space-y-3">
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run({ op: "role", role: role === "admin" ? "player" : "admin" })}>
          {role === "admin" ? t("demote") : t("promote")}
        </Button>
        {banned ? (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run({ op: "unban" })}>{t("unban")}</Button>
        ) : (
          !askBan && <Button type="button" variant="danger" size="sm" disabled={pending} onClick={() => setAskBan(true)}>{t("ban")}</Button>
        )}
      </div>
      {askBan && (
        <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
          <label className="block text-sm" htmlFor="ban-reason">{t("banReason")}</label>
          <Input id="ban-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          <p className="text-xs text-muted-foreground">{t("banHint")}</p>
          <div className="flex gap-2">
            <Button type="button" variant="danger" size="sm" disabled={pending} onClick={() => run({ op: "ban", reason })}>{t("banYes")}</Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setAskBan(false)}>{t("cancel")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
