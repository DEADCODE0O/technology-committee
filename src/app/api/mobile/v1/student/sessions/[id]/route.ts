import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { decideRegistration, getSessionState, sessionDisplayName } from "@/lib/activities";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;
  const { id } = await context.params;

  const s = await db.session.findUnique({
    where: { id },
    include: {
      activity: {
        select: {
          id: true,
          title: true,
          type: true,
          level: true,
          image: true,
          presenter: true,
          description: true,
          whatsappUrl: true,
          telegramUrl: true,
          term: { select: { name: true } },
        },
      },
      _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
      registrations: {
        where: { userId: user.id },
        include: { attendance: { select: { present: true } } },
      },
    },
  });

  if (!s || s.status === "CANCELLED") {
    return jsonErr("المحاضرة / الجلسة غير موجودة", 404);
  }

  const now = new Date();
  const myReg = s.registrations.find((r) => r.status !== "CANCELLED") ?? null;
  const isConfirmed = myReg?.status === "REGISTERED";
  const decision = decideRegistration(
    { session: s, registeredCount: s._count.registrations, seats: s.seats },
    now
  );

  return jsonOk({
    serverTime: now.toISOString(),
    session: {
      id: s.id,
      activityId: s.activity.id,
      activityTitle: s.activity.title,
      activityType: s.activity.type,
      activityLevel: s.activity.level,
      termName: s.activity.term?.name ?? null,
      order: s.order,
      title: s.title,
      label: sessionDisplayName(s, s.activity.type),
      description: s.description || s.activity.description,
      image: s.image || s.activity.image,
      presenter: s.presenter || s.activity.presenter,
      location: s.location,
      startsAt: s.startsAt.toISOString(),
      endsAt: s.endsAt?.toISOString() ?? null,
      registrationOpensAt: s.registrationOpensAt?.toISOString() ?? null,
      registrationClosesAt: s.registrationClosesAt?.toISOString() ?? null,
      registrationOpen: s.registrationOpen,
      seats: s.seats,
      closingMode: s.closingMode,
      registeredCount: s._count.registrations,
      state: getSessionState(s, now),
      checkinOpen: s.checkinOpen,
      canRegister: decision.open,
      decisionReason: decision.reason ?? null,
      registerMessage: decision.open ? null : decision.message,
      myRegistrationId: myReg?.id ?? null,
      myRegistrationStatus: myReg?.status ?? null,
      waitlistOrder: myReg?.waitlistOrder ?? null,
      attended: myReg ? myReg.attendance.some((a) => a.present) : false,
      materialUrl: isConfirmed ? s.materialUrl : null,
      materialLabel: isConfirmed ? s.materialLabel : null,
      onlineUrl: isConfirmed ? s.onlineUrl : null,
      whatsappUrl: isConfirmed ? s.whatsappUrl || s.activity.whatsappUrl : null,
      telegramUrl: isConfirmed ? s.telegramUrl || s.activity.telegramUrl : null,
    },
  });
}
