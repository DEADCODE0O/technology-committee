import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { levelFromPoints } from "@/lib/constants";
import { jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  const users = await db.user.findMany({
    where: {
      role: "STUDENT",
      ...(q
        ? {
            OR: [
              { email: { contains: q, mode: "insensitive" } },
              { profile: { fullName: { contains: q, mode: "insensitive" } } },
              { profile: { phone: { contains: q } } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    include: {
      profile: true,
      _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
    },
  });

  const ids = users.map((u) => u.id);
  const xpGroups = ids.length
    ? await db.pointEvent.groupBy({
        by: ["userId"],
        where: { userId: { in: ids } },
        _sum: { points: true },
      })
    : [];
  const xpMap = new Map(xpGroups.map((g) => [g.userId, g._sum.points ?? 0]));

  return jsonOk({
    students: users.map((u) => {
      const xp = xpMap.get(u.id) ?? 0;
      return {
        id: u.id,
        email: u.email,
        fullName: u.profile?.fullName || u.displayName || u.email,
        phone: u.profile?.phone ?? null,
        grade: u.profile?.grade ?? null,
        section: u.profile?.section ?? null,
        avatarUrl: u.avatarUrl,
        avatarFrameId: u.avatarFrameId,
        xp,
        level: levelFromPoints(xp),
        unexcusedAbsences: u.unexcusedAbsences,
        attendanceRestricted: u.attendanceRestricted,
        registrationsCount: u._count.registrations,
      };
    }),
  });
}
