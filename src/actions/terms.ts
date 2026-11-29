"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActionUser } from "@/lib/auth";
import { MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { quickCreateWorkshopCore } from "@/lib/automation/operations";
import {
  computeDateFromWeekAndDay,
  parseLocalDate,
  type BlockedDateRange,
} from "@/lib/terms/planner-utils";

function revalidateTerms() {
  purgeCacheTag("activities");
  revalidatePath("/admin/plan");
  revalidatePath("/admin/activities");
  revalidatePath("/activities");
  revalidatePath("/panel");
}

export async function createAcademicTermAction(input: {
  name: string;
  academicYear: string;
  termNumber: number;
  startsAt: string;
  weeksCount?: number;
  excludedWeekdays?: number[];
  blockedRanges?: BlockedDateRange[];
  setActive?: boolean;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");
    const name = (input.name || "").trim();
    if (name.length < 3) return { ok: false, error: "اسم الترم قصير جدًا" };

    const startsAt = parseLocalDate(input.startsAt.slice(0, 10));
    if (isNaN(startsAt.getTime())) return { ok: false, error: "تاريخ بداية الترم غير صالح" };

    const weeksCount = Math.min(30, Math.max(4, Number(input.weeksCount) || 12));
    const endsAt = new Date(startsAt.getTime() + weeksCount * 7 * 86400 * 1000);
    const shouldActivate = input.setActive !== false;

    if (shouldActivate) {
      await db.academicTerm.updateMany({ where: { isActive: true }, data: { isActive: false } });
    }

    const term = await db.academicTerm.create({
      data: {
        name,
        academicYear: (input.academicYear || "2026-2027").trim(),
        termNumber: Number(input.termNumber) || 1,
        startsAt,
        endsAt,
        weeksCount,
        excludedWeekdays: JSON.stringify(input.excludedWeekdays ?? [5]),
        blockedRanges: JSON.stringify(input.blockedRanges ?? []),
        isActive: shouldActivate,
      },
    });

    await logAudit({
      actor: admin,
      action: "TERM_CREATED",
      entity: "ACADEMIC_TERM",
      entityId: term.id,
      summary: `إنشاء فصل دراسي جديد: «${term.name}»`,
    });

    revalidateTerms();
    return { ok: true, id: term.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر إنشاء الترم" };
  }
}

export async function updateAcademicTermSettingsAction(input: {
  termId: string;
  name?: string;
  startsAt?: string;
  weeksCount?: number;
  excludedWeekdays?: number[];
  blockedRanges?: BlockedDateRange[];
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");
    const existing = await db.academicTerm.findUnique({ where: { id: input.termId } });
    if (!existing) return { ok: false, error: "الترم غير موجود" };

    const startsAt = input.startsAt
      ? parseLocalDate(input.startsAt.slice(0, 10))
      : existing.startsAt;
    const weeksCount = input.weeksCount
      ? Math.min(30, Math.max(4, input.weeksCount))
      : existing.weeksCount;
    const endsAt = new Date(startsAt.getTime() + weeksCount * 7 * 86400 * 1000);

    await db.academicTerm.update({
      where: { id: input.termId },
      data: {
        ...(input.name ? { name: input.name.trim() } : {}),
        startsAt,
        endsAt,
        weeksCount,
        ...(input.excludedWeekdays
          ? { excludedWeekdays: JSON.stringify(input.excludedWeekdays) }
          : {}),
        ...(input.blockedRanges
          ? { blockedRanges: JSON.stringify(input.blockedRanges) }
          : {}),
      },
    });

    await logAudit({
      actor: admin,
      action: "TERM_UPDATED",
      entity: "ACADEMIC_TERM",
      entityId: input.termId,
      summary: `تحديث إعدادات الترم «${input.name || existing.name}»`,
    });

    revalidateTerms();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر تحديث إعدادات الترم" };
  }
}

export async function activateAcademicTermAction(
  termId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");
    const term = await db.academicTerm.findUnique({ where: { id: termId } });
    if (!term) return { ok: false, error: "الترم غير موجود" };

    await db.$transaction([
      db.academicTerm.updateMany({ where: { isActive: true }, data: { isActive: false } }),
      db.academicTerm.update({
        where: { id: termId },
        data: { isActive: true, archivedAt: null },
      }),
    ]);

    await logAudit({
      actor: admin,
      action: "TERM_ACTIVATED",
      entity: "ACADEMIC_TERM",
      entityId: termId,
      summary: `تفعيل الفصل الدراسي «${term.name}»`,
    });

    revalidateTerms();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر تفعيل الترم" };
  }
}

export async function closeTermAndArchiveAction(input: {
  termId: string;
  archiveActivities: boolean;
  promoteGrades: boolean;
}): Promise<{ ok: boolean; archivedCount?: number; promotedCount?: number; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");
    const term = await db.academicTerm.findUnique({ where: { id: input.termId } });
    if (!term) return { ok: false, error: "الترم غير موجود" };

    let archivedCount = 0;
    if (input.archiveActivities) {
      const upd = await db.activity.updateMany({
        where: {
          OR: [{ termId: term.id }, { termId: null }],
          publish: "PUBLISHED",
        },
        data: { publish: "ARCHIVED", termId: term.id },
      });
      archivedCount = upd.count;
    }

    let promotedCount = 0;
    if (input.promoteGrades) {
      // ترقية الفرق الدراسية للعام الجديد: ثالثة ← رابعة، ثانية ← ثالثة، أولى ← ثانية
      const r3 = await db.studentProfile.updateMany({
        where: { grade: "THIRD" },
        data: { grade: "FOURTH" },
      });
      const r2 = await db.studentProfile.updateMany({
        where: { grade: "SECOND" },
        data: { grade: "THIRD" },
      });
      const r1 = await db.studentProfile.updateMany({
        where: { grade: "FIRST" },
        data: { grade: "SECOND" },
      });
      promotedCount = r1.count + r2.count + r3.count;
    }

    await db.academicTerm.update({
      where: { id: term.id },
      data: { isActive: false, archivedAt: new Date() },
    });

    await logAudit({
      actor: admin,
      action: "TERM_CLOSED",
      entity: "ACADEMIC_TERM",
      entityId: term.id,
      summary: `إغلاق وأرشفة الترم «${term.name}» (أرشفة ${archivedCount} نشاط، ترقية ${promotedCount} طالب)`,
    });

    revalidateTerms();
    revalidatePath("/admin/students");
    return { ok: true, archivedCount, promotedCount };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر إغلاق الترم" };
  }
}

