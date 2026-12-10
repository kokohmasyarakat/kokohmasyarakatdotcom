import { TOURNAMENT_STATUSES } from "@/db/schema";

export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

/**
 * Which status changes an admin may make. Cancelling is possible until the event is completed;
 * a cancelled event can only go back to draft. Completed can return to in_progress so results
 * can be corrected (phase 4 adds the results workflow).
 */
export const TOURNAMENT_TRANSITIONS: Record<TournamentStatus, readonly TournamentStatus[]> = {
  draft: ["published", "registration_open", "cancelled"],
  published: ["draft", "registration_open", "cancelled"],
  registration_open: ["published", "registration_closed", "cancelled"],
  registration_closed: ["registration_open", "in_progress", "cancelled"],
  in_progress: ["registration_closed", "completed", "cancelled"],
  completed: ["in_progress"],
  cancelled: ["draft"],
};

export function canTransition(from: TournamentStatus, to: TournamentStatus) {
  return TOURNAMENT_TRANSITIONS[from].includes(to);
}

/** Everything except draft is visible to the public. */
export const isPublicStatus = (status: TournamentStatus) => status !== "draft";
