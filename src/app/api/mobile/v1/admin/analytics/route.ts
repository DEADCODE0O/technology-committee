import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const [
    totalStudents,
    totalActivities,
    totalRegistrations,
    totalAttendancePresent,
    sectionCounts,
    gradeCounts,
    topSessions,
    polls,
    pendingTalents,
    pendingSubmissions,
  ] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.activity.count(),
    db.registration.count({ where: { status: "REGISTERED" } }),
    db.attendance.count({ where: { present: true } }),
    db.studentProfile.groupBy({ by: ["section"], _count: { _all: true } }),
    db.studentProfile.groupBy({ by: ["grade"], _count: { _all: true } }),
    db.session.findMany({
      orderBy: { startsAt: "desc" },
      take: 10,
      include: {
        activity: { select: { title: true, type: true, image: true } },
        _count: {
          select: {
            registrations: { where: { status: "REGISTERED" } },
            attendance: { where: { present: true } },
          },
        },
      },
    }),
    db.demandPoll.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { votes: { select: { optionId: true } } },
    }),
    db.talent.count({ where: { status: "PENDING" } }),
    db.taskSubmission.count({ where: { status: "SUBMITTED" } }),
  ]);

  const attendanceRate =
    totalRegistrations > 0
      ? Math.round((totalAttendancePresent / totalRegistrations) * 100)
      : 0;

  return jsonOk({
    summary: {
      totalStudents,
      totalActivities,
      totalRegistrations,
      totalAttendancePresent,
      attendanceRate,
      pendingTalents,
      pendingSubmissions,
    },
    bySection: sectionCounts.map((s) => ({ key: s.section, count: s._count._all })),
    byGrade: gradeCounts.map((g) => ({ key: g.grade, count: g._count._all })),
    topSessions: topSessions.map((s) => ({
      id: s.id,
      title: s.activity.title,
      sessionTitle: s.title,
      type: s.activity.type,
      image: s.activity.image,
      registered: s._count.registrations,
      present: s._count.attendance,
      rate:
        s._count.registrations > 0
          ? Math.round((s._count.attendance / s._count.registrations) * 100)
          : 0,
    })),
    polls: polls.map((p) => {
      let opts: { id: string; label: string }[] = [];
      try {
        opts = JSON.parse(p.options);
      } catch {
        opts = [];
      }
      const counts = new Map<string, number>();
      for (const v of p.votes) counts.set(v.optionId, (counts.get(v.optionId) || 0) + 1);
      return {
        id: p.id,
        title: p.title,
        status: p.status,
        totalVotes: p.votes.length,
        options: opts.map((o) => ({
          id: o.id,
          label: o.label,
          votes: counts.get(o.id) || 0,
        })),
      };
    }),
  });
}
