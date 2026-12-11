import { redirect } from "next/navigation";
import { currentSeries } from "@/lib/standings";

/** /leaderboard goes to the active series' leaderboard (BRIEF 5.2). */
export default async function LeaderboardRedirect() {
  const s = await currentSeries();
  redirect(s ? `/series/${s.slug}#leaderboard` : "/tournaments");
}