export async function saveTermPlanItemAction(input: {
  id?: string;
  termId: string;
  title: string;
  type?: string;
  weekNumber: number;
  dayOfWeek: number;
  plannedDate: string;
  startTime?: string;
  location?: string | null;
  presenter?: string | null;
  seats?: number;
  notes?: string | null;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  try {
    await requireActionUser(MODULES.WORKSHOPS, "manage");
    const title = (input.title || "").trim();
    if (title.length < 2) return { ok: false, error: "أدخل عنوان النشاط أو الورشة" };

    const plannedDate = parseLocalDate(input.plannedDate.slice(0, 10));
    if (isNaN(plannedDate.getTime())) return { ok: false, error: "تاريخ غير صالح" };

    const data = {
      termId: input.termId,
      title,
      type: input.type === "COURSE" || input.type === "EVENT" ? input.type : "WORKSHOP",
      weekNumber: Math.max(1, Number(input.weekNumber) || 1),
      dayOfWeek: Math.min(6, Math.max(0, Number(input.dayOfWeek) || 0)),
      plannedDate,
      startTime: (input.startTime || "12:00").trim(),
      location: (input.location || "").trim() || null,
      presenter: (input.presenter || "").trim() || null,
      seats: Math.max(0, Number(input.seats) || 0),
      notes: (input.notes || "").trim() || null,
    };

    const saved = input.id
      ? await db.termPlanItem.update({ where: { id: input.id }, data })
      : await db.termPlanItem.create({ data });

    revalidatePath("/admin/plan");
    return { ok: true, id: saved.id };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر حفظ البند" };
  }
}

export async function deleteTermPlanItemAction(
  itemId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireActionUser(MODULES.WORKSHOPS, "manage");
    await db.termPlanItem.delete({ where: { id: itemId } });
    revalidatePath("/admin/plan");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر حذف البند" };
  }
}

