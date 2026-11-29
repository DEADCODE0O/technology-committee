import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const [seasons, badges, teams, recentPoints] = await Promise.all([
    db.season.findMany({ orderBy: { startAt: "desc" }, take: 15 }),
    db.badge.findMany({
      orderBy: { createdAt: "desc" },
      include: { _count: { select: { students: true } } },
    }),
    db.team.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        _count: { select: { members: true } },
        pointEvents: { select: { points: true } },
      },
    }),
    db.pointEvent.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        user: {
          select: {
            email: true,
            displayName: true,
            profile: { select: { fullName: true } },
          },
        },
      },
    }),
  ]);

  return jsonOk({
    seasons: seasons.map((s) => ({
      id: s.id,
      name: s.name,
      status: s.status,
      startAt: s.startAt.toISOString(),
      endAt: s.endAt?.toISOString() ?? null,
    })),
    badges: badges.map((b) => ({
      id: b.id,
      name: b.name,
      description: b.description,
      icon: b.icon,
      awardedCount: b._count.students,
    })),
    teams: teams.map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      color: t.color,
      membersCount: t._count.members,
      points: t.pointEvents.reduce((sum, e) => sum + e.points, 0),
    })),
    recentPoints: recentPoints.map((p) => ({
      id: p.id,
      studentName: p.user.profile?.fullName || p.user.displayName || p.user.email.split("@")[0],
      points: p.points,
      reason: p.reason,
      createdAt: p.createdAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    userId?: string;
    points?: number;
    reason?: string;
    badgeId?: string;
    name?: string;
    description?: string;
    icon?: string;
    teamId?: string;
  };

  if (body.action === "award_points" && body.userId) {
    const pts = Number(body.points);
    if (!pts || isNaN(pts)) return jsonErr("أدخل عدد نقاط صحيح", 400);
    const activeSeason = await db.season.findFirst({ where: { status: "ACTIVE" } });
    await db.pointEvent.create({
      data: {
        userId: body.userId,
        points: pts,
        reason: (body.reason || "تعديل نقاط إداري").trim(),
        seasonId: activeSeason?.id ?? null,
        createdById: admin.id,
      },
    });
    return jsonOk({ message: `تم ${pts > 0 ? "منح" : "خصم"} ${Math.abs(pts)} نقطة ✅` });
  }

  if (body.action === "award_badge" && body.userId && body.badgeId) {
    await db.studentBadge.upsert({
      where: { userId_badgeId: { userId: body.userId, badgeId: body.badgeId } },
      update: {},
      create: { userId: body.userId, badgeId: body.badgeId, awardedById: admin.id },
    });
    return jsonOk({ message: "تم منح الوسام للطالب ✅" });
  }

  if (body.action === "create_badge") {
    const name = (body.name || "").trim();
    if (!name) return jsonErr("أدخل اسم الوسام", 400);
    const badge = await db.badge.create({
      data: {
        name,
        description: (body.description || name).trim(),
        icon: (body.icon || "🏆").trim(),
      },
    });
    return jsonOk({ badge });
  }

  if (body.action === "create_season") {
    const name = (body.name || "").trim();
    if (!name) return jsonErr("أدخل اسم الموسم", 400);
    await db.season.updateMany({ where: { status: "ACTIVE" }, data: { status: "ENDED", endAt: new Date() } });
    const season = await db.season.create({
      data: { name, startAt: new Date(), status: "ACTIVE" },
    });
    return jsonOk({ season });
  }

  if (body.action === "award_team_points" && body.teamId) {
    const pts = Number(body.points);
    if (!pts) return jsonErr("أدخل نقاط الفريق", 400);
    await db.teamPointEvent.create({
      data: {
        teamId: body.teamId,
        points: pts,
        reason: (body.reason || "مكافأة فريق").trim(),
        createdById: admin.id,
      },
    });
    return jsonOk({ message: "تم تحديث نقاط الفريق ✅" });
  }

  return jsonErr("إجراء غير معروف", 400);
}
