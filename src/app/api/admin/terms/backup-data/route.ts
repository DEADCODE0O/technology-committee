import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isAdminRole } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 403 });
  }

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

    return NextResponse.json({
      ok: true,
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
          registeredCount: s._count.registrations,
          presentCount: s._count.attendance,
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
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "خطأ غير متوقع" },
      { status: 500 }
    );
  }
}
