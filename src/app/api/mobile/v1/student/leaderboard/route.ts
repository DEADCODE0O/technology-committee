import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { levelFromPoints } from "@/lib/constants";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const grouped = await db.pointEvent.groupBy({
    by: ["userId"],
    _sum: { points: true },
    orderBy: { _sum: { points: "desc" } },
    take: 50,
  });

  const userIds = grouped.map((g) => g.userId);
  const users = await db.user.findMany({
    where: { id: { in: userIds }, status: "ACTIVE" },
    select: {
      id: true,
      displayName: true,
      avatarUrl: true,
      profile: { select: { fullName: true, grade: true, section: true } },
    },
  });
  const userMap = new Map(users.map((u) => [u.id, u]));

  const entries = grouped
    .map((g) => {
      const u = userMap.get(g.userId);
      if (!u) return null;
      const xp = g._sum.points ?? 0;
      return {
        userId: u.id,
        name: u.profile?.fullName || u.displayName || "طالب",
        grade: u.profile?.grade ?? null,
        section: u.profile?.section ?? null,
        avatarUrl: u.avatarUrl,
        xp,
        level: levelFromPoints(xp),
        isMe: u.id === user.id,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .map((item, idx) => ({ rank: idx + 1, ...item }));

  const myEntry = entries.find((e) => e.isMe) ?? null;

  return jsonOk({
    entries,
    myRank: myEntry?.rank ?? null,
  });
}
