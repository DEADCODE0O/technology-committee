import { CalendarRange } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { AdminSectionTabs } from "@/components/admin/admin-section-tabs";
import {
  TermPlannerWorkspace,
  type TermWithItems,
} from "@/components/admin/term-planner-workspace";
import { TermBackupVaultCard } from "@/components/admin/term-backup-vault-card";
import {
  parseBlockedRanges,
  parseExcludedWeekdays,
  toIsoDateOnly,
} from "@/lib/terms/planner-utils";

export const dynamic = "force-dynamic";

export default async function AdminTermPlanPage() {
  const admin = await requireAdmin(MODULES.WORKSHOPS);
  const canManage = canUser(admin, MODULES.WORKSHOPS, "manage");

  const terms = await db.academicTerm.findMany({
    orderBy: [{ isActive: "desc" }, { startsAt: "desc" }],
    include: {
      _count: { select: { activities: true } },
      planItems: { orderBy: [{ plannedDate: "asc" }, { order: "asc" }] },
    },
  });

  // جلب حالة التقارير للجلسات المُطلقة من الخطة لتحديث الحالة تلقائيًا
  const sessionIds = terms
    .flatMap((t) => t.planItems.map((i) => i.sessionId))
    .filter((id): id is string => Boolean(id));

  const docs =
    sessionIds.length > 0
      ? await db.sessionDocument.findMany({
          where: { sessionId: { in: sessionIds } },
          select: { sessionId: true, reportStatus: true },
        })
      : [];
  const completedSet = new Set(
    docs.filter((d) => d.reportStatus === "COMPLETED").map((d) => d.sessionId)
  );

  const payload: TermWithItems[] = terms.map((t) => ({
    id: t.id,
    name: t.name,
    academicYear: t.academicYear,
    termNumber: t.termNumber,
    startsAt: toIsoDateOnly(t.startsAt),
    endsAt: t.endsAt ? toIsoDateOnly(t.endsAt) : null,
    weeksCount: t.weeksCount,
    excludedWeekdays: parseExcludedWeekdays(t.excludedWeekdays),
    blockedRanges: parseBlockedRanges(t.blockedRanges),
    isActive: t.isActive,
    archivedAt: t.archivedAt ? t.archivedAt.toISOString() : null,
    activitiesCount: t._count.activities,
    items: t.planItems.map((i) => ({
      id: i.id,
      title: i.title,
      type: i.type,
      weekNumber: i.weekNumber,
      dayOfWeek: i.dayOfWeek,
      plannedDate: toIsoDateOnly(i.plannedDate),
      startTime: i.startTime,
      location: i.location,
      presenter: i.presenter,
      seats: i.seats,
      notes: i.notes,
      status: i.status,
      activityId: i.activityId,
      sessionId: i.sessionId,
      reportCompleted: i.sessionId ? completedSet.has(i.sessionId) : false,
    })),
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <AdminSectionTabs
        tabs={[
          { label: "الأنشطة والورش", href: "/admin/activities", exact: true },
          { label: "خطة الترم والأترام", href: "/admin/plan" },
          { label: "المهام والتكليفات", href: "/admin/tasks" },
        ]}
      />

      <div>
        <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
          <CalendarRange className="h-6 w-6 text-gold" />
          خطة الترم والفصول الدراسية
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          إدارة الأعوام والأترام الدراسية، بناء خطة الأنشطة بالأسابيع والشهور مع الفحص الذكي، طباعة PDF للخطة، وإطلاق الورش بضغطة واحدة
        </p>
      </div>

      <TermPlannerWorkspace terms={payload} canManage={canManage} />

      {/* خزنة الصور المحلية وباك أب الترم الكامل (.zip) */}
      <TermBackupVaultCard
        activeTermId={payload.find((t) => t.isActive)?.id ?? payload[0]?.id ?? null}
        activeTermName={payload.find((t) => t.isActive)?.name ?? payload[0]?.name}
        academicYear={payload.find((t) => t.isActive)?.academicYear ?? payload[0]?.academicYear}
      />
    </div>
  );
}
