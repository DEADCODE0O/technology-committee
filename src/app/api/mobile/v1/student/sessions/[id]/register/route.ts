import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { decideRegistration, waitlistAvailable } from "@/lib/activities";
import { findActiveRegistrationBlock } from "@/lib/registration-blocks";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;
  const { id: sessionId } = await context.params;

  if (!user.profile) {
    return jsonErr("يرجى إكمال بيانات ملفك الشخصي (الاسم، الهاتف، الفرقة، الشعبة) أولًا", 400);
  }

  try {
    const session = await db.session.findUnique({
      where: { id: sessionId },
      include: { activity: true },
    });
    if (!session) return jsonErr("الجلسة غير موجودة", 404);
    if (session.activity.publish !== "PUBLISHED") {
      return jsonErr("هذا النشاط غير متاح للتسجيل حاليًا", 400);
    }

    const activeBlock = await findActiveRegistrationBlock({
      userId: user.id,
      phone: user.profile.phone,
    });
    if (activeBlock?.mode === "BLOCK") {
      return jsonErr(
        `تم تقييد التسجيل لهذا الحساب أو رقم الهاتف مؤقتًا${activeBlock.reason ? `: ${activeBlock.reason}` : ""}. تواصل مع الإدارة.`,
        403
      );
    }

    const existing = await db.registration.findUnique({
      where: { sessionId_userId: { sessionId, userId: user.id } },
    });
    if (existing && existing.status !== "CANCELLED") {
      return jsonOk({
        registrationId: existing.id,
        status: existing.status,
        alreadyRegistered: true,
        message: "أنت مسجّل بالفعل في هذه الجلسة",
      });
    }

    const result = await db.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: sessionId },
        data: { updatedAt: new Date() },
      });
      const registeredCount = await tx.registration.count({
        where: { sessionId, status: "REGISTERED" },
      });
      const decision = decideRegistration({
        session,
        registeredCount,
        seats: session.seats,
      });

      let targetStatus: "REGISTERED" | "WAITLISTED" = "REGISTERED";
      let waitlistOrder: number | null = null;

      if (activeBlock?.mode === "WAITLIST" || user.attendanceRestricted) {
        targetStatus = "WAITLISTED";
      } else if (!decision.open) {
        if (
          decision.reason === "FULL" &&
          waitlistAvailable({ session, registeredCount, seats: session.seats })
        ) {
          targetStatus = "WAITLISTED";
        } else {
          throw new Error(decision.message);
        }
      }

      if (targetStatus === "WAITLISTED") {
        const maxWait = await tx.registration.aggregate({
          where: { sessionId, status: "WAITLISTED" },
          _max: { waitlistOrder: true },
        });
        waitlistOrder = (maxWait._max.waitlistOrder ?? 0) + 1;
      }

      if (existing) {
        return tx.registration.update({
          where: { id: existing.id },
          data: {
            status: targetStatus,
            waitlistOrder,
            fullName: user.profile!.fullName,
            phone: user.profile!.phone,
            email: user.email,
            grade: user.profile!.grade,
            section: user.profile!.section,
            gender: user.profile!.gender,
            studentCode: user.profile!.studentCode,
          },
        });
      }

      return tx.registration.create({
        data: {
          sessionId,
          userId: user.id,
          fullName: user.profile!.fullName,
          phone: user.profile!.phone,
          email: user.email,
          grade: user.profile!.grade,
          section: user.profile!.section,
          gender: user.profile!.gender,
          studentCode: user.profile!.studentCode,
          source: "ACCOUNT",
          status: targetStatus,
          waitlistOrder,
        },
      });
    });

    purgeCacheTag("activities");
    purgeCacheTag(`session-${sessionId}`);
    revalidatePath(`/activities/${session.activityId}`);
    revalidatePath(`/sessions/${sessionId}`);

    return jsonOk({
      registrationId: result.id,
      status: result.status,
      waitlistOrder: result.waitlistOrder,
      whatsappUrl:
        result.status === "REGISTERED"
          ? session.whatsappUrl || session.activity.whatsappUrl || null
          : null,
      telegramUrl:
        result.status === "REGISTERED"
          ? session.telegramUrl || session.activity.telegramUrl || null
          : null,
      message:
        result.status === "WAITLISTED"
          ? "تم إضافتك إلى قائمة الانتظار بنجاح"
          : "تم تسجيلك بنجاح في الجلسة!",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إتمام التسجيل", 400);
  }
}
