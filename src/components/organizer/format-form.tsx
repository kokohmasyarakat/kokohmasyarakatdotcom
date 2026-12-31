"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { useOp } from "@/components/organizer/use-op";
import { Button } from "@/components/ui/button";
import { Checkbox, Select } from "@/components/ui/controls";
import { Field, FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { TOP_CUTS, type TopCut } from "@/lib/tournament/top-cut";

/** Rounds and top cut. With `players` (the number checked in) it starts the event and also asks for best of 1 or 3. */
export function FormatForm({ tournamentId, players, initial, minRounds, maxRounds }: { tournamentId: string; players?: number; initial: { rounds: number; topCut: TopCut; thirdPlaceMatch: boolean }; minRounds: number; maxRounds: number }) {
  const t = useTranslations("organizer");
  const { pending, error, run } = useOp(tournamentId);
  const [bestOf, setBestOf] = useState("");
  const [rounds, setRounds] = useState(String(initial.rounds));
  const [topCut, setTopCut] = useState<TopCut>(initial.topCut);
  const [third, setThird] = useState(initial.thirdPlaceMatch);
  const [saved, setSaved] = useState(false);
  const starting = players !== undefined;
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        const format = { rounds: Number(rounds), topCut, thirdPlaceMatch: third && topCut >= 4 };
        if (!starting) return run({ op: "format", ...format }, { done: () => setSaved(true) });
        if (window.confirm(t("start.confirm", { players, bestOf }))) run({ op: "start", bestOf: bestOf === "1" ? 1 : 3, ...format });
      }}
    >
      {starting && (
        // No default: it cannot be changed after the start.
        <Field label={t("format.bestOf")} hint={t("format.bestOfHint")}>
          <Select required value={bestOf} onChange={(e) => setBestOf(e.target.value)}>
            <option value="">{t("format.choose")}</option>
            <option value="1">{t("format.bo1")}</option>
            <option value="3">{t("format.bo3")}</option>
          </Select>
        </Field>
      )}
      <Field label={t("format.rounds")} hint={starting ? t("format.roundsHint", { players, rounds: initial.rounds }) : t("format.roundsClose")}>
        <Input type="number" inputMode="numeric" required min={minRounds} max={maxRounds} value={rounds} onChange={(e) => setRounds(e.target.value)} className="max-w-32" />
      </Field>
      <Field label={t("format.topCut")}>
        <Select value={topCut} onChange={(e) => setTopCut(Number(e.target.value) as TopCut)}>
          {TOP_CUTS.map((n) => <option key={n} value={n}>{n ? `Top ${n}` : t("format.noCut")}</option>)}
        </Select>
      </Field>
      {topCut >= 4 && <Checkbox label={t("format.third")} hint={t("format.thirdHint")} checked={third} onChange={(e) => setThird(e.target.checked)} />}
      {error && <FormMessage kind="error">{t(`errors.${error}`)}</FormMessage>}
      {saved && !error && <FormMessage kind="success">{t("settings.saved")}</FormMessage>}
      <Button type="submit" disabled={pending}>{starting ? t("start.submit") : t("settings.save")}</Button>
    </form>
  );
}