/** ترحيل جميع البنود المخططة في الترم أسبوعًا للأمام أو الخلف بضغطة واحدة */
export async function shiftTermPlanWeeksAction(
  termId: string,
  deltaWeeks: number
): Promise<{ ok: boolean; count?: number; error?: string }> {
  try {
    await requireActionUser(MODULES.WORKSHOPS, "manage");
    const term = await db.academicTerm.findUnique({ where: { id: termId } });
    if (!term) return { ok: false, error: "الترم غير موجود" };

    const items = await db.termPlanItem.findMany({
      where: { termId, status: "PLANNED" },
    });

    for (const item of items) {
      const nextWeek = Math.max(1, item.weekNumber + deltaWeeks);
      const nextIso = computeDateFromWeekAndDay(term.startsAt, nextWeek, item.dayOfWeek);
      await db.termPlanItem.update({
        where: { id: item.id },
        data: {
          weekNumber: nextWeek,
          plannedDate: parseLocalDate(nextIso),
        },
      });
    }

    revalidatePath("/admin/plan");
    return { ok: true, count: items.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر ترحيل الخطة" };
  }
}

/** إطلاق بند من خطة الترم وتحويله فورًا إلى ورشة حقيقية + فورم + رابط مستقل (بصورة اختيارية فقط!) */
export async function launchPlanItemToWorkshopAction(input: {
  itemId: string;
  imageUrl?: string | null;
  startTime?: string;
  seats?: number;
  publish?: "PUBLISHED" | "UNLISTED";
  description?: string;
  generateExternalLink?: boolean;
}): Promise<{
  ok: boolean;
  activityId?: string;
  sessionId?: string;
  externalRegistrationUrl?: string | null;
  error?: string;
}> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");
    const item = await db.termPlanItem.findUnique({ where: { id: input.itemId } });
    if (!item) return { ok: false, error: "البند غير موجود في الخطة" };

    const timeStr = (input.startTime || item.startTime || "12:00").trim();
    const ymd = item.plannedDate.toISOString().slice(0, 10);
    const startsAtIso = `${ymd}T${timeStr.length === 5 ? timeStr : "12:00"}:00+02:00`;

    const created = await quickCreateWorkshopCore({
      title: item.title,
      startsAt: startsAtIso,
      location: item.location,
      presenter: item.presenter,
      seats: input.seats !== undefined ? input.seats : item.seats,
      description: input.description || item.notes || `ورشة عمل: ${item.title}`,
      type:
        item.type === "COURSE" || item.type === "EVENT" ? item.type : "WORKSHOP",
      publish: input.publish === "UNLISTED" ? "UNLISTED" : "PUBLISHED",
      generateExternalLink: input.generateExternalLink !== false,
    });

    // ربط النشاط بالترم وتحديث الصورة إن رُفعت
    await db.activity.update({
      where: { id: created.activityId },
      data: {
        termId: item.termId,
        ...(input.imageUrl ? { image: input.imageUrl } : {}),
      },
    });

    await db.termPlanItem.update({
      where: { id: item.id },
      data: {
        status: "LAUNCHED",
        activityId: created.activityId,
        sessionId: created.sessionId,
      },
    });

    await logAudit({
      actor: admin,
      action: "TERM_PLAN_ITEM_LAUNCHED",
      entity: "TERM_PLAN_ITEM",
      entityId: item.id,
      summary: `إطلاق ورشة من خطة الترم: «${item.title}»`,
    });

    revalidateTerms();
    return {
      ok: true,
      activityId: created.activityId,
      sessionId: created.sessionId,
      externalRegistrationUrl: created.externalRegistrationUrl,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر إطلاق الورشة" };
  }
}
