import Link from "next/link";
import Image from "next/image";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { SitePageShell } from "@/components/platform/site-page-shell";
import { StudentShell } from "@/components/student/student-shell";
import { getCurrentUser, getUnverifiedSessionUser } from "@/lib/auth";
import { getStudentProgress } from "@/lib/progress";
import { getStudentBadges } from "@/lib/student-badges";
import { Countdown } from "@/components/platform/countdown";
import {
  ACTIVITY_TYPE_LABELS, ACTIVITY_TYPE_ICONS, ACTIVITY_LEVEL_LABELS, ACTIVITY_TYPE_SESSION_WORD,
} from "@/lib/constants";
import { getSessionState, decideRegistration, sessionDisplayName } from "@/lib/activities";
import { resolveImageSrc } from "@/lib/links";
import { SmartImg } from "@/components/platform/smart-img";
import { ChevronRight, MapPin, Users, CalendarDays, Clock, CheckCircle2, BookOpen, Hourglass } from "lucide-react";
import { formatCairoDate } from "@/lib/dates";
import { CommunityLinksCard } from "@/components/platform/community-links-card";
import { ImagePreviewButton } from "@/components/platform/image-preview-button";
import { QuickCancelRegistrationButton } from "@/components/platform/quick-cancel-registration-button";
import { getCachedActivityById } from "@/lib/cache/data-cache";

export const dynamic = "force-dynamic";

