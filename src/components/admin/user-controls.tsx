"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { inviteUser, userAction } from "@/app/admin/users/actions";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function UserControls({ userId, role, banned, self, canBeAdmin }: { userId: string; role: "player" | "admin"; banned: boolean; self: boolean; canBeAdmin: boolean }) {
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
        {(role === "admin" || canBeAdmin) && (
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run({ op: "role", role: role === "admin" ? "player" : "admin" })}>
            {role === "admin" ? t("demote") : t("promote")}
          </Button>
        )}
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

/** For a walk-in player: add their email and send a link to set a password (claims the account). */
export function InviteForm({ userId, email }: { userId: string; email: string | null }) {
  const t = useTranslations("admin.users.invite");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [value, setValue] = useState(email ?? "");
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          setMsg(null);
          const r = await inviteUser(userId, value);
          setMsg(r.ok ? { kind: "success", text: t("sent", { email: value.trim() }) } : { kind: "error", text: t(`errors.${r.error}`) });
          if (r.ok) router.refresh();
        });
      }}
    >
      <p className="text-sm text-muted-foreground">{t("hint")}</p>
      <div className="flex flex-wrap gap-2">
        <Input type="email" required aria-label={t("email")} placeholder={t("email")} value={value} onChange={(e) => setValue(e.target.value)} className="max-w-xs" />
        <Button type="submit" size="sm" disabled={pending}>{email ? t("resend") : t("send")}</Button>
      </div>
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
    </form>
  );
}
