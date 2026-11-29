import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { getStudentProgress } from "@/lib/progress";
import { jsonOk, loadMobileAppConfig, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const [config, progress, myRegs, publishedActivities, notifications, pendingTasksCount] =
    await Promise.all([
      loadMobileAppConfig(),
      getStudentProgress(user.id).catch(() => ({
        xp: 0,
        level: 1,
        nextLevel: 2,
        progressToNext: 0,
        seasonXp: 0,
        seasonName: null,
        streakWeeks: 0,
        attendedCount: 0,
        tasksCompleted: 0,
        questsCompleted: 0,
      })),
      db.registration.findMany({
        where: { userId: user.id, status: { in: ["REGISTERED", "WAITLISTED"] } },
        orderBy: { session: { startsAt: "asc" } },
        take: 15,
        include: {
          session: {
            include: {
              activity: {
                select: {
                  id: true,
                  title: true,
                  type: true,
                  image: true,
                  whatsappUrl: true,
                  telegramUrl: true,
                },
              },
            },
          },
          attendance: { select: { present: true, method: true } },
        },
      }),
      db.activity.findMany({
        where: { publish: "PUBLISHED" },
        orderBy: { createdAt: "desc" },
        take: 12,
        include: {
          sessions: {
            orderBy: [{ order: "asc" }, { startsAt: "asc" }],
            include: {
              _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
            },
          },
        },
      }),
      db.notification.findMany({
        orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
        take: 8,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          pinned: true,
          createdAt: true,
        },
      }),
      db.taskAssignment.count({
        where: { userId: user.id, status: "ASSIGNED" },
      }),
    ]);

  const now = new Date();
  const upcomingRegistrations = myRegs
    .map((r) => {
      const state = getSessionState(r.session, now);
      const attended = r.attendance.some((a) => a.present);
      const isConfirmed = r.status === "REGISTERED";
      return {
        registrationId: r.id,
        status: r.status,
        waitlistOrder: r.waitlistOrder,
        attended,
        sessionId: r.session.id,
        sessionTitle: r.session.title,
        activityId: r.session.activity.id,
        activityTitle: r.session.activity.title,
        activityType: r.session.activity.type,
        startsAt: r.session.startsAt.toISOString(),
        endsAt: r.session.endsAt?.toISOString() ?? null,
        location: r.session.location,
        state,
        checkinOpen: r.session.checkinOpen,
        whatsappUrl: isConfirmed
          ? r.session.whatsappUrl || r.session.activity.whatsappUrl || null
          : null,
        telegramUrl: isConfirmed
          ? r.session.telegramUrl || r.session.activity.telegramUrl || null
          : null,
      };
    })
    .filter((r) => r.state !== "COMPLETED" || r.checkinOpen);

  const myRegSessionMap = new Map(myRegs.map((r) => [r.sessionId, r]));

  const featuredActivities = publishedActivities.map((a) => {
    const nextSession =
      a.sessions.find((s) => getSessionState(s, now) !== "COMPLETED") || a.sessions[0] || null;
    const myReg = nextSession ? myRegSessionMap.get(nextSession.id) : null;
    return {
      id: a.id,
      title: a.title,
      type: a.type,
      description: a.description,
      presenter: a.presenter,
      image: a.image,
      sessionsCount: a.sessions.length,
      nextSession: nextSession
        ? {
            id: nextSession.id,
            title: nextSession.title,
            startsAt: nextSession.startsAt.toISOString(),
            location: nextSession.location,
            seats: nextSession.seats,
            closingMode: nextSession.closingMode,
            registrationOpen: nextSession.registrationOpen,
            registeredCount: nextSession._count.registrations,
            state: getSessionState(nextSession, now),
            myRegistrationStatus: myReg?.status ?? null,
            myRegistrationId: myReg?.id ?? null,
          }
        : null,
    };
  });

  return jsonOk({
    config,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.profile?.fullName || user.displayName || user.email.split("@")[0],
      hasProfile: Boolean(user.profile),
      grade: user.profile?.grade ?? null,
      section: user.profile?.section ?? null,
      phone: user.profile?.phone ?? null,
      unexcusedAbsences: user.unexcusedAbsences,
      attendanceRestricted: user.attendanceRestricted,
    },
    stats: {
      xp: progress.xp,
      level: progress.level,
      progressToNext: progress.progressToNext,
      attendedCount: progress.attendedCount,
      tasksCompleted: progress.tasksCompleted,
      pendingTasksCount,
      activeRegistrationsCount: upcomingRegistrations.length,
    },
    upcomingRegistrations,
    featuredActivities,
    notifications: notifications.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}
