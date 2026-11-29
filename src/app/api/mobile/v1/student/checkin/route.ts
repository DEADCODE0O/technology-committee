import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { stampSeasonId } from "@/lib/progress";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

function extractToken(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  try {
    if (trimmed.includes("/checkin/")) {
      const idx = trimmed.lastIndexOf("/checkin/");
      return trimmed.slice(idx + 9).split(/[?#]/)[0].trim();
    }
    if (trimmed.startsWith("http")) {
      const u = new URL(trimmed);
      const t = u.searchParams.get("token");
      if (t) return t.trim();
      const parts = u.pathname.split("/").filter(Boolean);
      return parts[parts.length - 1] || trimmed;
    }
  } catch {
    // ignore URL parse error
  }
  return trimmed;
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as { token?: string };
    const token = extractToken(body.token || "");
    if (!token) {
      return jsonErr("رمز الـ QR غير صالح أو فارغ", 400);
    }

    const session = await db.session.findUnique({
      where: { qrToken: token },
      include: { activity: true },
    });
    if (!session) {
      return jsonErr("انتهت صلاحية رمز الـ QR أو الرمز غير صحيح — امسح الرمز الظاهر على الشاشة الآن", 404);
    }

    const state = getSessionState(session);
    if (!session.checkinOpen && state === "UPCOMING") {
      return jsonErr("التحضير لهذه الورشة لم يفتح بعد — انتظر فتح التحضير من المشرف", 400);
    }

    let reg = await db.registration.findUnique({
      where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
      include: { attendance: { where: { sessionId: session.id } } },
    });

    if (!reg || reg.status !== "REGISTERED") {
      if (!user.profile) {
        return jsonErr("أنت غير مسجل في هذه الورشة — أكمل بياناتك وسجّل أولًا", 400);
      }
      // Allow walk-in registration if check-in is open and seats allow (or unlimited)
      const registeredCount = await db.registration.count({
        where: { sessionId: session.id, status: "REGISTERED" },
      });
      if (session.seats > 0 && registeredCount >= session.seats) {
        return jsonErr("لست مسجلًا في كشف هذه الورشة والمقاعد مكتملة — راجع المشرف في القاعة", 400);
      }
      if (reg) {
        reg = await db.registration.update({
          where: { id: reg.id },
          data: { status: "REGISTERED", waitlistOrder: null },
          include: { attendance: { where: { sessionId: session.id } } },
        });
      } else {
        reg = await db.registration.create({
          data: {
            sessionId: session.id,
            userId: user.id,
            fullName: user.profile.fullName,
            phone: user.profile.phone,
            email: user.email,
            grade: user.profile.grade,
            section: user.profile.section,
            gender: user.profile.gender,
            studentCode: user.profile.studentCode,
            source: "GATE_ADDED",
            status: "REGISTERED",
          },
          include: { attendance: { where: { sessionId: session.id } } },
        });
      }
    }

    const existing = reg.attendance[0];
    if (existing?.present) {
      return jsonOk({
        alreadyCheckedIn: true,
        sessionTitle: `${session.activity.title} — ${session.title}`,
        pointsEarned: 0,
        message: "تم تسجيل حضورك مسبقًا في هذه الورشة ✅",
      });
    }

    if (existing) {
      await db.attendance.update({
        where: { id: existing.id },
        data: { present: true, status: "PRESENT", method: "QR", markedAt: new Date() },
      });
    } else {
      await db.attendance.create({
        data: {
          registrationId: reg.id,
          sessionId: session.id,
          present: true,
          status: "PRESENT",
          method: "QR",
          markedAt: new Date(),
        },
      });
    }

    let pointsEarned = 0;
    const rule = await db.pointRule.findUnique({ where: { action: "WORKSHOP_ATTENDANCE" } });
    if (rule && rule.active && rule.points > 0) {
      const dup = await db.pointEvent.findFirst({
        where: { userId: user.id, sessionId: session.id, ruleAction: "WORKSHOP_ATTENDANCE" },
      });
      if (!dup) {
        const seasonId = await stampSeasonId();
        await db.pointEvent.create({
          data: {
            userId: user.id,
            points: rule.points,
            reason: `حضور ورشة: ${session.activity.title}`,
            ruleAction: rule.action,
            sessionId: session.id,
            seasonId,
          },
        });
        pointsEarned = rule.points;
      }
    }

    purgeCacheTag("leaderboard");
    purgeCacheTag(`user-${user.id}`);

    return jsonOk({
      alreadyCheckedIn: false,
      sessionTitle: `${session.activity.title} — ${session.title}`,
      pointsEarned,
      message:
        pointsEarned > 0
          ? `تم تسجيل حضورك بنجاح (+${pointsEarned} XP)!`
          : "تم تسجيل حضورك بنجاح!",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تسجيل الحضور", 500);
  }
}