function fmtDate(d: Date) {
  return formatCairoDate(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
function fmtTime(d: Date) {
  return formatCairoDate(d, { hour: "numeric", minute: "2-digit", hour12: true });
}

export default async function ActivityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const activity = await getCachedActivityById(id);

  if (!activity || activity.publish !== "PUBLISHED") notFound();

  const typeWord = ACTIVITY_TYPE_LABELS[activity.type] ?? "نشاط";
  const sessionWord = ACTIVITY_TYPE_SESSION_WORD[activity.type] ?? "جلسة";
  const now = new Date();

  // كل جلسة بحالتها وقرار تسجيلها
  const sessions = activity.sessions.map((s) => {
    const state = getSessionState(s, now);
    const registered = s.registeredCount ?? 0;
    const decision = decideRegistration({
      session: {
        registrationOpensAt: s.registrationOpensAt,
        registrationClosesAt: s.registrationClosesAt,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        closingMode: s.closingMode,
        registrationOpen: s.registrationOpen,
      },
      registeredCount: registered,
      seats: s.seats,
    });
    return { ...s, state, registered, decision, label: sessionDisplayName(s, activity.type) };
  });
  const live = sessions.filter((s) => s.state === "ONGOING");
  const upcoming = sessions.filter((s) => s.state === "UPCOMING");
  const past = sessions.filter((s) => s.state === "COMPLETED");

  const imgSrc = resolveImageSrc(activity.image);
  const useNextImage = !!activity.image && activity.image.startsWith("/");
  const totalSeats = sessions.reduce((sum, s) => sum + s.seats, 0);
  const totalRegistered = sessions.reduce((sum, s) => sum + s.registered, 0);

  const user = await getCurrentUser();
  if (!user) {
    const unverified = await getUnverifiedSessionUser();
    if (unverified) {
      redirect(`/register/verify?email=${encodeURIComponent(unverified.email)}&notice=need_verification`);
    }
  }
  const isStudent = !!user && (user.role === "STUDENT" || Boolean(user.profile));

  let shellUser: {
    name: string;
    email: string;
    role?: string;
    avatarUrl?: string | null;
    avatarFrameId?: string | null;
    level?: number;
  } = { name: "", email: "" };
  let unreadCount = 0;
  let unreadMessagesCount = 0;
  let openTaskCount = 0;
  let pendingCount = 0;
  if (isStudent && user) {
    const [progress, badges] = await Promise.all([
      getStudentProgress(user.id),
      getStudentBadges(user),
    ]);
    shellUser = {
      name: user.profile?.fullName ?? user.email,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
      avatarFrameId: user.avatarFrameId,
      level: progress.level,
    };
    unreadCount = badges.unreadCount;
    unreadMessagesCount = badges.unreadMessagesCount;
    openTaskCount = badges.openTaskCount;
    pendingCount = badges.pendingCount;
  }

  const sessionIds = activity.sessions.map((s) => s.id);
  const myRegsInActivity =
    user && sessionIds.length > 0
      ? await db.registration.findMany({
          where: { userId: user.id, sessionId: { in: sessionIds }, status: { not: "CANCELLED" } },
          select: { id: true, sessionId: true, status: true, waitlistOrder: true },
        })
      : [];
  const regBySession = new Map(myRegsInActivity.map((r) => [r.sessionId, r]));
  const isRegisteredForActivity = myRegsInActivity.some((r) => r.status === "REGISTERED");
  const openSessionsCount = sessions.filter((s) => s.state !== "COMPLETED" && s.decision.open).length;

  const detailContent = (
    <>
      {/* مسار التنقل */}
      <nav className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground" aria-label="مسار التنقل">
        <Link href="/activities" className="hover:text-gold-deep dark:hover:text-gold-light">الورش والأنشطة</Link>
        <ChevronRight className="h-3 w-3" />
        <span className="font-bold text-gold-deep dark:text-gold-light">{activity.title}</span>
      </nav>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
        <article className="min-w-0">
          {/* الصورة — المرفوعة أو من الرابط (درايف/خارجي) عبر المحوّل — بنسبة 16:9 كاملة */}
          <div className="relative aspect-video overflow-hidden rounded-3xl border border-white/[0.07] bg-black/40">
            {useNextImage ? (
              <Image src={activity.image!} alt={activity.title} fill priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover object-center" />
            ) : imgSrc ? (
              <SmartImg src={imgSrc} alt={activity.title} className="h-full w-full object-cover object-center" />
            ) : (
              <Image src="/images/hero-bg.webp" alt={activity.title} fill priority sizes="(max-width: 1024px) 100vw, 60vw" className="object-cover object-center" />
            )}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

            {/* زر فحص وتكبير وتحميل البوستر بدقته الأصلية الكاملة */}
            {activity.image && (
              <div className="absolute top-4 end-4 z-10">
                <ImagePreviewButton
                  src={activity.image}
                  alt={activity.title}
                  title={`بوستر ${typeWord}: ${activity.title}`}
                  label="عرض البوستر كاملًا"
                />
              </div>
            )}

            <div className="pointer-events-none absolute bottom-5 start-5 end-5">
              <p className="mb-1 text-xs font-bold text-gold-light">
                {ACTIVITY_TYPE_ICONS[activity.type]} {typeWord}
                {activity.level ? ` · ${ACTIVITY_LEVEL_LABELS[activity.level]}` : ""}
              </p>
              <h1 className="text-2xl font-extrabold leading-relaxed text-white sm:text-3xl">{activity.title}</h1>
            </div>
          </div>

          {/* مجتمعات واتساب وتليجرام للنشاط */}
          {(activity.whatsappUrl || activity.telegramUrl) && (
            <div className="mt-6">
              <CommunityLinksCard
                whatsappUrl={activity.whatsappUrl}
                telegramUrl={activity.telegramUrl}
                isRegistered={isRegisteredForActivity || (!!user && (user.role === "SUPER_ADMIN" || user.role === "ADMIN"))}
                itemTitle={activity.title}
                type={typeWord}
              />
            </div>
          )}

          {/* الوصف */}
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-sm">
            <h2 className="mb-3 text-base font-extrabold text-gold-deep dark:text-gold-light">عن {typeWord === "كورس" ? "الكورس" : typeWord === "فعالية" ? "الفعالية" : "الورشة"}</h2>
            <p className="whitespace-pre-line text-sm leading-8 text-foreground/90 dark:text-zinc-200">{activity.description}</p>
            {activity.presenter && (
              <p className="mt-4 border-t border-border pt-4 text-sm font-bold text-foreground">
                المقدم: <span className="text-gold-deep dark:text-gold-light">{activity.presenter}</span>
              </p>
            )}
          </section>

          {/* ── جدول المحاضرات والمواعيد المنسّق ── */}
          <section className="mt-6 rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-sm">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-gold/30 bg-gold/[0.1] text-gold-deep dark:text-gold-light">
                  <BookOpen className="h-5 w-5" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-foreground">
                    {activity.type === "COURSE"
                      ? `محتوى الكورس والمحاضرات (${sessions.length})`
                      : sessions.length > 1
                      ? `مواعيد وجلسات ${typeWord === "فعالية" ? "الفعالية" : "الورشة"} (${sessions.length})`
                      : "موعد الإقامة والتسجيل"}
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    {activity.type === "COURSE"
                      ? "سجّل في كل محاضرة بضغطة واحدة أو ألغِ حجزك في أي وقت قبل الموعد"
                      : "اضغط على الموعد للتسجيل أو إدارة حجزك"}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                {myRegsInActivity.length > 0 && (
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-emerald-700 dark:text-emerald-300">
                    ✓ مسجّل في {myRegsInActivity.length}
                  </span>
                )}
                {openSessionsCount > 0 && (
                  <span className="rounded-full border border-gold/30 bg-gold/[0.08] px-2.5 py-1 text-gold-deep dark:text-gold-light">
                    {openSessionsCount} متاحة للتسجيل
                  </span>
                )}
              </div>
            </div>

            {sessions.length === 0 && (
              <div className="rounded-2xl border border-dashed border-border bg-muted/25 p-8 text-center">
                <p className="text-sm font-bold text-foreground">{activity.teaser ?? "لم يُعلن الموعد بعد"}</p>
                <p className="mt-1 text-xs text-muted-foreground">تابعنا — أول ما يُفتح التسجيل هتلاقيه هنا</p>
              </div>
            )}

            {[
              { list: live, title: "🔥 جارية الآن" },
              { list: upcoming, title: activity.type === "COURSE" ? "📅 المحاضرات القادمة" : "📅 المواعيد القادمة" },
              { list: past, title: "📚 انتهت" },
            ].map(({ list, title }) =>
              list.length > 0 ? (
                <div key={title} className="mb-5 last:mb-0">
                  <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wide text-muted-foreground">{title}</h3>
                  <div className="space-y-3">
                    {list.map((s) => {
                      const myReg = regBySession.get(s.id);
                      const isUnlimited = s.seats <= 0 || s.closingMode === "OPEN_UNLIMITED" || s.closingMode === "BY_DATE";
                      const regOpensAt = s.registrationOpensAt ? new Date(s.registrationOpensAt) : null;
                      const regClosesAt = s.registrationClosesAt ? new Date(s.registrationClosesAt) : null;
                      const nowMs = now.getTime();
                      const indexNum = String(s.order).padStart(2, "0");

                      return (
                        <div
                          key={s.id}
                          className={`rounded-2xl border p-4 transition-all ${
                            myReg?.status === "REGISTERED"
                              ? "border-emerald-500/40 bg-emerald-500/[0.04]"
                              : myReg?.status === "WAITLISTED"
                              ? "border-amber-500/40 bg-amber-500/[0.04]"
                              : s.state === "COMPLETED"
                              ? "border-border/70 bg-muted/25 opacity-85"
                              : "border-border bg-background/60 hover:border-gold/35"
                          }`}
                        >
                          <div className="flex items-start gap-3.5">
                            {/* رقم المحاضرة / الجلسة */}
                            <div
                              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border text-sm font-black ${
                                myReg?.status === "REGISTERED"
                                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : s.state === "COMPLETED"
                                  ? "border-border bg-muted text-muted-foreground"
                                  : "border-gold/35 bg-gold/[0.1] text-gold-deep dark:text-gold-light"
                              }`}
                            >
                              {myReg?.status === "REGISTERED" ? <CheckCircle2 className="h-5 w-5" /> : indexNum}
                            </div>

                            {/* تفاصيل المحاضرة */}
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <Link
                                  href={`/sessions/${s.id}`}
                                  className="text-sm sm:text-base font-extrabold text-foreground hover:text-gold-deep dark:hover:text-gold-light"
                                >
                                  {s.label}
                                </Link>

                                {myReg?.status === "REGISTERED" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-black text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    مسجّل ✓
                                  </span>
                                ) : myReg?.status === "WAITLISTED" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-black text-amber-700 dark:text-amber-300">
                                    <Hourglass className="h-3.5 w-3.5" />
                                    قائمة الانتظار{myReg.waitlistOrder ? ` #${myReg.waitlistOrder}` : ""}
                                  </span>
                                ) : null}
                              </div>

                              {s.description && (
                                <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                  {s.description}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-[11px] font-medium text-muted-foreground">
                                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5 text-gold" /> {fmtDate(s.startsAt)}</span>
                                <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-gold" /> {fmtTime(s.startsAt)}</span>
                                {s.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5 text-gold" /> {s.location}</span>}
                                <span className="inline-flex items-center gap-1">
                                  <Users className="h-3.5 w-3.5 text-gold" />
                                  {isUnlimited ? `${s.registered} مسجلاً (مفتوح ∞)` : `${s.registered} / ${s.seats} مقعد`}
                                </span>
                              </div>

                              {/* شريط الحالة + أزرار الإجراء (حجز / تفاصيل / إلغاء) */}
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
                                <div className="flex flex-wrap items-center gap-2">
                                  {s.state !== "COMPLETED" && (
                                    s.decision.reason === "NOT_YET_OPEN" && regOpensAt && regOpensAt.getTime() > nowMs ? (
                                      <Countdown to={regOpensAt.toISOString()} prefix="يُفتح بعد" tone="gold" variant="pill" />
                                    ) : s.decision.open ? (
                                      regClosesAt && regClosesAt.getTime() > nowMs ? (
                                        <Countdown to={regClosesAt.toISOString()} prefix="يقفل بعد" tone="success" autoUrgent={true} variant="pill" />
                                      ) : (
                                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                          التسجيل مفتوح
                                        </span>
                                      )
                                    ) : s.decision.reason === "FULL" ? (
                                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/10 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-700 dark:text-rose-300">
                                        مكتمل — قائمة انتظار
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-muted border border-border px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                                        {s.decision.message}
                                      </span>
                                    )
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {myReg && s.state !== "COMPLETED" ? (
                                    <>
                                      <Link
                                        href={`/sessions/${s.id}`}
                                        className="inline-flex h-8 items-center rounded-xl border border-border bg-card px-3 text-[11px] font-extrabold text-foreground hover:border-gold/40"
                                      >
                                        التفاصيل
                                      </Link>
                                      <QuickCancelRegistrationButton registrationId={myReg.id} />
                                    </>
                                  ) : (
                                    <Link
                                      href={`/sessions/${s.id}`}
                                      className={`inline-flex h-9 items-center rounded-xl px-4 text-xs font-black transition-all ${
                                        s.state === "COMPLETED"
                                          ? "border border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                                          : s.decision.open
                                          ? "bg-gradient-to-b from-emerald-500 to-emerald-600 text-white shadow-sm hover:brightness-105"
                                          : s.decision.reason === "FULL"
                                          ? "border border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                                          : "border border-gold/40 bg-gold/[0.1] text-gold-deep dark:text-gold-light hover:bg-gold/[0.18]"
                                      }`}
                                    >
                                      {s.state === "COMPLETED"
                                        ? "عرض التفاصيل"
                                        : s.decision.open
                                        ? "احجز مقعدك ←"
                                        : s.decision.reason === "FULL"
                                        ? "قائمة الانتظار"
                                        : "التفاصيل"}
                                    </Link>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null
            )}
          </section>
        </article>

        {/* ── الجانبي ── */}
        <aside className="min-w-0 space-y-4 lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-3xl border border-border bg-card p-5 shadow-sm">
            <p className="text-xs font-bold text-muted-foreground">النوع</p>
            <p className="mt-1 text-sm font-extrabold text-foreground">{ACTIVITY_TYPE_ICONS[activity.type]} {typeWord}</p>
            {activity.level && (
              <>
                <p className="mt-3 text-xs font-bold text-muted-foreground">المستوى</p>
                <p className="mt-1 text-sm font-extrabold text-foreground">{ACTIVITY_LEVEL_LABELS[activity.level]}</p>
              </>
            )}
            <p className="mt-3 text-xs font-bold text-muted-foreground">{activity.type === "COURSE" ? "عدد المحاضرات" : "عدد المواعيد"}</p>
            <p className="mt-1 text-sm font-extrabold text-foreground">{sessions.length}</p>
            {sessions.length > 0 && (
              <>
                <p className="mt-3 text-xs font-bold text-muted-foreground">إجمالي التسجيلات</p>
                <p className="mt-1 text-sm font-extrabold text-foreground">
                  {totalSeats > 0 ? `${totalRegistered} / ${totalSeats} مقعد` : `${totalRegistered} مسجلاً (مقاعد مفتوحة)`}
                </p>
              </>
            )}
          </div>

          {upcoming[0] && (() => {
            const firstReg = regBySession.get(upcoming[0].id);
            return (
              <Link href={`/sessions/${upcoming[0].id}`}
                className={`block rounded-3xl border p-5 transition-all ${
                  firstReg
                    ? "border-emerald-500/40 bg-emerald-500/[0.06] hover:border-emerald-500/60"
                    : "border-emerald-300/80 dark:border-gold/35 bg-gradient-to-b from-emerald-50 via-white to-white dark:from-gold/[0.1] dark:via-surface dark:to-surface shadow-[0_12px_32px_-14px_rgba(5,120,85,0.25)] dark:shadow-none hover:border-emerald-400 dark:hover:border-gold/60"
                }`}>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-gold/20 px-2.5 py-0.5 text-[10px] font-black text-emerald-700 dark:text-gold-light">
                  {firstReg ? "✓ أنت مسجّل في أقرب موعد" : `⭐ أقرب ${sessionWord === "محاضرة" ? "محاضرة" : "موعد"}`}
                </span>
                <p className="mt-2 text-base font-black text-foreground">{upcoming[0].label}</p>
                <div className="mt-3">
                  {(() => {
                    const upOpensAt = upcoming[0].registrationOpensAt ? new Date(upcoming[0].registrationOpensAt) : null;
                    const upClosesAt = upcoming[0].registrationClosesAt ? new Date(upcoming[0].registrationClosesAt) : null;
                    const nowMs = now.getTime();

                    if (upcoming[0].decision.reason === "NOT_YET_OPEN" && upOpensAt && upOpensAt.getTime() > nowMs) {
                      return <Countdown to={upOpensAt.toISOString()} prefix="التسجيل يُفتح بعد" tone="gold" variant="pill" />;
                    }
                    if (upClosesAt && upClosesAt.getTime() > nowMs) {
                      return <Countdown to={upClosesAt.toISOString()} prefix="يقفل بعد" tone="success" autoUrgent={true} variant="pill" />;
                    }
                    return (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/30 px-3 py-1 text-xs font-black text-emerald-700 dark:text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        التسجيل متاح الآن
                      </span>
                    );
                  })()}
                </div>
                <p className="mt-4 inline-flex items-center gap-1 text-xs font-black text-emerald-700 dark:text-gold-light">
                  {firstReg ? "إدارة تسجيلك أو الإلغاء ←" : "احجز مقعدك الآن ←"}
                </p>
              </Link>
            );
          })()}
        </aside>
      </div>
    </>
  );

  if (isStudent) {
    return (
      <StudentShell
        user={shellUser}
        active="activities"
        unreadCount={unreadCount}
        unreadMessagesCount={unreadMessagesCount}
        openTaskCount={openTaskCount}
        pendingCount={pendingCount}
      >
        {detailContent}
      </StudentShell>
    );
  }

  return (
    <SitePageShell title={`${typeWord} — ${activity.title}`}>
      {detailContent}
    </SitePageShell>
  );
}
