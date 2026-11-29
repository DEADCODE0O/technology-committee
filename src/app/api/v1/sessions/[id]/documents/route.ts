import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import { updateSessionDocumentCore } from "@/lib/automation/operations";
import { loadSessionDocSource } from "@/lib/documents/server";
import type {
  ReportStatus,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateAutomationRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const source = await loadSessionDocSource(id);
    if (!source) {
      return NextResponse.json({ ok: false, error: "الجلسة غير موجودة" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, document: source });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "خطأ في جلب المستند" },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await authenticateAutomationRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await req.json()) as {
      requestOverrides?: WorkshopRequestOverrides;
      reportOverrides?: WorkshopReportOverrides;
      reportStatus?: ReportStatus;
    };
    const saved = await updateSessionDocumentCore({
      sessionId: id,
      requestOverrides: body.requestOverrides,
      reportOverrides: body.reportOverrides,
      reportStatus: body.reportStatus,
    });
    return NextResponse.json(saved);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "تعذّر تحديث المستند" },
      { status: 400 }
    );
  }
}
