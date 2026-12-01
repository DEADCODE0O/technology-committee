import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { getStudentProgress } from "@/lib/progress";
import { getStudentRank } from "@/lib/platform";
import { getAccountFlair } from "@/lib/account-style";
import { levelFromPoints } from "@/lib/constants";
import { jsonOk, loadMobileAppConfig, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const [
    config,
    progress,
    rank,
    myRegs,
    publishedActivities,
    notifications,
    pendingTasksCount,
    badges,
    officialPosts,
    studentPosts,
  ] = await Promise.all([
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
    getStudentRank(user.id).catch(() => null),
    db.registration.findMany({
      where: { userId: user.id, status: { in: ["REGISTERED", "WAITLISTED"] } },
      orderBy: { session: { startsAt: "asc" } },
      take: 25,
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
      take: 10,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        imageUrl: true,
        ctaLabel: true,
        ctaUrl: true,
        pinned: true,
        createdAt: true,
      },
    }),
    db.taskAssignment.count({
      where: { userId: user.id, status: "ASSIGNED" },
    }),
    db.studentBadge.findMany({
      where: { userId: user.id },
      include: { badge: true },
      orderBy: { awardedAt: "desc" },
      take: 20,
    }),
    db.communityPost.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 8,
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatarUrl: true, avatarFrameId: true },
        },
        reactions: { select: { userId: true, kind: true } },
        _count: { select: { comments: { where: { status: "APPROVED" } } } },
      },
    }),
    db.studentPost.findMany({
      where: { status: "APPROVED" },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 8,
      include: {
        user: {
          select: {
            id: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true } },
          },
        },
        reactions: { select: { userId: true } },
        _count: { select: { comments: true } },
      },
    }),
  ]);

  const now = new Date();
  const flair = getAccountFlair(progress.level);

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
        image: r.session.activity.image,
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

  const attendedHistory = myRegs
    .filter((r) => r.attendance.some((a) => a.present))
    .map((r) => ({
      registrationId: r.id,
      sessionId: r.session.id,
      sessionTitle: r.session.title,
      activityId: r.session.activity.id,
      activityTitle: r.session.activity.title,
      activityType: r.session.activity.type,
      image: r.session.activity.image,
      startsAt: r.session.startsAt.toISOString(),
      location: r.session.location,
    }));

  const myRegSessionMap = new Map(myRegs.map((r) => [r.sessionId, r]));

  const featuredActivities = publishedActivities.map((a) => {
    const nextSession =
      a.sessions.find((s) => getSessionState(s, now) !== "COMPLETED") || a.sessions[0] || null;
    const myReg = nextSession ? myRegSessionMap.get(nextSession.id) : null;
    return {
      id: a.id,
      title: a.title,
      teaser: a.teaser,
      type: a.type,
      level: a.level,
      description: a.description,
      presenter: a.presenter,
      image: a.image,
      sessionsCount: a.sessions.length,
      nextSession: nextSession
        ? {
            id: nextSession.id,
            title: nextSession.title,
            image: nextSession.image,
            startsAt: nextSession.startsAt.toISOString(),
            endsAt: nextSession.endsAt?.toISOString() ?? null,
            registrationOpensAt: nextSession.registrationOpensAt?.toISOString() ?? null,
            registrationClosesAt: nextSession.registrationClosesAt?.toISOString() ?? null,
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

  // دمج منشورات اللجنة الرسمية + منشورات الطلاب لعرضها في الصفحة الرئيسية فورًا!
  const latestPosts = [
    ...officialPosts.map((p) => {
      const reactionCounts: Record<string, number> = {};
      let myReaction: string | null = null;
      for (const r of p.reactions) {
        reactionCounts[r.kind] = (reactionCounts[r.kind] || 0) + 1;
        if (r.userId === user.id) myReaction = r.kind;
      }
      return {
        id: p.id,
        kind: "OFFICIAL",
        isOfficial: true,
        title: p.title,
        body: p.body,
        imageUrl: p.imageUrl,
        pinned: p.pinned,
        lockedComments: p.lockedComments,
        authorName: p.createdBy?.displayName || "Spark",
        authorAvatarUrl: p.createdBy?.avatarUrl ?? null,
        authorFrameId: p.createdBy?.avatarFrameId ?? null,
        authorLevel: 12,
        likes: p.reactions.length,
        reactionCounts,
        myReaction,
        commentsCount: p._count.comments,
        likedByMe: Boolean(myReaction),
        createdAt: p.createdAt.toISOString(),
      };
    }),
    ...studentPosts.map((p) => ({
      id: p.id,
      kind: "STUDENT",
      isOfficial: false,
      title: null,
      body: p.body,
      imageUrl: p.imageUrl,
      pinned: p.pinned,
      authorName: p.user.profile?.fullName || p.user.displayName || "طالب",
      authorAvatarUrl: p.user.avatarUrl,
      authorFrameId: p.user.avatarFrameId,
      authorLevel: levelFromPoints(0),
      likes: p.reactions.length,
      commentsCount: p._count.comments,
      likedByMe: p.reactions.some((r) => r.userId === user.id),
      createdAt: p.createdAt.toISOString(),
    })),
  ]
    .sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, 10);

  return jsonOk({
    config,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.profile?.fullName || user.displayName || user.email.split("@")[0],
      displayName: user.displayName,
      username: user.username,
      bio: user.bio,
      avatarUrl: user.avatarUrl,
      avatarFrameId: user.avatarFrameId,
      hasProfile: Boolean(user.profile),
      grade: user.profile?.grade ?? null,
      section: user.profile?.section ?? null,
      gender: user.profile?.gender ?? null,
      phone: user.profile?.phone ?? null,
      studentCode: user.profile?.studentCode ?? null,
      unexcusedAbsences: user.unexcusedAbsences,
      attendanceRestricted: user.attendanceRestricted,
      rankTitle: flair.rankTitle,
      rank,
    },
    stats: {
      xp: progress.xp,
      level: progress.level,
      nextLevel: progress.nextLevel,
      progressToNext: progress.progressToNext,
      streakWeeks: progress.streakWeeks,
      attendedCount: progress.attendedCount,
      tasksCompleted: progress.tasksCompleted,
      pendingTasksCount,
      activeRegistrationsCount: upcomingRegistrations.length,
    },
    badges: badges.map((b) => ({
      id: b.badge.id,
      name: b.badge.name,
      description: b.badge.description,
      icon: b.badge.icon,
    })),
    attendedHistory,
    upcomingRegistrations,
    featuredActivities,
    latestPosts,
    notifications: notifications.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}
