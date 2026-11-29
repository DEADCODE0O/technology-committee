import { ShieldAlert } from "lucide-react";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { AdminSectionTabs } from "@/components/admin/admin-section-tabs";
import {
  AbsencesRadarClient,
  type ActiveBlockRow,
  type RadarEntry,
} from "@/components/admin/absences-radar-client";
import { normalizePhone } from "@/lib/validation";

export const dynamic = "force-dynamic";

export default async function AdminAbsencesRadarPage() {
  const admin = await requireAdmin(MODULES.STUDENTS);
  const canManage = canUser(admin, MODULES.STUDENTS, "manage");
  const now = new Date();

  const [regs, blocks] = await Promise.all([
    db.registration.findMany({
      where: { status: "REGISTERED" },
      select: {
        userId: true,
        fullName: true,
        phone: true,
        grade: true,
        session: { select: { startsAt: true, endsAt: true, status: true } },
        attendance: { select: { present: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 2500,
    }),
    db.registrationBlock.findMany({
      where: {
        active: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  ]);

  const blockByUser = new Map<string, (typeof blocks)[number]>();
  const blockByPhone = new Map<string, (typeof blocks)[number]>();
  for (const b of blocks) {
    if (b.userId && !blockByUser.has(b.userId)) blockByUser.set(b.userId, b);
    if (b.phone && !blockByPhone.has(b.phone)) blockByPhone.set(b.phone, b);
  }

  // تجميع سجل الالتزام لكل مشارك (بحساب أو بضيف رقم هاتف)
  const map = new Map<string, RadarEntry>();
  for (const r of regs) {
    const normPhone = r.phone ? normalizePhone(r.phone) : null;
    const key = r.userId ? `u:${r.userId}` : normPhone ? `p:${normPhone}` : `n:${r.fullName}`;
    let entry = map.get(key);
    if (!entry) {
      const matchedBlock =
        (r.userId ? blockByUser.get(r.userId) : undefined) ||
        (normPhone ? blockByPhone.get(normPhone) : undefined);
      entry = {
        key,
        userId: r.userId,
        fullName: r.fullName,
        phone: normPhone,
        grade: r.grade,
        registeredCount: 0,
        attendedCount: 0,
        absentCount: 0,
        unmarkedPastCount: 0,
        commitmentPct: 100,
        isBlocked: Boolean(matchedBlock),
        blockMode: matchedBlock ? (matchedBlock.mode === "WAITLIST" ? "WAITLIST" : "BLOCK") : null,
        blockId: matchedBlock?.id ?? null,
      };
      map.set(key, entry);
    }

    entry.registeredCount += 1;
    const hasPresent = r.attendance.some((a) => a.present);
    const hasAbsent = !hasPresent && r.attendance.some((a) => a.present === false);
    const sessionEnd = r.session.endsAt ?? new Date(r.session.startsAt.getTime() + 2 * 3600 * 1000);
    const isPastSession = r.session.status !== "CANCELLED" && sessionEnd < now;

    if (hasPresent) {
      entry.attendedCount += 1;
    } else if (hasAbsent) {
      entry.absentCount += 1;
    } else if (isPastSession) {
      entry.unmarkedPastCount += 1;
    }
  }

  const entries = Array.from(map.values())
    .map((e) => {
      const decided = e.attendedCount + e.absentCount + e.unmarkedPastCount;
      const commitmentPct = decided > 0 ? Math.round((e.attendedCount / decided) * 100) : 100;
      return { ...e, commitmentPct };
    })
    .sort((a, b) => {
      const missDiff = b.absentCount + b.unmarkedPastCount - (a.absentCount + a.unmarkedPastCount);
      if (missDiff !== 0) return missDiff;
      return a.commitmentPct - b.commitmentPct;
    });

  const activeBlockRows: ActiveBlockRow[] = blocks.map((b) => ({
    id: b.id,
    userId: b.userId,
    phone: b.phone,
    fullName: b.fullName,
    reason: b.reason,
    mode: b.mode,
    expiresAt: b.expiresAt ? b.expiresAt.toISOString() : null,
    createdAt: b.createdAt.toISOString(),
  }));

  const noShowPeopleCount = entries.filter((e) => e.absentCount + e.unmarkedPastCount > 0).length;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <AdminSectionTabs
        tabs={[
          { label: "دليل الطلاب", href: "/admin/students", exact: true },
          { label: "رادار الغياب والحظر", href: "/admin/students/absences" },
          { label: "المواهب", href: "/admin/talents" },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold text-foreground">
            <ShieldAlert className="h-6 w-6 text-rose-600 dark:text-rose-400" />
            رادار المتغيبين والحظر الذكي
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            كشف تلقائي لمن يسجّل في الورش دون حضور (سواء بحساب أو عبر الرابط المستقل) مع حظر فوري برقم الهاتف
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-extrabold">
          <span className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-amber-800 dark:text-amber-200">
            متغيبون: {noShowPeopleCount}
          </span>
          <span className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-rose-700 dark:text-rose-300">
            محظورون: {activeBlockRows.length}
          </span>
        </div>
      </div>

      <AbsencesRadarClient
        entries={entries}
        activeBlocks={activeBlockRows}
        canManage={canManage}
      />
    </div>
  );
}
