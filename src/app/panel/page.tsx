import Link from "next/link";
import {
  Compass,
  CalendarDays,
  ChevronLeft,
  Clock,
  MapPin,
  Sparkles,
  CheckCircle2,
  Award,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireStudent } from "@/lib/auth";
import { StudentShell } from "@/components/student/student-shell";
import { NotificationBanner } from "@/components/platform/notification-banner";
import { getStudentBadges } from "@/lib/student-badges";
import { getStudentProgress } from "@/lib/progress";
import { getCharmHeartsVisible } from "@/lib/platform";
import { parseTarget, studentMatchesTarget } from "@/lib/targeting";
import { ACTIVITY_TYPE_ICONS } from "@/lib/constants";
import { getSessionState, decideRegistration, sessionDisplayName } from "@/lib/activities";
import { formatCairoDate } from "@/lib/dates";
import { CommunityFeedView } from "@/components/community/community-feed-view";
import { LeveledName } from "@/components/ui/leveled-name";
import { WhatsAppIcon, TelegramIcon } from "@/components/platform/community-links-card";
import { normalizeEndorsement } from "@/lib/endorsements";
import {
  getCachedPublishedActivities,
  getCachedCommunityPosts,
  getCachedOpenSurveysStats,
} from "@/lib/cache/data-cache";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "الرئيسية | النهاية والبداية",
  description: "لوحة الطالب — جلساتك القادمة والورش المفتوحة وإعلانات واستبيانات المنصة",
};

