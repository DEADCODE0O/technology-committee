import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { decideRegistration, getSessionState } from "@/lib/activities";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const typeFilter = req.nextUrl.searchParams.get("type") || undefined;
  const now = new Date();

  const [activities, myRegs] = await Promise.all([
    db.activity.findMany({
      where: {
        publish: "PUBLISHED",
        ...(typeFilter && typeFilter !== "ALL" ? { type: typeFilter } : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        term: { select: { id: true, name: true } },
        sessions: {
          orderBy: [{ order: "asc" }, { startsAt: "asc" }],
          include: {
            _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
          },
        },
      },
    }),
    db.registration.findMany({
      where: { userId: user.id, status: { in: ["REGISTERED", "WAITLISTED"] } },
      select: { id: true, sessionId: true, status: true, waitlistOrder: true },
    }),
  ]);

  const regMap = new Map(myRegs.map((r) => [r.sessionId, r]));

  return jsonOk({
    activities: activities.map((a) => ({
      id: a.id,
      title: a.title,
      type: a.type,
      description: a.description,
      presenter: a.presenter,
      image: a.image,
      termName: a.term?.name ?? null,
      sessions: a.sessions.map((s) => {
        const reg = regMap.get(s.id);
        const decision = decideRegistration(
          { session: s, registeredCount: s._count.registrations, seats: s.seats },
          now
        );
        return {
          id: s.id,
          order: s.order,
          title: s.title,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt?.toISOString() ?? null,
          location: s.location,
          presenter: s.presenter || a.presenter,
          seats: s.seats,
          closingMode: s.closingMode,
          registeredCount: s._count.registrations,
          state: getSessionState(s, now),
          canRegister: decision.open,
          registerMessage: decision.open ? null : decision.message,
          myRegistrationId: reg?.id ?? null,
          myRegistrationStatus: reg?.status ?? null,
          waitlistOrder: reg?.waitlistOrder ?? null,
        };
      }),
    })),
  });
}
