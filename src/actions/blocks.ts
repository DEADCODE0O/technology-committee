"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActionUser } from "@/lib/auth";
import { MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import { normalizePhone } from "@/lib/validation";

export async function createRegistrationBlockAction(input: {
  userId?: string | null;
  phone?: string | null;
  fullName?: string | null;
  reason?: string | null;
  mode?: "BLOCK" | "WAITLIST";
  durationDays?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.STUDENTS, "manage");
    const phone = input.phone ? normalizePhone(input.phone) : null;
    const userId = input.userId || null;

    if (!userId && (!phone || !/^01[0125]\d{8}$/.test(phone))) {
      return { ok: false, error: "أدخل رقم هاتف مصري صحيح (01xxxxxxxxx) أو اختر طالبًا" };
    }

    const mode = input.mode === "WAITLIST" ? "WAITLIST" : "BLOCK";
    const expiresAt =
      input.durationDays && input.durationDays > 0
        ? new Date(Date.now() + input.durationDays * 86400 * 1000)
        : null;

    // إلغاء أي حظر قديم لنفس الشخص قبل إنشاء الجديد لمنع التكرار
    const matchOr: Array<Record<string, unknown>> = [];
    if (userId) matchOr.push({ userId });
    if (phone) matchOr.push({ phone });
    if (matchOr.length > 0) {
      await db.registrationBlock.updateMany({
        where: { active: true, OR: matchOr },
        data: { active: false },
      });
    }

    const created = await db.registrationBlock.create({
      data: {
        userId,
        phone: phone || null,
        fullName: (input.fullName || "").trim() || null,
        reason: (input.reason || "").trim() || "تكرار التغيب عن الورش بدون عذر",
        mode,
        expiresAt,
        active: true,
        blockedById: admin.id,
      },
    });

    await logAudit({
      actor: admin,
      action: mode === "BLOCK" ? "REGISTRATION_BLOCKED" : "REGISTRATION_WAITLISTED",
      entity: "REGISTRATION_BLOCK",
      entityId: created.id,
      summary: `${mode === "BLOCK" ? "حظر تسجيل" : "تقييد لقائمة الانتظار"}: ${created.fullName || created.phone || created.userId}`,
    });

    revalidatePath("/admin/students/absences");
    revalidatePath("/admin/students");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر حفظ التقييد" };
  }
}

export async function removeRegistrationBlockAction(
  blockId: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.STUDENTS, "manage");
    const block = await db.registrationBlock.update({
      where: { id: blockId },
      data: { active: false },
    });
    await logAudit({
      actor: admin,
      action: "REGISTRATION_UNBLOCKED",
      entity: "REGISTRATION_BLOCK",
      entityId: blockId,
      summary: `فك حظر/تقييد التسجيل: ${block.fullName || block.phone || block.userId}`,
    });
    revalidatePath("/admin/students/absences");
    revalidatePath("/admin/students");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر فك الحظر" };
  }
}

export async function excuseStudentAbsencesAction(input: {
  userId?: string | null;
  phone?: string | null;
  reason?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.ATTENDANCE, "manage");
    const phone = input.phone ? normalizePhone(input.phone) : null;

    if (input.userId) {
      await db.user.update({
        where: { id: input.userId },
        data: { unexcusedAbsences: 0, attendanceRestricted: false, absenceWarnings: 0 },
      });
    }

    const matchOr: Array<Record<string, unknown>> = [];
    if (input.userId) matchOr.push({ userId: input.userId });
    if (phone) matchOr.push({ phone });
    if (matchOr.length > 0) {
      await db.registrationBlock.updateMany({
        where: { active: true, OR: matchOr },
        data: { active: false },
      });
    }

    await logAudit({
      actor: admin,
      action: "ABSENCES_EXCUSED",
      entity: "USER",
      entityId: input.userId || phone || "guest",
      summary: `قبول عذر ورفع الغياب/الحظر عن ${input.userId || phone}${input.reason ? ` (${input.reason})` : ""}`,
    });

    revalidatePath("/admin/students/absences");
    revalidatePath("/admin/students");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر رفع الغياب" };
  }
}
