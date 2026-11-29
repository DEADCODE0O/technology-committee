import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { quickCreateWorkshopCore } from "@/lib/automation/operations";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    await db.termPlanItem.delete({ where: { id } });
    return jsonOk({ message: "تم حذف البند من الخطة" });
  } catch {
    return jsonErr("البند غير موجود", 404);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const item = await db.termPlanItem.findUnique({ where: { id } });
    if (!item) return jsonErr("بند الخطة غير موجود", 404);

    const dateYmd = item.plannedDate.toISOString().slice(0, 10);
    const timeHm = /^\d{2}:\d{2}$/.test(item.startTime) ? item.startTime : "12:00";
    const startsAtIso = `${dateYmd}T${timeHm}:00+02:00`;

    const created = await quickCreateWorkshopCore({
      title: item.title,
      type:
        item.type === "COURSE" || item.type === "EVENT" ? item.type : "WORKSHOP",
      startsAt: startsAtIso,
      location: item.location,
      presenter: item.presenter,
      seats: item.seats,
      description: item.notes || `نشاط ضمن خطة الترم: ${item.title}`,
      generateExternalLink: true,
    });

    await db.activity.update({
      where: { id: created.activityId },
      data: { termId: item.termId },
    });

    await db.termPlanItem.update({
      where: { id: item.id },
      data: {
        status: "LAUNCHED",
        activityId: created.activityId,
        sessionId: created.sessionId,
      },
    });

    return jsonOk({
      workshop: created,
      message: "تم إطلاق الورشة وتجهيز رابط التسجيل المستقل بنجاح!",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إطلاق الورشة", 500);
  }
}
