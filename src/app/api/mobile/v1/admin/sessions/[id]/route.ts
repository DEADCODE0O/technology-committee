import { NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import { externalLinkForToken } from "@/lib/automation/operations";
import { groupParticipantsByDivision } from "@/lib/documents/divisions";
import { loadSessionDocSource } from "@/lib/documents/server";
import { resolveReportFields, resolveRequestFields } from "@/lib/documents/session-doc-builder";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  const [session, docSource] = await Promise.all([
    db.session.findUnique({
      where: { id },
      include: {
        activity: true,
        document: true,
        registrations: {
          where: { status: { in: ["REGISTERED", "WAITLISTED"] } },
          orderBy: [{ status: "asc" }, { createdAt: "asc" }],
          include: {
            attendance: { where: { sessionId: id } },
          },
        },
      },
    }),
    loadSessionDocSource(id),
  ]);

  if (!session || !docSource) {
    return jsonErr("الجلسة غير موجودة", 404);
  }

  const now = new Date();
  const state = getSessionState(session, now);
  const divisionsAll = groupParticipantsByDivision(docSource.participants);
  const attendedParticipants = docSource.participants.filter((p) => p.attended);
  const divisionsAttended = groupParticipantsByDivision(attendedParticipants);

  const participants = session.registrations.map((r) => {
    const att = r.attendance[0] ?? null;
    return {
      registrationId: r.id,
      userId: r.userId,
      fullName: r.fullName,
      phone: r.phone,
      grade: r.grade,
      section: r.section,
      source: r.source,
      status: r.status,
      present: att ? att.present : null,
      method: att?.method ?? null,
      markedAt: att?.markedAt?.toISOString() ?? null,
    };
  });

  const registeredCount = participants.filter((p) => p.status === "REGISTERED").length;
  const presentCount = participants.filter((p) => p.present === true).length;
  const absentCount = participants.filter((p) => p.present === false).length;

  const requestFields = resolveRequestFields(docSource);
  const reportFields = resolveReportFields(docSource);

  return jsonOk({
    session: {
      id: session.id,
      activityId: session.activityId,
      activityTitle: session.activity.title,
      activityType: session.activity.type,
      activityDescription: session.activity.description,
      activityImage: session.activity.image,
      title: session.title,
      startsAt: session.startsAt.toISOString(),
      endsAt: session.endsAt?.toISOString() ?? null,
      location: session.location,
      presenter: session.presenter || session.activity.presenter,
      seats: session.seats,
      closingMode: session.closingMode,
      registrationOpen: session.registrationOpen,
      checkinOpen: session.checkinOpen,
      qrToken: session.qrToken,
      qrUrl: `https://end-and-beginning.vercel.app/checkin/${session.qrToken}`,
      qrRotatedAt: session.qrRotatedAt?.toISOString() ?? null,
      externalRegistrationUrl: externalLinkForToken(session.externalToken),
      state,
      registeredCount,
      presentCount,
      absentCount,
      reportStatus: docSource.reportStatus,
      reportOverrides: docSource.reportOverrides,
      requestOverrides: docSource.requestOverrides,
    },
    participants,
    brandingDefaults: docSource.brandingDefaults,
    requestFields,
    reportFields,
    divisionsAll,
    divisionsAttended,
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    const body = (await req.json()) as {
      registrationOpen?: boolean;
      checkinOpen?: boolean;
      rotateQr?: boolean;
      lockForPdf?: boolean;
      reportStatus?: "PENDING" | "DRAFT" | "COMPLETED";
      reportOverrides?: Record<string, unknown>;
    };

    const session = await db.session.findUnique({ where: { id } });
    if (!session) return jsonErr("الجلسة غير موجودة", 404);

    const updateData: Record<string, unknown> = {};
    if (typeof body.registrationOpen === "boolean") {
      updateData.registrationOpen = body.registrationOpen;
    }
    if (body.lockForPdf) {
      updateData.registrationOpen = false;
    }
    if (typeof body.checkinOpen === "boolean") {
      updateData.checkinOpen = body.checkinOpen;
    }
    if (body.rotateQr) {
      updateData.qrToken = randomBytes(12).toString("hex");
      updateData.qrRotatedAt = new Date();
    }

    const updated =
      Object.keys(updateData).length > 0
        ? await db.session.update({ where: { id }, data: updateData })
        : session;

    if (body.reportStatus || body.reportOverrides) {
      await db.sessionDocument.upsert({
        where: { sessionId: id },
        create: {
          sessionId: id,
          reportStatus: body.reportStatus || "DRAFT",
          reportCompletedAt: body.reportStatus === "COMPLETED" ? new Date() : null,
          reportOverrides: body.reportOverrides ? JSON.stringify(body.reportOverrides) : null,
        },
        update: {
          ...(body.reportStatus ? { reportStatus: body.reportStatus } : {}),
          ...(body.reportStatus === "COMPLETED" ? { reportCompletedAt: new Date() } : {}),
          ...(body.reportOverrides
            ? { reportOverrides: JSON.stringify(body.reportOverrides) }
            : {}),
        },
      });
    }

    purgeCacheTag("activities");
    purgeCacheTag(`session-${id}`);
    revalidatePath(`/admin/sessions/${id}`);

    return jsonOk({
      registrationOpen: updated.registrationOpen,
      checkinOpen: updated.checkinOpen,
      qrToken: updated.qrToken,
      qrUrl: `https://end-and-beginning.vercel.app/checkin/${updated.qrToken}`,
      qrRotatedAt: updated.qrRotatedAt?.toISOString() ?? null,
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تحديث الجلسة", 500);
  }
}
