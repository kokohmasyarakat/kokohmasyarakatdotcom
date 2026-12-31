"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { organizerAction, type OrganizerError, type OrganizerInput } from "@/app/organizer/actions";

/** Runs one change and shows the new state of the event, also after an error: someone else may have changed it. */
export function useOp(tournamentId: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<OrganizerError | "offline" | null>(null);
  const run = (input: OrganizerInput, on: { done?: () => void; failed?: () => void } = {}) =>
    start(async () => {
      setError(null);
      try {
        const r = await organizerAction(tournamentId, input);
        if (r.ok) on.done?.();
        else {
          setError(r.error);
          on.failed?.();
        }
      } catch (e) {
        unstable_rethrow(e); // A redirect: signed out, or no longer a TO.
        // Venue wifi: say so instead of replacing the page with an error screen.
        setError("offline");
        on.failed?.();
      }
      router.refresh();
    });
  return { pending, error, run };
}
