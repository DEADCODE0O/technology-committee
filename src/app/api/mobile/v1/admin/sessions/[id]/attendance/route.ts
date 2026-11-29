import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { stampSeasonId } from "@/lib/progress";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

async function awardPointsOnce(sessionId: string, userId: string, adminId: string) {
  const rule = await db.pointRule.findUnique({ where: { action: "WORKSHOP_ATTENDANCE" } });
  if (!rule || !rule.active || rule.points <= 0) return;
  const dup = await db.pointEvent.findFirst({
    where: { userId, sessionId, ruleAction: "WORKSHOP_ATTENDANCE" },
  });
  if (dup) return;
  const seasonId = await stampSeasonId();
  await db.pointEvent.create({
    data: {
      userId,
      points: rule.points,
      reason: "حضور ورشة",
      ruleAction: rule.action,
      sessionId,
      seasonId,
      createdById: adminId,
    },
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;
  const { id: sessionId } = await context.params;

  try {
    const body = (await req.json()) as {
      action: "mark" | "markAllPresent" | "markRestAbsent";
      registrationId?: string;
      present?: boolean;
    };

    const session = await db.session.findUnique({
      where: { id: sessionId },
      include: { activity: true },
    });
    if (!session) return jsonErr("الجلسة غير موجودة", 404);

    if (body.action === "mark") {
      if (!body.registrationId || typeof body.present !== "boolean") {
        return jsonErr("بيانات التحضير ناقصة", 400);
      }
      const reg = await db.registration.findUnique({
        where: { id: body.registrationId },
        include: { attendance: { where: { sessionId } } },
      });
      if (!reg || reg.sessionId !== sessionId) return jsonErr("التسجيل غير موجود", 404);

      const existing = reg.attendance[0];
      if (existing) {
        await db.attendance.update({
          where: { id: existing.id },
          data: {
            present: body.present,
            status: body.present ? "PRESENT" : null,
            method: "MANUAL",
            markedById: admin.id,
            markedAt: new Date(),
          },
        });
      } else {
        await db.attendance.create({
          data: {
            registrationId: reg.id,
            sessionId,
            present: body.present,
            status: body.present ? "PRESENT" : null,
            method: "MANUAL",
            markedById: admin.id,
            markedAt: new Date(),
          },
        });
      }

      if (reg.userId && body.present) {
        await awardPointsOnce(sessionId, reg.userId, admin.id);
      }
      purgeCacheTag("leaderboard");
      return jsonOk({ message: body.present ? "تم تسجيل الحضور" : "تم تسجيل الغياب" });
    }

    const regs = await db.registration.findMany({
      where: { sessionId, status: "REGISTERED" },
      include: { attendance: { where: { sessionId } } },
    });

    let affected = 0;

    if (body.action === "markAllPresent") {
      for (const reg of regs) {
        const existing = reg.attendance[0];
        if (existing?.present) continue;
        if (existing) {
          await db.attendance.update({
            where: { id: existing.id },
            data: { present: true, status: "PRESENT", method: "MANUAL", markedById: admin.id, markedAt: new Date() },
          });
        } else {
          await db.attendance.create({
            data: {
              registrationId: reg.id,
              sessionId,
              present: true,
              status: "PRESENT",
              method: "MANUAL",
              markedById: admin.id,
              markedAt: new Date(),
            },
          });
        }
        if (reg.userId) await awardPointsOnce(sessionId, reg.userId, admin.id);
        affected++;
      }
      purgeCacheTag("leaderboard");
      return jsonOk({ affected, message: `تم تحضير ${affected} طالبًا بنجاح` });
    }

    if (body.action === "markRestAbsent") {
      for (const reg of regs) {
        const existing = reg.attendance[0];
        if (existing?.present === true) continue;
        if (existing && existing.present === false) continue;
        if (existing) {
          await db.attendance.update({
            where: { id: existing.id },
            data: { present: false, status: null, method: "MANUAL", markedById: admin.id, markedAt: new Date() },
          });
        } else {
          await db.attendance.create({
            data: {
              registrationId: reg.id,
              sessionId,
              present: false,
              status: null,
              method: "MANUAL",
              markedById: admin.id,
              markedAt: new Date(),
            },
          });
        }
        if (reg.userId) {
          await db.user.update({
            where: { id: reg.userId },
            data: { unexcusedAbsences: { increment: 1 } },
          });
        }
        affected++;
      }
      return jsonOk({
        affected,
        message: `تم تسجيل غياب ${affected} طالبًا (مع الحفاظ على جميع الحاضرين)`,
      });
    }

    return jsonErr("عملية غير مدعومة", 400);
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تحديث الحضور", 500);
  }
}
