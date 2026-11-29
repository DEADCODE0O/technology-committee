import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import { getSessionDivisionsCore } from "@/lib/automation/operations";
import type { DocParticipantSource } from "@/lib/documents/types";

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
    const rawMode = (req.nextUrl.searchParams.get("mode") || "REGISTERED").toUpperCase();
    const mode: DocParticipantSource = rawMode === "ATTENDED" ? "ATTENDED" : "REGISTERED";

    const data = await getSessionDivisionsCore(id, mode);
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "تعذّر جلب المشاركين" },
      { status: 404 }
    );
  }
}
