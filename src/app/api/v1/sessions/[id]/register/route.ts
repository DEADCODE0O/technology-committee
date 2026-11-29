import { NextRequest, NextResponse } from "next/server";
import { authenticateAutomationRequest } from "@/lib/automation/api-auth";
import { registerParticipantsCore } from "@/lib/automation/operations";

export const dynamic = "force-dynamic";

export async function POST(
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
      participants?: Array<{
        fullName: string;
        phone: string;
        grade?: string;
        section?: string;
        gender?: string;
        email?: string;
        studentCode?: string;
        markPresent?: boolean;
      }>;
      fullName?: string;
      phone?: string;
      grade?: string;
      section?: string;
      gender?: string;
      email?: string;
      studentCode?: string;
      markPresent?: boolean;
    };

    const participants = Array.isArray(body.participants)
      ? body.participants
      : body.fullName
        ? [
            {
              fullName: body.fullName,
              phone: body.phone || "",
              grade: body.grade,
              section: body.section,
              gender: body.gender,
              email: body.email,
              studentCode: body.studentCode,
              markPresent: body.markPresent,
            },
          ]
        : [];

    if (participants.length === 0) {
      return NextResponse.json(
        { ok: false, error: "أرسل مصفوفة participants أو بيانات مشارك واحد (fullName, phone)" },
        { status: 400 }
      );
    }

    const result = await registerParticipantsCore({
      sessionId: id,
      participants,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "تعذّر تسجيل المشاركين" },
      { status: 400 }
    );
  }
}
