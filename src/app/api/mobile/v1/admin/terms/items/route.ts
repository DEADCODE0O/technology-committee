import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import {
  computeDateFromWeekAndDay,
  computeWeekAndDayFromDate,
  parseLocalDate,
} from "@/lib/terms/planner-utils";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  try {
    const body = (await req.json()) as {
      termId: string;
      title: string;
      type?: "WORKSHOP" | "COURSE" | "EVENT";
      weekNumber?: number;
      dayOfWeek?: number;
      plannedDate?: string;
      startTime?: string;
      location?: string;
      presenter?: string;
      seats?: number;
      notes?: string;
    };

    const term = await db.academicTerm.findUnique({ where: { id: body.termId } });
    if (!term) return jsonErr("الترم غير موجود", 404);
    const title = (body.title || "").trim();
    if (title.length < 2) return jsonErr("أدخل اسم النشاط", 400);

    let isoDate = (body.plannedDate || "").slice(0, 10);
    let weekNumber = Number(body.weekNumber) || 1;
    let dayOfWeek = typeof body.dayOfWeek === "number" ? body.dayOfWeek : 2;

    if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
      const calc = computeWeekAndDayFromDate(term.startsAt, isoDate);
      weekNumber = calc.weekNumber;
      dayOfWeek = calc.dayOfWeek;
    } else {
      isoDate = computeDateFromWeekAndDay(term.startsAt, weekNumber, dayOfWeek);
    }

    const item = await db.termPlanItem.create({
      data: {
        termId: term.id,
        title,
        type: body.type === "COURSE" || body.type === "EVENT" ? body.type : "WORKSHOP",
        weekNumber,
        dayOfWeek,
        plannedDate: parseLocalDate(isoDate),
        startTime: body.startTime || "12:00",
        location: (body.location || "").trim() || null,
        presenter: (body.presenter || "").trim() || null,
        seats: Math.max(0, Number(body.seats) || 0),
        notes: (body.notes || "").trim() || null,
        status: "PLANNED",
      },
    });

    return jsonOk({ itemId: item.id, plannedDate: isoDate, weekNumber, dayOfWeek }, 201);
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إضافة البند للخطة", 500);
  }
}
