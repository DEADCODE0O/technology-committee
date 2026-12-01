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

  const activity = await db.activity.findUnique({
    where: { id },
    include: {
      term: { select: { id: true, name: true } },
      program: { select: { id: true, name: true, icon: true } },
      sessions: {
        orderBy: [{ order: "asc" }, { startsAt: "asc" }],
        include: {
          _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
          registrations: {
            where: { userId: user.id },
            include: { attendance: { select: { present: true } } },
          },
        },
      },
    },
  });

  if (!activity || activity.publish !== "PUBLISHED") {
    return jsonErr("النشاط غير موجود أو غير منشور", 404);
  }

  const now = new Date();
  const activeSessions = activity.sessions.filter((s) => s.status !== "CANCELLED");
  const hasAnyConfirmed = activeSessions.some((s) =>
    s.registrations.some((r) => r.status === "REGISTERED")
  );

  return jsonOk({
    serverTime: now.toISOString(),
    activity: {
      id: activity.id,
      title: activity.title,
      teaser: activity.teaser,
      type: activity.type,
      level: activity.level,
      description: activity.description,
      presenter: activity.presenter,
      image: activity.image,
      termName: activity.term?.name ?? null,
      programName: activity.program?.name ?? null,
      programIcon: activity.program?.icon ?? null,
      whatsappUrl: hasAnyConfirmed ? activity.whatsappUrl : null,
      telegramUrl: hasAnyConfirmed ? activity.telegramUrl : null,
      sessions: activeSessions.map((s) => {
        const myReg = s.registrations.find((r) => r.status !== "CANCELLED") ?? null;
        const decision = decideRegistration(
          { session: s, registeredCount: s._count.registrations, seats: s.seats },
          now
        );
        const isConfirmed = myReg?.status === "REGISTERED";
        return {
          id: s.id,
          order: s.order,
          title: s.title,
          label: sessionDisplayName(s, activity.type),
          description: s.description,
          image: s.image,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt?.toISOString() ?? null,
          registrationOpensAt: s.registrationOpensAt?.toISOString() ?? null,
          registrationClosesAt: s.registrationClosesAt?.toISOString() ?? null,
          registrationOpen: s.registrationOpen,
          location: s.location,
          presenter: s.presenter || activity.presenter,
          materialUrl: isConfirmed ? s.materialUrl : null,
          materialLabel: isConfirmed ? s.materialLabel : null,
          onlineUrl: isConfirmed ? s.onlineUrl : null,
          whatsappUrl: isConfirmed ? s.whatsappUrl || activity.whatsappUrl : null,
          telegramUrl: isConfirmed ? s.telegramUrl || activity.telegramUrl : null,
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
        };
      }),
    },
  });
}
