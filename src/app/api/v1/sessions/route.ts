import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import { createSessionForActivityCore } from "@/lib/automation/operations";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await authenticateAutomationRequest(req);
  if (!auth.ok) {
    return NextResponse.json({ ok: false, error: auth.error }, { status: 401 });
  }

  try {
    const body = (await req.json()) as Record<string, unknown>;
    const created = await createSessionForActivityCore({
      activityId: String(body.activityId ?? ""),
      title: String(body.title ?? ""),
      startsAt: String(body.startsAt ?? ""),
      endsAt: body.endsAt ? String(body.endsAt) : null,
      location: body.location ? String(body.location) : null,
      seats: body.seats !== undefined ? Number(body.seats) : 0,
      presenter: body.presenter ? String(body.presenter) : null,
      description: body.description ? String(body.description) : null,
      generateExternalLink: body.generateExternalLink !== false,
    });
    return NextResponse.json({ ok: true, session: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "تعذّر إنشاء الجلسة" },
      { status: 400 }
    );
  }
}
