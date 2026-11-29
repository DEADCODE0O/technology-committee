import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { parseLocalDate } from "@/lib/terms/planner-utils";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

function parseJsonSafe<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const terms = await db.academicTerm.findMany({
    orderBy: [{ isActive: "desc" }, { createdAt: "desc" }],
    include: {
      planItems: {
        orderBy: [{ plannedDate: "asc" }, { order: "asc" }],
      },
      _count: { select: { activities: true } },
    },
  });

  return jsonOk({
    terms: terms.map((t) => ({
      id: t.id,
      name: t.name,
      academicYear: t.academicYear,
      termNumber: t.termNumber,
      startsAt: t.startsAt.toISOString(),
      endsAt: t.endsAt?.toISOString() ?? null,
      weeksCount: t.weeksCount,
      excludedWeekdays: parseJsonSafe<number[]>(t.excludedWeekdays, [5]),
      blockedRanges: parseJsonSafe<Array<{ label: string; start: string; end: string }>>(
        t.blockedRanges,
        []
      ),
      isActive: t.isActive,
      activitiesCount: t._count.activities,
      planItems: t.planItems.map((p) => ({
        id: p.id,
        termId: p.termId,
        title: p.title,
        type: p.type,
        weekNumber: p.weekNumber,
        dayOfWeek: p.dayOfWeek,
        plannedDate: p.plannedDate.toISOString().slice(0, 10),
        startTime: p.startTime,
        location: p.location,
        presenter: p.presenter,
        seats: p.seats,
        notes: p.notes,
        status: p.status,
        activityId: p.activityId,
        sessionId: p.sessionId,
      })),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      action?: "create" | "activate";
      termId?: string;
      name?: string;
      academicYear?: string;
      termNumber?: number;
      startsAt?: string;
      weeksCount?: number;
      excludedWeekdays?: number[];
    };

    if (body.action === "activate" && body.termId) {
      await db.$transaction([
        db.academicTerm.updateMany({ where: { isActive: true }, data: { isActive: false } }),
        db.academicTerm.update({ where: { id: body.termId }, data: { isActive: true } }),
      ]);
      return jsonOk({ message: "تم تفعيل الترم بنجاح" });
    }

    const name = (body.name || "").trim();
    if (name.length < 3) return jsonErr("اسم الترم قصير جدًا", 400);
    const startsAt = parseLocalDate((body.startsAt || new Date().toISOString()).slice(0, 10));
    const weeksCount = Math.min(30, Math.max(4, Number(body.weeksCount) || 12));
    const endsAt = new Date(startsAt.getTime() + weeksCount * 7 * 86400 * 1000);

    await db.academicTerm.updateMany({ where: { isActive: true }, data: { isActive: false } });
    const term = await db.academicTerm.create({
      data: {
        name,
        academicYear: (body.academicYear || "2026-2027").trim(),
        termNumber: Number(body.termNumber) || 2,
        startsAt,
        endsAt,
        weeksCount,
        excludedWeekdays: JSON.stringify(body.excludedWeekdays ?? [5]),
        blockedRanges: "[]",
        isActive: true,
      },
    });

    return jsonOk({ termId: term.id, message: "تم إنشاء وتفعيل الترم بنجاح" }, 201);
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر حفظ الترم", 500);
  }
}
