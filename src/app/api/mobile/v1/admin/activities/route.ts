import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { externalLinkForToken } from "@/lib/automation/operations";
import { normalizeReportStatus } from "@/lib/documents/server";
import { jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const now = new Date();
  const activities = await db.activity.findMany({
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      term: { select: { id: true, name: true } },
      sessions: {
        orderBy: [{ startsAt: "desc" }],
        include: {
          document: { select: { reportStatus: true } },
          _count: {
            select: {
              registrations: { where: { status: "REGISTERED" } },
              attendance: { where: { present: true } },
            },
          },
        },
      },
    },
  });

  return jsonOk({
    activities: activities.map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      type: a.type,
      publish: a.publish,
      presenter: a.presenter,
      image: a.image,
      whatsappUrl: a.whatsappUrl,
      telegramUrl: a.telegramUrl,
      termName: a.term?.name ?? null,
      createdAt: a.createdAt.toISOString(),
      sessions: a.sessions.map((s) => ({
        id: s.id,
        title: s.title,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt?.toISOString() ?? null,
        location: s.location,
        seats: s.seats,
        registrationOpen: s.registrationOpen,
        checkinOpen: s.checkinOpen,
        state: getSessionState(s, now),
        registeredCount: s._count.registrations,
        presentCount: s._count.attendance,
        reportStatus: normalizeReportStatus(s.document?.reportStatus),
        externalRegistrationUrl: externalLinkForToken(s.externalToken),
      })),
    })),
  });
}
