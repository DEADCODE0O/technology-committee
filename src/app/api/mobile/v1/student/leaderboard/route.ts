import { NextRequest } from "next/server";
import { getCachedLeaderboardData } from "@/lib/cache/data-cache";
import { getAccountFlair } from "@/lib/account-style";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const rawTab = req.nextUrl.searchParams.get("tab") || "overall";
  const tab =
    rawTab === "season" || rawTab === "month" || rawTab === "semester"
      ? rawTab
      : "overall";

  const cached = await getCachedLeaderboardData(tab);
  const entries = cached.rows.map((r, idx) => {
    const flair = getAccountFlair(r.level);
    return {
      rank: idx + 1,
      userId: r.userId,
      name: r.fullName,
      grade: r.grade,
      section: r.section,
      avatarUrl: r.avatarUrl,
      avatarFrameId: r.avatarFrameId,
      xp: r.points,
      level: r.level,
      rankTitle: flair.rankTitle,
      isMe: r.userId === user.id,
    };
  });

  const myEntry = entries.find((e) => e.isMe) ?? null;

  return jsonOk({
    tab,
    seasonName: cached.season?.name ?? null,
    entries,
    myRank: myEntry?.rank ?? null,
    teams: cached.rankedTeams.slice(0, 6),
  });
}