export default async function StudentDashboardPage() {
  const user = await requireStudent();
  const profile = user.profile ?? {
    id: "temp",
    fullName: user.displayName || user.email.split("@")[0] || "طالب",
    grade: "FIRST",
    section: "IS",
    gender: "MALE",
    phone: "",
    phoneVerified: false,
    studentCode: null,
    discoverySource: null,
    joinReasons: null,
  };

  const [
    progress,
    badges,
    committeePostsRaw,
    heartsVisible,
    publishedActivities,
    openSurveysStats,
    myRegistrations,
  ] = await Promise.all([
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
    getStudentBadges(user),
    getCachedCommunityPosts().catch(() => []),
    getCharmHeartsVisible().catch(() => true),
    getCachedPublishedActivities().catch(() => []),
    getCachedOpenSurveysStats().catch(() => []),
    // تسجيلات الطالب في الجلسات الحالية والقادمة (استعلام خفيف مقيّد بـ userId)
    db.registration
      .findMany({
        where: {
          userId: user.id,
          status: { in: ["REGISTERED", "WAITLISTED"] },
          session: { status: { not: "CANCELLED" } },
        },
        orderBy: { session: { startsAt: "asc" } },
        take: 10,
        select: {
          id: true,
          status: true,
          waitlistOrder: true,
          attendance: { where: { present: true }, select: { id: true } },
          session: {
            select: {
              id: true,
              title: true,
              order: true,
              startsAt: true,
              endsAt: true,
              location: true,
              whatsappUrl: true,
              telegramUrl: true,
              activity: {
                select: {
                  id: true,
                  title: true,
                  type: true,
                  whatsappUrl: true,
                  telegramUrl: true,
                },
              },
            },
          },
        },
      })
      .catch(() => []),
  ]);

  const now = new Date();

  // تقسيم تسجيلات الطالب: الجارية/القادمة أولاً
  const upcomingMySessions = myRegistrations.filter(
    (r) => getSessionState(r.session, now) !== "COMPLETED"
  );

  // الورش والأنشطة المفتوحة للتسجيل الآن (من الكاش — 0 استعلام DB!)
  const openActivities = publishedActivities
    .map((a) => {
      const openSession = a.sessions.find((s) => {
        if (s.status === "CANCELLED") return false;
        const regCount = s.registeredCount ?? 0;
        return decideRegistration(
          {
            session: {
              registrationOpensAt: s.registrationOpensAt,
              registrationClosesAt: s.registrationClosesAt,
              startsAt: s.startsAt,
              endsAt: s.endsAt,
              closingMode: s.closingMode,
              registrationOpen: s.registrationOpen,
            },
            registeredCount: regCount,
            seats: s.seats,
          },
          now
        ).open;
      });
      return openSession ? { activity: a, session: openSession } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 4);

  // تصفية المنشورات الرسمية المستهدفة للطالب في الذاكرة
  const visibleCommitteePosts = committeePostsRaw.filter((p: any) => {
    if (!p.target) return true;
    return studentMatchesTarget(user, parseTarget(p.target));
  });

  // جلب ردود الطالب الحالي فقط على الاستبيانات المفتوحة (فقط إذا وجدت استبيانات مفتوحة!)
  const [mySurveyResponses, myPendingComments] = await Promise.all([
    openSurveysStats.length > 0
      ? db.dataResponse
          .findMany({
            where: {
              userId: user.id,
              requestId: { in: openSurveysStats.map((s) => s.surveyId) },
            },
            select: { requestId: true, answers: true },
          })
          .catch(() => [])
      : Promise.resolve([]),
    visibleCommitteePosts.length > 0
      ? db.comment
          .findMany({
            where: { userId: user.id, status: "PENDING" },
            orderBy: { createdAt: "asc" },
          })
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const myResponseBySurveyId = new Map(mySurveyResponses.map((r) => [r.requestId, r.answers]));
  const surveyDataMap = new Map<string, any>();
  const surveyByTitleMap = new Map<string, any>();

  for (const s of openSurveysStats) {
    const rawAns = myResponseBySurveyId.get(s.surveyId);
    let userAnswers: Record<string, any> = {};
    if (rawAns) {
      try {
        userAnswers = JSON.parse(rawAns);
      } catch {}
    }
    const hydrated = {
      ...s,
      hasVoted: Boolean(rawAns),
      questions: s.questions.map((q) => ({
        ...q,
        userAnswer: userAnswers[q.id],
      })),
    };
    surveyDataMap.set(s.surveyId, hydrated);
    if (s.title) surveyByTitleMap.set(s.title.trim().toLowerCase(), hydrated);
  }

  const myPendingByPost = new Map<string, typeof myPendingComments>();
  for (const c of myPendingComments) {
    const list = myPendingByPost.get(c.postId) ?? [];
    list.push(c);
    myPendingByPost.set(c.postId, list);
  }

  const formattedCommitteePosts = visibleCommitteePosts.map((p: any) => {
    let surveyData = null;
    if (p.type === "SURVEY" || (p.links && p.links.includes("DATA_REQUEST"))) {
      try {
        const parsed = JSON.parse(p.links || "[]");
        const found = parsed.find((l: any) => l.label === "DATA_REQUEST" || l.label === "SURVEY");
        if (found?.url && surveyDataMap.has(found.url)) {
          surveyData = surveyDataMap.get(found.url);
        }
      } catch {}
      if (!surveyData && p.title) {
        const norm = p.title.trim().toLowerCase();
        surveyData = surveyByTitleMap.get(norm) ?? null;
      }
      if (!surveyData && surveyDataMap.size > 0) {
        surveyData = Array.from(surveyDataMap.values())[0];
      }
    }

    const commentsForStudent = (p.comments || []).map((c: any) => ({
      id: c.id,
      author: c.user?.profile?.fullName ?? "طالب",
      body: c.body,
      createdAt: c.createdAt.toISOString(),
      mine: c.userId === user.id,
      pending: false,
      parentId: c.parentId,
      avatarUrl: c.user?.avatarUrl,
      avatarFrameId: c.user?.avatarFrameId,
      level: 1,
      badges: [],
    }));

    const myPending = myPendingByPost.get(p.id) ?? [];
    const allComments = [
      ...commentsForStudent,
      ...myPending.map((c) => ({
        id: c.id,
        author: "أنت",
        body: c.body,
        createdAt: c.createdAt.toISOString(),
        mine: true,
        pending: true,
        parentId: c.parentId,
        avatarUrl: user.avatarUrl,
        avatarFrameId: user.avatarFrameId,
        level: progress.level,
        badges: [],
      })),
    ];

    const reactionCounts: Record<string, number> = {
      ROCKET: 0,
      IDEA: 0,
      APPLAUSE: 0,
      ENERGY: 0,
      GEM: 0,
    };
    let myReactionKind: string | null = null;
    for (const r of p.reactions || []) {
      const norm = normalizeEndorsement(r.kind);
      reactionCounts[norm] = (reactionCounts[norm] || 0) + 1;
      if (r.userId === user.id) myReactionKind = norm;
    }

    return {
      id: p.id,
      title: p.title,
      body: p.body,
      imageUrl: p.imageUrl,
      type: p.type,
      pinned: p.pinned,
      createdAt: p.createdAt.toISOString(),
      author: p.createdBy ? p.createdBy.displayName || p.createdBy.email.split("@")[0] : "النهاية والبداية",
      authorRole: p.createdBy?.role,
      authorAvatar: p.createdBy?.avatarUrl,
      authorFrameId: p.createdBy?.avatarFrameId,
      authorLevel: 1,
      reactionCounts,
      myReactionKind,
      reactionsCount: p.reactions?.length ?? 0,
      commentsCount: allComments.length,
      commentsForStudent: allComments,
      surveyData,
    };
  });

  return (
    <StudentShell
      user={{
        name: profile.fullName,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        avatarFrameId: user.avatarFrameId,
        level: progress.level,
      }}
      active="dashboard"
      unreadCount={badges.unreadCount}
      openTaskCount={badges.openTaskCount}
    >
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* 1) إعلانات مهمة مثبتة */}
        {badges.pinnedBanners.length > 0 && (
          <div className="space-y-2">
            {badges.pinnedBanners.map((banner) => (
              <NotificationBanner key={banner.id} notification={banner} />
            ))}
          </div>
        )}

        {/* 2) بطاقة ترحيب مضغوطة + ملخص التقدم */}
        <section className="relative overflow-hidden rounded-3xl border border-gold/25 bg-card p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-muted-foreground">أهلاً بك،</span>
                <LeveledName
                  name={user.displayName || profile.fullName || "طالبنا المتميز"}
                  level={progress.level}
                  size="md"
                  showLevelChip={true}
                />
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-bold text-muted-foreground">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5 text-gold" />
                  {progress.xp} نقطة XP
                </span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <Award className="h-3.5 w-3.5 text-emerald-500" />
                  {progress.attendedCount} ورش محضورة
                </span>
              </div>
            </div>

            <Link
              href="/activities"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-2xl bg-gradient-to-l from-gold to-gold-light px-5 text-xs font-black text-night shadow-sm transition hover:brightness-105 shrink-0"
            >
              <Compass className="h-4 w-4" />
              <span>تصفح كل الورش ({publishedActivities.length})</span>
              <ChevronLeft className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* 3) القسم الأهم للطالب: جلساتك القادمة وتسجيلاتك */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-black text-foreground">
              <CalendarDays className="h-5 w-5 text-gold" />
              جلساتك القادمة وتسجيلاتك
            </h2>
            {upcomingMySessions.length > 0 && (
              <span className="rounded-full bg-gold/15 px-2.5 py-0.5 text-[11px] font-extrabold text-gold-deep dark:text-gold">
                {upcomingMySessions.length}
              </span>
            )}
          </div>

          {upcomingMySessions.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-border bg-card/60 p-6 text-center space-y-2">
              <p className="text-sm font-bold text-foreground">لم تسجّل في أي ورشة قادمة بعد</p>
              <p className="text-xs text-muted-foreground">
                سجّل في الورش المفتوحة أدناه وستظهر مواعيدها وروابط جروباتها هنا فورًا.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {upcomingMySessions.map((reg) => {
                const s = reg.session;
                const sState = getSessionState(s, now);
                const label = sessionDisplayName(s, s.activity.type);
                const wa = s.whatsappUrl || s.activity.whatsappUrl;
                const tg = s.telegramUrl || s.activity.telegramUrl;
                const isRegistered = reg.status === "REGISTERED";

                return (
                  <div
                    key={reg.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs transition hover:border-gold/40"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-muted-foreground truncate">
                          {ACTIVITY_TYPE_ICONS[s.activity.type]} {s.activity.title}
                        </span>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                            sState === "ONGOING"
                              ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                              : isRegistered
                                ? "bg-gold/15 text-gold-deep dark:text-gold"
                                : "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                          }`}
                        >
                          {sState === "ONGOING"
                            ? "جارية الآن ●"
                            : isRegistered
                              ? "مقعدك مؤكد ✓"
                              : `قائمة الانتظار #${reg.waitlistOrder ?? ""}`}
                        </span>
                      </div>

                      <Link
                        href={`/sessions/${s.id}`}
                        className="block text-sm font-extrabold text-foreground hover:text-gold-deep dark:hover:text-gold"
                      >
                        {label}
                      </Link>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-gold" />
                          {formatCairoDate(s.startsAt, {
                            weekday: "short",
                            day: "numeric",
                            month: "short",
                            hour: "numeric",
                            minute: "2-digit",
                            hour12: true,
                          })}
                        </span>
                        {s.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-gold" />
                            {s.location}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Link
                        href={`/sessions/${s.id}`}
                        className="inline-flex h-9 flex-1 items-center justify-center rounded-xl border border-border bg-muted/50 px-3 text-xs font-bold text-foreground hover:border-gold/40"
                      >
                        تفاصيل الجلسة
                      </Link>
                      {isRegistered && wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          <WhatsAppIcon className="h-3.5 w-3.5" />
                          واتساب
                        </a>
                      )}
                      {isRegistered && tg && (
                        <a
                          href={tg}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-600 px-3 text-xs font-bold text-white hover:bg-sky-700"
                        >
                          <TelegramIcon className="h-3.5 w-3.5" />
                          تليجرام
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 4) الورش المفتوحة للتسجيل الآن */}
        {openActivities.length > 0 && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-base font-black text-foreground">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
                مفتوح للتسجيل الآن
              </h2>
              <Link href="/activities" className="text-xs font-bold text-gold-deep dark:text-gold hover:underline">
                عرض الكل ←
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {openActivities.map(({ activity: a, session: s }) => (
                <Link
                  key={a.id}
                  href={`/sessions/${s.id}`}
                  className="group flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4 shadow-2xs transition hover:border-gold/45"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-extrabold text-foreground group-hover:text-gold-deep dark:group-hover:text-gold">
                      {ACTIVITY_TYPE_ICONS[a.type]} {a.title}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      {s.title} ·{" "}
                      {formatCairoDate(s.startsAt, { day: "numeric", month: "long" })}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-extrabold text-emerald-600 dark:text-emerald-300">
                    سجّل الآن
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 5) إعلانات واستبيانات المنصة الرسمية (بدون منشورات الطلاب الفارغة) */}
        {formattedCommitteePosts.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-black text-foreground">إعلانات واستبيانات المنصة</h2>
            <CommunityFeedView
              studentPosts={[]}
              committeePosts={formattedCommitteePosts}
              currentUserId={user.id}
              currentUserRole={user.role}
              isStudent={true}
              heartsVisible={heartsVisible}
            />
          </section>
        )}
      </div>
    </StudentShell>
  );
}
