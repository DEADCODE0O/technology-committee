"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActionUser } from "@/lib/auth";
import { logAudit } from "@/lib/platform";
import { MODULES } from "@/lib/permissions";
import {
  DEFAULT_DOC_BRANDING,
  DOC_BRANDING_SETTING_KEY,
  DOC_BRAND_LOGO_URL,
} from "@/lib/documents/branding";
import type {
  DocBrandingDefaults,
  DocGalleryImage,
  ReportStatus,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";

function revalidateDocPaths(sessionId: string, activityId?: string) {
  revalidatePath("/admin");
  revalidatePath("/admin/activities");
  if (activityId) revalidatePath(`/admin/activities/${activityId}`);
  revalidatePath(`/admin/sessions/${sessionId}`);
}

export async function saveDocBrandingDefaults(
  input: Partial<DocBrandingDefaults>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");

    const sanitized: DocBrandingDefaults = {
      institute: (input.institute || DEFAULT_DOC_BRANDING.institute).trim().slice(0, 160),
      department: (input.department || DEFAULT_DOC_BRANDING.department).trim().slice(0, 160),
      committee: (input.committee || DEFAULT_DOC_BRANDING.committee).trim().slice(0, 160),
      academicYear: (input.academicYear || DEFAULT_DOC_BRANDING.academicYear).trim().slice(0, 40),
      logoSrc: DOC_BRAND_LOGO_URL,
      rightRole: (input.rightRole || DEFAULT_DOC_BRANDING.rightRole).trim().slice(0, 120),
      rightName: (input.rightName || DEFAULT_DOC_BRANDING.rightName).trim().slice(0, 120),
      leftRole: (input.leftRole || DEFAULT_DOC_BRANDING.leftRole).trim().slice(0, 120),
      leftName: (input.leftName || DEFAULT_DOC_BRANDING.leftName).trim().slice(0, 120),
    };

    await db.setting.upsert({
      where: { key: DOC_BRANDING_SETTING_KEY },
      create: {
        key: DOC_BRANDING_SETTING_KEY,
        value: JSON.stringify(sanitized),
      },
      update: {
        value: JSON.stringify(sanitized),
      },
    });

    await logAudit({
      actor: admin,
      action: "DOC_BRANDING_UPDATED",
      entity: "Setting",
      entityId: DOC_BRANDING_SETTING_KEY,
      summary: "تحديث الترويسة والتوقيعات الافتراضية للمستندات الرسمية",
    });

    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    console.error("saveDocBrandingDefaults error:", err);
    return { ok: false, error: err instanceof Error ? err.message : "تعذر حفظ الإعدادات الافتراضية" };
  }
}

export interface SaveSessionDocInput {
  requestOverrides?: WorkshopRequestOverrides;
  reportOverrides?: WorkshopReportOverrides;
  reportImages?: DocGalleryImage[];
  reportStatus?: ReportStatus;
}

export async function saveSessionDocumentOverrides(
  sessionId: string,
  input: SaveSessionDocInput
): Promise<{ ok: boolean; reportStatus?: ReportStatus; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.WORKSHOPS, "manage");

    const session = await db.session.findUnique({
      where: { id: sessionId },
      select: { id: true, activityId: true, document: true },
    });
    if (!session) {
      return { ok: false, error: "الجلسة غير موجودة" };
    }

    const nextStatus: ReportStatus | undefined =
      input.reportStatus === "COMPLETED" ||
      input.reportStatus === "DRAFT" ||
      input.reportStatus === "PENDING"
        ? input.reportStatus
        : undefined;

    const updateData: Record<string, unknown> = {};
    if (input.requestOverrides !== undefined) {
      updateData.requestOverrides = JSON.stringify(input.requestOverrides);
    }
    if (input.reportOverrides !== undefined) {
      updateData.reportOverrides = JSON.stringify(input.reportOverrides);
    }
    if (input.reportImages !== undefined) {
      updateData.reportImages = JSON.stringify(input.reportImages);
    }
    if (nextStatus !== undefined) {
      updateData.reportStatus = nextStatus;
      updateData.reportCompletedAt = nextStatus === "COMPLETED" ? new Date() : null;
    }

    const saved = await db.sessionDocument.upsert({
      where: { sessionId },
      create: {
        sessionId,
        reportStatus: nextStatus ?? "PENDING",
        reportCompletedAt: nextStatus === "COMPLETED" ? new Date() : null,
        requestOverrides:
          input.requestOverrides !== undefined ? JSON.stringify(input.requestOverrides) : null,
        reportOverrides:
          input.reportOverrides !== undefined ? JSON.stringify(input.reportOverrides) : null,
        reportImages:
          input.reportImages !== undefined ? JSON.stringify(input.reportImages) : null,
      },
      update: updateData,
    });

    await logAudit({
      actor: admin,
      action: "SESSION_DOCUMENT_UPDATED",
      entity: "SessionDocument",
      entityId: saved.id,
      summary: `تحديث مستندات وتقرير الجلسة (${saved.reportStatus})`,
      details: { sessionId, reportStatus: saved.reportStatus },
    });

    revalidateDocPaths(sessionId, session.activityId);
    return {
      ok: true,
      reportStatus: saved.reportStatus as ReportStatus,
    };
  } catch (err) {
    console.error("saveSessionDocumentOverrides error:", err);
    return { ok: false, error: err instanceof Error ? err.message : "تعذر حفظ بيانات المستند" };
  }
}

export async function markSessionReportStatus(
  sessionId: string,
  status: ReportStatus
): Promise<{ ok: boolean; error?: string }> {
  const res = await saveSessionDocumentOverrides(sessionId, { reportStatus: status });
  return { ok: res.ok, error: res.error };
}
