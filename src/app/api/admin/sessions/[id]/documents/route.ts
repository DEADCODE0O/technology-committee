import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { canUser, isAdminRole, MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import { loadSessionDocSource } from "@/lib/documents/server";
import { groupParticipantsByDivision } from "@/lib/documents/divisions";
import {
  buildWorkshopReportBlocks,
  buildWorkshopRequestBlocks,
  filterParticipantsByMode,
} from "@/lib/documents/session-doc-builder";
import type {
  DocGalleryImage,
  DocParticipantSource,
  ReportStatus,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";

export const dynamic = "force-dynamic";

// ═══════════════════════════════════════════════════════════════
//  GET /api/admin/sessions/[id]/documents
//  PATCH /api/admin/sessions/[id]/documents
//  نقطة API مهيكلة (تخدم الواجهة التفاعلية والأتمتة المستقبلية بالـ AI)
// ═══════════════════════════════════════════════════════════════

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role)) {
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  const { id } = await context.params;
  const source = await loadSessionDocSource(id);
  if (!source) {
    return NextResponse.json({ error: "الجلسة غير موجودة" }, { status: 404 });
  }

  const modeParam = req.nextUrl.searchParams.get("mode");
  const mode: DocParticipantSource = modeParam === "ATTENDED" ? "ATTENDED" : "REGISTERED";

  const filtered = filterParticipantsByMode(source.participants, mode);
  const divisions = groupParticipantsByDivision(filtered);
  const requestBlocks = buildWorkshopRequestBlocks(source, mode);
  const reportBlocks = buildWorkshopReportBlocks(source);

  return NextResponse.json(
    {
      ok: true,
      mode,
      source,
      divisions,
      requestBlocks,
      reportBlocks,
    },
    {
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user || !isAdminRole(user.role) || !canUser(user, MODULES.WORKSHOPS, "manage")) {
    return NextResponse.json({ error: "غير مصرح — صلاحية التعديل مطلوبة" }, { status: 403 });
  }

  const { id } = await context.params;
  const session = await db.session.findUnique({
    where: { id },
    select: { id: true, activityId: true },
  });
  if (!session) {
    return NextResponse.json({ error: "الجلسة غير موجودة" }, { status: 404 });
  }

  let body: {
    requestOverrides?: WorkshopRequestOverrides;
    reportOverrides?: WorkshopReportOverrides;
    reportImages?: DocGalleryImage[];
    reportStatus?: ReportStatus;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "بيانات JSON غير صالحة" }, { status: 400 });
  }

  const nextStatus: ReportStatus | undefined =
    body.reportStatus === "COMPLETED" ||
    body.reportStatus === "DRAFT" ||
    body.reportStatus === "PENDING"
      ? body.reportStatus
      : undefined;

  const updateData: Record<string, unknown> = {};
  if (body.requestOverrides !== undefined) {
    updateData.requestOverrides = JSON.stringify(body.requestOverrides);
  }
  if (body.reportOverrides !== undefined) {
    updateData.reportOverrides = JSON.stringify(body.reportOverrides);
  }
  if (body.reportImages !== undefined) {
    updateData.reportImages = JSON.stringify(body.reportImages);
  }
  if (nextStatus !== undefined) {
    updateData.reportStatus = nextStatus;
    updateData.reportCompletedAt = nextStatus === "COMPLETED" ? new Date() : null;
  }

  const saved = await db.sessionDocument.upsert({
    where: { sessionId: id },
    create: {
      sessionId: id,
      reportStatus: nextStatus ?? "PENDING",
      reportCompletedAt: nextStatus === "COMPLETED" ? new Date() : null,
      requestOverrides:
        body.requestOverrides !== undefined ? JSON.stringify(body.requestOverrides) : null,
      reportOverrides:
        body.reportOverrides !== undefined ? JSON.stringify(body.reportOverrides) : null,
      reportImages:
        body.reportImages !== undefined ? JSON.stringify(body.reportImages) : null,
    },
    update: updateData,
  });

  await logAudit({
    actor: user,
    action: "SESSION_DOCUMENT_API_UPDATED",
    entity: "SessionDocument",
    entityId: saved.id,
    summary: `تحديث مستندات الجلسة عبر API (${saved.reportStatus})`,
    details: { sessionId: id, reportStatus: saved.reportStatus },
  });

  revalidatePath("/admin");
  revalidatePath("/admin/activities");
  revalidatePath(`/admin/activities/${session.activityId}`);
  revalidatePath(`/admin/sessions/${id}`);

  const updated = await loadSessionDocSource(id);
  return NextResponse.json({ ok: true, source: updated });
}
