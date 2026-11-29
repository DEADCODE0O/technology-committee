import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import { listWorkshopsCore } from "@/lib/automation/operations";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateAutomationRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: 401 });
  }

  try {
    const limitParam = Number(req.nextUrl.searchParams.get("limit") || "20");
    const activities = await listWorkshopsCore({
      limit: Number.isFinite(limitParam) ? limitParam : 20,
    });
    return NextResponse.json({
      ok: true,
      count: activities.length,
      activities,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "خطأ غير متوقع" },
      { status: 500 }
    );
  }
}
