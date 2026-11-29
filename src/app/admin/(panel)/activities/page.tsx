import Link from "next/link";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { ACTIVITY_TYPE_ICONS, ACTIVITY_TYPE_LABELS, ACTIVITY_PUBLISH_LABELS, ACTIVITY_LEVEL_LABELS } from "@/lib/constants";
import { getSessionState } from "@/lib/activities";
import { formatCairoDate } from "@/lib/dates";
import { AdminSectionTabs } from "@/components/admin/admin-section-tabs";
import { QuickWorkshopLauncher } from "@/components/admin/quick-workshop-launcher";

export const dynamic = "force-dynamic";

export default async function AdminActivitiesPage({
  searchParams,
}: {
  searchParams?: Promise<{ type?: string }> | { type?: string };
}) {
  const user = await requireAdmin();
  const canManage = canUser(user, MODULES.WORKSHOPS, "manage");
  const sp = (searchParams ? await Promise.resolve(searchParams) : {}) || {};

  const activities = await db.activity.findMany({
    where:
      sp.type === "DRAFT"
        ? { publish: "DRAFT" }
        : sp.type
        ? { type: sp.type }
        : {},
    include: {
      sessions: {
        orderBy: { startsAt: "asc" },
        include: {
          registrations: { where: { status: "REGISTERED" }, select: { id: true } },
          document: { select: { reportStatus: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  const now = new Date();
  const TABS = [
    { key: "", label: "الكل" },
    { key: "WORKSHOP", label: "🛠️ الورش" },
    { key: "COURSE", label: "🎓 الكورسات" },
    { key: "EVENT", label: "🎪 الفعاليات" },
    { key: "DRAFT", label: "✏️ المسودات" },
  ];
  const qs = (t: string) => (t ? `/admin/activities?type=${encodeURIComponent(t)}` : "/admin/activities");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <AdminSectionTabs
        tabs={[
          { label: "الأنشطة والورش", href: "/admin/activities", exact: true },
          { label: "خطة الترم والأترام", href: "/admin/plan" },
          { label: "المهام والتكليفات", href: "/admin/tasks" },
        ]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-foreground">الأنشطة والورش</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            إدارة الورش والكورسات ومحاضراتها وتصدير كشوف الشُّعب وتقارير الورش
          </p>
        </div>
        {canManage && (
          <Link href="/admin/activities/new"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-4 text-xs font-extrabold text-foreground transition hover:border-gold/40">
            + نموذج مفصّل
          </Link>
        )}
      </div>

      {/* إطلاق ورشة سريعة في خطوة واحدة */}
      {canManage && <QuickWorkshopLauncher />}

      {/* فلاتر — صف أفقي سلس على الموبايل */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {TABS.map((t) => (
          <Link key={t.key} href={qs(t.key)}
            className={`inline-flex h-9 shrink-0 whitespace-nowrap items-center rounded-xl px-4 text-xs font-extrabold transition-colors ${
              (sp.type ?? "") === t.key
                ? "border border-gold/40 bg-gold/[0.12] text-gold-deep dark:text-gold-light"
                : "border border-border bg-muted/35 text-muted-foreground hover:text-foreground/90"
            }`}>
            {t.label}
          </Link>
        ))}
      </div>

      {activities.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-gold/15 bg-muted/35 px-4 py-14 text-center">
          <p className="text-sm font-bold text-foreground/80">لا توجد أنشطة في هذا التصنيف</p>
          {canManage && <p className="mt-1 text-xs text-muted-foreground">ابدأ بإنشاء النشاط ثم أضف محاضراته أو مواعيده بنوافذ تسجيلها</p>}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {activities.map((a) => {
            const totalRegs = a.sessions.reduce((s, x) => s + x.registrations.length, 0);
            const sortedSessions = [...a.sessions].sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
            const nextSession = sortedSessions.find((x) => getSessionState(x, now) !== "COMPLETED");
            const focusSession = nextSession ?? sortedSessions[sortedSessions.length - 1] ?? null;
            const sessionLabel = a.type === "COURSE" ? (a.sessions.length === 1 ? "محاضرة" : "محاضرات") : (a.sessions.length === 1 ? "موعد" : "مواعيد");
            const pendingReportsCount = a.sessions.filter(
              (x) =>
                x.status !== "CANCELLED" &&
                getSessionState(x, now) === "COMPLETED" &&
                x.document?.reportStatus !== "COMPLETED"
            ).length;
            return (
              <li
                key={a.id}
                className="flex flex-col justify-between gap-4 rounded-3xl border border-border bg-card p-4 sm:p-5 shadow-2xs transition-colors hover:border-gold/30"
              >
                <div className="min-w-0 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-gold/20 bg-gold/[0.08] text-lg">
                        {ACTIVITY_TYPE_ICONS[a.type]}
                      </span>
                      <Link
                        href={`/admin/activities/${a.id}`}
                        className="truncate text-[15px] font-extrabold text-foreground hover:text-gold-deep dark:hover:text-gold-light"
                      >
                        {a.title}
                      </Link>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      a.publish === "PUBLISHED" ? "border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : a.publish === "UNLISTED" ? "border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300"
                      : "border border-border bg-muted/50 text-muted-foreground"
                    }`}>
                      {ACTIVITY_PUBLISH_LABELS[a.publish]?.split(" — ")[0] ?? a.publish}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {pendingReportsCount > 0 && (
                      <Link
                        href={focusSession ? `/admin/sessions/${focusSession.id}?tab=documents` : `/admin/activities/${a.id}`}
                        className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:text-amber-200 hover:bg-amber-500/25"
                      >
                        ⚠️ {pendingReportsCount} بانتظار التقرير
                      </Link>
                    )}
                    {a.level && (
                      <span className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-[10px] font-bold text-muted-foreground">
                        {ACTIVITY_LEVEL_LABELS[a.level]}
                      </span>
                    )}
                  </div>

                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">{a.teaser ?? a.description}</p>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-border/70 bg-muted/30 px-3 py-2 text-[11px] font-bold text-muted-foreground">
                    <span>{a.sessions.length} {sessionLabel}</span>
                    <span>·</span>
                    <span>{totalRegs} تسجيلًا</span>
                    {nextSession && (
                      <>
                        <span>·</span>
                        <span className="text-gold-deep dark:text-gold-light">
                          {formatCairoDate(nextSession.startsAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 border-t border-border/60 pt-3">
                  <Link
                    href={`/admin/activities/${a.id}`}
                    className="inline-flex h-10 items-center justify-center rounded-xl border border-gold/35 bg-gold/[0.1] px-3 text-xs font-extrabold text-gold-deep dark:text-gold-light transition-colors hover:bg-gold/[0.18]"
                  >
                    إدارة الجلسات
                  </Link>
                  {focusSession ? (
                    <Link
                      href={`/admin/sessions/${focusSession.id}?tab=documents`}
                      className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-muted/40 px-3 text-xs font-extrabold text-foreground transition-colors hover:border-amber-500/40 hover:bg-amber-500/10"
                    >
                      PDF الشُّعب والتقرير
                    </Link>
                  ) : (
                    <Link
                      href={`/admin/activities/${a.id}?tab=edit`}
                      className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-muted/40 px-3 text-xs font-extrabold text-muted-foreground transition-colors hover:text-foreground"
                    >
                      تعديل التفاصيل
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
