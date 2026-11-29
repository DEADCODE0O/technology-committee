import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;
  const { id: assignmentId } = await context.params;

  try {
    const body = (await req.json()) as { text?: string; linkUrl?: string };
    const text = (body.text || "").trim() || null;
    const linkUrl = (body.linkUrl || "").trim() || null;

    if (!text && !linkUrl) {
      return jsonErr("يرجى كتابة الإجابة أو إدخال رابط التسليم", 400);
    }

    const assignment = await db.taskAssignment.findUnique({
      where: { id: assignmentId },
      include: { task: true },
    });
    if (!assignment || assignment.userId !== user.id) {
      return jsonErr("المهمة غير موجودة", 404);
    }
    if (assignment.task.status === "CLOSED") {
      return jsonErr("تم إغلاق التسليم لهذه المهمة", 400);
    }

    const now = new Date();
    const late = Boolean(assignment.task.dueAt && now > assignment.task.dueAt);

    const submission = await db.taskSubmission.upsert({
      where: { assignmentId: assignment.id },
      create: {
        assignmentId: assignment.id,
        text,
        linkUrl,
        late,
        status: "SUBMITTED",
      },
      update: {
        text,
        linkUrl,
        late,
        status: "SUBMITTED",
      },
    });

    await db.taskAssignment.update({
      where: { id: assignment.id },
      data: { status: "SUBMITTED" },
    });

    return jsonOk({
      submissionId: submission.id,
      late,
      message: "تم تسليم المهمة بنجاح!",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تسليم المهمة", 500);
  }
}
