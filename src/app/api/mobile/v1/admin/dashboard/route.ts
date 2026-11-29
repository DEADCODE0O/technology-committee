import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { externalLinkForToken } from "@/lib/automation/operations";
import { normalizeReportStatus } from "@/lib/documents/server";
import { jsonOk, loadMobileAppConfig, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  const now = new Date();
  const [
    totalStudents,
    totalActivities,
    totalRegistrations,
    activeBlocks,
    activeTerm,
    recentSessions,
    config,
  ] = await Promise.all([
    db.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    db.activity.count(),
    db.registration.count({ where: { status: "REGISTERED" } }),
    db.registrationBlock.count({
      where: {
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
    }),
    db.academicTerm.findFirst({
      where: { isActive: true },
      include: { _count: { select: { planItems: true, activities: true } } },
    }),
    db.session.findMany({
      orderBy: { startsAt: "desc" },
      take: 12,
      include: {
        activity: { select: { id: true, title: true, type: true, publish: true } },
        document: { select: { reportStatus: true, reportCompletedAt: true } },
        _count: {
          select: {
            registrations: { where: { status: "REGISTERED" } },
            attendance: { where: { present: true } },
          },
        },
      },
    }),
    loadMobileAppConfig(),
  ]);

  const sessions = recentSessions.map((s) => {
    const state = getSessionState(s, now);
    const reportStatus = normalizeReportStatus(s.document?.reportStatus);
    return {
      id: s.id,
      activityId: s.activity.id,
      activityTitle: s.activity.title,
      activityType: s.activity.type,
      publish: s.activity.publish,
      title: s.title,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt?.toISOString() ?? null,
      location: s.location,
      seats: s.seats,
      registrationOpen: s.registrationOpen,
      checkinOpen: s.checkinOpen,
      state,
      registeredCount: s._count.registrations,
      presentCount: s._count.attendance,
      reportStatus,
      externalRegistrationUrl: externalLinkForToken(s.externalToken),
    };
  });

  const pendingReportsCount = sessions.filter(
    (s) => s.state === "COMPLETED" && s.reportStatus !== "COMPLETED"
  ).length;

  return jsonOk({
    admin: {
      id: admin.id,
      email: admin.email,
      role: admin.role,
      fullName: admin.profile?.fullName || admin.displayName || admin.email,
    },
    config,
    kpis: {
      totalStudents,
      totalActivities,
      totalRegistrations,
      activeBlocks,
      pendingReportsCount,
    },
    activeTerm: activeTerm
      ? {
          id: activeTerm.id,
          name: activeTerm.name,
          academicYear: activeTerm.academicYear,
          termNumber: activeTerm.termNumber,
          startsAt: activeTerm.startsAt.toISOString(),
          weeksCount: activeTerm.weeksCount,
          planItemsCount: activeTerm._count.planItems,
          activitiesCount: activeTerm._count.activities,
        }
      : null,
    recentSessions: sessions,
  });
}
