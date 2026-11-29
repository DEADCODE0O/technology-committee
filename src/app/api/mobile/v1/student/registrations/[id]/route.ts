import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;
  const { id } = await context.params;

  try {
    const reg = await db.registration.findUnique({
      where: { id },
      include: { session: true },
    });
    if (!reg || reg.userId !== user.id) {
      return jsonErr("التسجيل غير موجود", 404);
    }
    if (reg.status === "CANCELLED") {
      return jsonOk({ message: "التسجيل ملغى بالفعل" });
    }
    if (getSessionState(reg.session) !== "UPCOMING") {
      return jsonErr("لا يمكن إلغاء التسجيل بعد بدء الجلسة", 400);
    }

    await db.$transaction(async (tx) => {
      await tx.registration.update({
        where: { id: reg.id },
        data: { status: "CANCELLED", waitlistOrder: null },
      });

      if (reg.status === "REGISTERED") {
        const nextWait = await tx.registration.findFirst({
          where: { sessionId: reg.sessionId, status: "WAITLISTED" },
          orderBy: [{ waitlistOrder: "asc" }, { createdAt: "asc" }],
        });
        if (nextWait) {
          await tx.registration.update({
            where: { id: nextWait.id },
            data: { status: "REGISTERED", waitlistOrder: null },
          });
        }
      }
    });

    purgeCacheTag("activities");
    purgeCacheTag(`session-${reg.sessionId}`);
    revalidatePath(`/activities/${reg.session.activityId}`);

    return jsonOk({ message: "تم إلغاء التسجيل بنجاح" });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إلغاء التسجيل", 500);
  }
}
