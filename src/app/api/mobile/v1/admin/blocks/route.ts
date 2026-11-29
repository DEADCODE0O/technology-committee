import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/validation";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  try {
    const body = (await req.json()) as {
      action?: "block" | "excuse";
      userId?: string | null;
      phone?: string | null;
      fullName?: string | null;
      reason?: string | null;
      mode?: "BLOCK" | "WAITLIST";
      durationDays?: number | null;
    };

    const phone = body.phone ? normalizePhone(body.phone) : null;
    const userId = body.userId || null;

    if (body.action === "excuse") {
      if (userId) {
        await db.user.update({
          where: { id: userId },
          data: { unexcusedAbsences: 0, attendanceRestricted: false, absenceWarnings: 0 },
        });
      }
      const matchOr: Array<Record<string, unknown>> = [];
      if (userId) matchOr.push({ userId });
      if (phone) matchOr.push({ phone });
      if (matchOr.length > 0) {
        await db.registrationBlock.updateMany({
          where: { active: true, OR: matchOr },
          data: { active: false },
        });
      }
      return jsonOk({ message: "تم قبول العذر وتصفير التقييد بنجاح" });
    }

    if (!userId && (!phone || !/^01[0125]\d{8}$/.test(phone))) {
      return jsonErr("أدخل رقم هاتف مصري صحيح (01xxxxxxxxx) أو اختر طالبًا", 400);
    }

    const mode = body.mode === "WAITLIST" ? "WAITLIST" : "BLOCK";
    const expiresAt =
      body.durationDays && body.durationDays > 0
        ? new Date(Date.now() + body.durationDays * 86400 * 1000)
        : null;

    const matchOr: Array<Record<string, unknown>> = [];
    if (userId) matchOr.push({ userId });
    if (phone) matchOr.push({ phone });
    if (matchOr.length > 0) {
      await db.registrationBlock.updateMany({
        where: { active: true, OR: matchOr },
        data: { active: false },
      });
    }

    const block = await db.registrationBlock.create({
      data: {
        userId,
        phone,
        fullName: (body.fullName || "").trim() || null,
        reason: (body.reason || "").trim() || "تكرار التغيب عن الورش بدون عذر",
        mode,
        expiresAt,
        active: true,
        blockedById: admin.id,
      },
    });

    return jsonOk(
      {
        block: {
          id: block.id,
          mode: block.mode,
          phone: block.phone,
          fullName: block.fullName,
        },
        message: mode === "BLOCK" ? "تم حظر التسجيل بنجاح" : "تم التقييد لقائمة الانتظار بنجاح",
      },
      201
    );
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تنفيذ الإجراء", 500);
  }
}
