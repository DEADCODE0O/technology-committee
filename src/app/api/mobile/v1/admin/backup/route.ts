import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  try {
    const termId = req.nextUrl.searchParams.get("termId") || undefined;
    const term = termId
      ? await db.academicTerm.findUnique({
          where: { id: termId },
          include: { planItems: { orderBy: { plannedDate: "asc" } } },
        })
      : await db.academicTerm.findFirst({
          where: { isActive: true },
          include: { planItems: { orderBy: { plannedDate: "asc" } } },
        });

    const activities = await db.activity.findMany({
      where: termId ? { termId } : {},
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        sessions: {
          orderBy: { startsAt: "asc" },
          include: {
            document: true,
            registrations: {
              where: { status: "REGISTERED" },
              include: { attendance: { select: { present: true, method: true } } },
            },
          },
        },
      },
    });

    return jsonOk({
      exportedAt: new Date().toISOString(),
      term: term
        ? {
            id: term.id,
            name: term.name,
            academicYear: term.academicYear,
            termNumber: term.termNumber,
            startsAt: term.startsAt.toISOString(),
            planItems: term.planItems,
          }
        : null,
      activities: activities.map((a) => ({
        id: a.id,
        title: a.title,
        type: a.type,
        description: a.description,
        presenter: a.presenter,
        publish: a.publish,
        sessions: a.sessions.map((s) => ({
          id: s.id,
          title: s.title,
          startsAt: s.startsAt.toISOString(),
          endsAt: s.endsAt?.toISOString() ?? null,
          location: s.location,
          registeredCount: s.registrations.length,
          presentCount: s.registrations.filter((r) => r.attendance.some((at) => at.present)).length,
          participants: s.registrations.map((r) => ({
            fullName: r.fullName,
            phone: r.phone,
            grade: r.grade,
            section: r.section,
            attended: r.attendance.some((at) => at.present),
          })),
          document: s.document
            ? {
                reportStatus: s.document.reportStatus,
                reportCompletedAt: s.document.reportCompletedAt?.toISOString() ?? null,
                requestOverrides: s.document.requestOverrides,
                reportOverrides: s.document.reportOverrides,
              }
            : null,
        })),
      })),
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تجهيز النسخة الاحتياطية", 500);
  }
}
