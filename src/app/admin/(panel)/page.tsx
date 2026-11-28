import Link from "next/link";
import {
  Users, FolderKanban, Clock, CheckCircle2, Zap, TrendingUp, ArrowLeft,
  CalendarDays, Sparkles, Hourglass, BarChart3, MessagesSquare, ShieldCheck,
  AlertTriangle, Camera,
} from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { getSessionState } from "@/lib/activities";
import { formatCairoDate } from "@/lib/dates";

export const dynamic = "force-dynamic";

// ═══════════════════════════════════════════════════════════════
//  لوحة تحكم الإدارة — نظرة شاملة سريعة
// ═══════════════════════════════════════════════════════════════

export default async function AdminDashboardPage() {
  const admin = await requireAdmin();

  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [
    studentsCount,
    programsCount,
    activeSessions,
    upcomingSessions,
    todayCheckins,
    totalPointsAgg,
    recentAudit,
    upcomingList,
    weeklyRegistrations,
    newStudentsThisWeek,
    pastSessionsForReports,
  ] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.program.count({ where: { status: "ACTIVE" } }),
    db.session.count({ where: { startsAt: { lte: new Date() }, OR: [{ endsAt: { gte: new Date() } }, { endsAt: null }] } }),
    db.session.count({ where: { startsAt: { gte: new Date() } } }),
    db.attendance.count({ where: { present: true, markedAt: { gte: todayStart } } }),
    db.pointEvent.aggregate({ _sum: { points: true } }),
    db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 8 }),
    db.session.findMany({
      where: { startsAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) }, activity: { publish: "PUBLISHED" } },
      orderBy: { startsAt: "asc" },
      take: 5,
      include: {
        activity: { select: { title: true, type: true } },
        registrations: { where: { status: "REGISTERED" }, select: { id: true } },
      },
    }),
    db.registration.count({ where: { createdAt: { gte: weekAgo } } }),
    db.studentProfile.count({ where: { createdAt: { gte: weekAgo } } }),
    db.session.findMany({
      where: {
        startsAt: { lt: new Date() },
        status: { not: "CANCELLED" },
      },
      orderBy: { startsAt: "desc" },
      take: 25,
      include: {
        activity: { select: { title: true, type: true } },
        document: { select: { reportStatus: true } },
      },
    }),
  ]);

  const now = new Date();
  const pendingReportSessions = pastSessionsForReports.filter(
    (s) => getSessionState(s, now) === "COMPLETED" && s.document?.reportStatus !== "COMPLETED"
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* الترحيب */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground">أهلاً بك في مركز التحكم</h1>
          <p className="mt-1 text-sm text-muted-foreground">نظرة سريعة على نبض المنصة وأهم المؤشرات الحيوية</p>
        </div>
        <Link
          href="/admin/activities/new"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-b from-gold-light to-gold px-5 text-sm font-extrabold text-night transition-all hover:shadow-[0_10px_35px_-10px_rgba(34,211,238,0.5)]"
        >
          + نشاط جديد
        </Link>
      </div>

      {/* تنبيه المحاضرات المنتهية بانتظار التقرير (يظهر بعد انتهاء الجلسة فقط) */}
      {pendingReportSessions.length > 0 && (
        <section className="rounded-3xl border border-amber-500/35 bg-amber-500/[0.07] p-4 sm:p-5 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-black text-amber-200 sm:text-base">
                  محاضرات منتهية بانتظار التقرير ({pendingReportSessions.length})
                </h2>
                <p className="text-[11px] text-amber-200/75">
                  اضغط لرفع صور الورشة وتصدير PDF التقرير الرسمي واعتماده مباشرة من الموبايل
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {pendingReportSessions.slice(0, 6).map((s) => (
              <Link
                key={s.id}
                href={`/admin/sessions/${s.id}?tab=documents&sub=report`}
                className="flex items-center justify-between gap-3 rounded-2xl border border-amber-500/25 bg-card/80 px-3.5 py-3 transition hover:border-amber-400/50 hover:bg-amber-500/10"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-foreground sm:text-sm">
                    {s.activity.title}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {s.title} · {formatCairoDate(s.startsAt, { day: "numeric", month: "short" })}
                  </p>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-extrabold text-zinc-950">
                  <Camera className="h-3.5 w-3.5" />
                  إعداد التقرير
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── مركز الوصول السريع والعمليات اليومية (Mobile-First Quick Actions) ── */}
      <section className="rounded-3xl border border-gold/25 bg-gold/[0.03] p-4 sm:p-5 space-y-3 shadow-sm">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-gold" />
            <h2 className="text-sm font-black text-foreground">
              مركز الوصول السريع والعمليات اليومية
            </h2>
          </div>
          <span className="text-[10px] font-bold text-muted-foreground hidden sm:inline">
            تحكم فوري وسلس من الموبايل 📱
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <Link
            href="/admin/activities/new"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-gold/30 bg-card hover:bg-gold/10 transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-gold/15 text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <FolderKanban className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">+ ورشة جديدة</span>
            <span className="text-[9px] text-muted-foreground">إطلاق نشاط</span>
          </Link>

          <Link
            href="/admin/surveys"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-gold/30 bg-card hover:bg-gold/10 transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-gold/15 text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <BarChart3 className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">الاستبيانات 📊</span>
            <span className="text-[9px] text-muted-foreground">استطلاع وقرار</span>
          </Link>

          <Link
            href="/admin/community"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-border bg-card hover:bg-muted transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-muted text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <MessagesSquare className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">المجتمع 📢</span>
            <span className="text-[9px] text-muted-foreground">منشور رسمي</span>
          </Link>

          <Link
            href="/admin/students"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-border bg-card hover:bg-muted transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-muted text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <Users className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">الطلاب 👥</span>
            <span className="text-[9px] text-muted-foreground">كشف ونقاط</span>
          </Link>

          <Link
            href="/admin/analytics"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-border bg-card hover:bg-muted transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-muted text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <TrendingUp className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">الاستخبارات 📈</span>
            <span className="text-[9px] text-muted-foreground">تحليل القرارات</span>
          </Link>

          <Link
            href="/admin/audit"
            className="flex flex-col items-center justify-center p-3 rounded-2xl border border-border bg-card hover:bg-muted transition-all text-center group shadow-xs active:scale-95"
          >
            <div className="h-8.5 w-8.5 rounded-xl bg-muted text-gold flex items-center justify-center mb-1.5 group-hover:scale-110 transition-transform">
              <ShieldCheck className="h-4 w-4" />
            </div>
            <span className="text-xs font-black text-foreground">التدقيق 🛡️</span>
            <span className="text-[9px] text-muted-foreground">سجل الأمان</span>
          </Link>
        </div>
      </section>

      {/* بطاقات الإحصائيات */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard icon={<Users className="h-5 w-5" />} label="إجمالي الطلاب" value={studentsCount} href="/admin/students" />
        <StatCard icon={<Sparkles className="h-5 w-5" />} label="تنفيذات جارية" value={activeSessions} href="/admin/activities" gold />
        <StatCard icon={<Hourglass className="h-5 w-5" />} label="جلسات قادمة" value={upcomingSessions} href="/admin/activities" />
        <StatCard icon={<FolderKanban className="h-5 w-5" />} label="البرامج" value={programsCount} href="/admin/programs" />
        <StatCard icon={<Zap className="h-5 w-5" />} label="حضور اليوم" value={todayCheckins} />
      </div>

      {/* مؤشرات الأسبوع */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <MiniTrend
          icon={<TrendingUp className="h-4 w-4" />}
          label="تسجيلات جديدة هذا الأسبوع"
          value={weeklyRegistrations}
          hint="طلاب حجزوا مقاعد في الورش"
        />
        <MiniTrend
          icon={<Users className="h-4 w-4" />}
          label="طلاب انضموا هذا الأسبوع"
          value={newStudentsThisWeek}
          hint="حسابات جديدة على المنصة"
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* أقرب التنفيذات */}
        <section className="rounded-3xl border border-white/[0.06] bg-surface p-5" aria-labelledby="upcoming-admin">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="upcoming-admin" className="flex items-center gap-2 text-base font-extrabold text-zinc-100">
              <CalendarDays className="h-5 w-5 text-gold/80" />
              أقرب الجلسات
            </h2>
            <Link href="/admin/activities" className="text-xs font-bold text-gold-light hover:text-gold">
              كل الأنشطة ←
            </Link>
          </div>
          {upcomingList.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-gold/15 bg-white/[0.01] px-4 py-8 text-center text-sm text-zinc-500">
              مفيش جلسات مجدولة — ابدأ بإنشاء نشاط وإضافة محاضراته
            </p>
          ) : (
            <ul className="space-y-2.5">
              {upcomingList.map((r) => (
                <li key={r.id}>
                  <Link
                    href={`/admin/sessions/${r.id}`}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 transition-colors hover:border-gold/25"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-zinc-200">{r.activity.title} — {r.title}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {new Intl.DateTimeFormat("ar-EG", { day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true }).format(r.startsAt)}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-[10px] font-extrabold ${
                      r.startsAt <= new Date()
                        ? "border border-gold/30 bg-gold/[0.1] text-gold-light"
                        : "border border-white/10 bg-white/[0.03] text-zinc-400"
                    }`}>
                      {r.startsAt <= new Date() ? "جارٍ" : "قادم"} · {r.registrations.length}/{r.seats}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* آخر العمليات */}
        <section className="rounded-3xl border border-white/[0.06] bg-surface p-5" aria-labelledby="audit-admin">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="audit-admin" className="flex items-center gap-2 text-base font-extrabold text-zinc-100">
              <Clock className="h-5 w-5 text-gold/80" />
              آخر العمليات
            </h2>
            <Link href="/admin/audit" className="text-xs font-bold text-gold-light hover:text-gold">
              السجل الكامل ←
            </Link>
          </div>
          {recentAudit.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-gold/15 bg-white/[0.01] px-4 py-8 text-center text-sm text-zinc-500">
              السجل لسه فاضي — أول عملية هتظهر هنا
            </p>
          ) : (
            <ul className="space-y-2">
              {recentAudit.map((a) => (
                <li key={a.id} className="flex items-start gap-3 rounded-xl bg-white/[0.02] px-3.5 py-2.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-gold/60" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold leading-6 text-zinc-300">{a.summary}</p>
                    <p className="text-[10px] text-zinc-600" dir="auto">
                      {a.actorEmail ?? "النظام"} · {timeAgoAr(a.createdAt)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function StatCard({
  icon, label, value, href, gold,
}: { icon: React.ReactNode; label: string; value: number; href?: string; gold?: boolean }) {
  const inner = (
    <div className={`h-full rounded-3xl border p-5 transition-all ${gold ? "border-gold/25 bg-gold/[0.04]" : "border-white/[0.06] bg-surface"} ${href ? "hover:-translate-y-0.5 hover:border-gold/30" : ""}`}>
      <div className={`flex h-10 w-10 items-center justify-center rounded-xl border ${gold ? "border-gold/30 bg-gold/[0.1] text-gold" : "border-white/10 bg-white/[0.03] text-zinc-300"}`}>
        {icon}
      </div>
      <p className="mt-3 text-2xl font-extrabold text-zinc-50">{value.toLocaleString("ar-EG")}</p>
      <p className="mt-0.5 text-xs font-bold text-zinc-500">{label}</p>
      {href && <p className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-gold/70">التفاصيل <ArrowLeft className="h-3 w-3" /></p>}
    </div>
  );
  return href ? <Link href={href} className="block">{inner}</Link> : inner;
}

function MiniTrend({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: number; hint: string }) {
  return (
    <div className="flex items-center gap-4 rounded-3xl border border-white/[0.06] bg-surface px-5 py-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/25 bg-gold/[0.08] text-gold">{icon}</span>
      <div>
        <p className="text-xl font-extrabold text-zinc-50">{value.toLocaleString("ar-EG")}</p>
        <p className="text-xs font-bold text-zinc-400">{label}</p>
        <p className="text-[10px] text-zinc-600">{hint}</p>
      </div>
    </div>
  );
}

function timeAgoAr(d: Date): string {
  const diff = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diff < 60) return "قبل لحظات";
  if (diff < 3600) return `قبل ${Math.floor(diff / 60)} دقيقة`;
  if (diff < 86400) return `قبل ${Math.floor(diff / 3600)} ساعة`;
  return `قبل ${Math.floor(diff / 86400)} يوم`;
}
