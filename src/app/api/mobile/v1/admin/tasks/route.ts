import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const [tasks, pendingSubmissions] = await Promise.all([
    db.task.findMany({
      orderBy: { createdAt: "desc" },
      take: 40,
      include: {
        _count: { select: { assignments: true } },
        assignments: {
          where: { status: { in: ["SUBMITTED", "EVALUATED"] } },
          select: { status: true },
        },
      },
    }),
    db.taskSubmission.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { submittedAt: "desc" },
      take: 50,
      include: {
        assignment: {
          include: {
            task: { select: { id: true, title: true, xpReward: true, pointsReward: true } },
            user: {
              select: {
                id: true,
                email: true,
                displayName: true,
                profile: { select: { fullName: true } },
              },
            },
          },
        },
      },
    }),
  ]);

  return jsonOk({
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      status: t.status,
      xpReward: t.xpReward,
      pointsReward: t.pointsReward,
      dueAt: t.dueAt?.toISOString() ?? null,
      assignedCount: t._count.assignments,
      submittedCount: t.assignments.filter((a) => a.status === "SUBMITTED").length,
      evaluatedCount: t.assignments.filter((a) => a.status === "EVALUATED").length,
    })),
    pendingSubmissions: pendingSubmissions.map((s) => ({
      id: s.id,
      assignmentId: s.assignmentId,
      taskTitle: s.assignment.task.title,
      defaultXp: s.assignment.task.xpReward,
      defaultPoints: s.assignment.task.pointsReward,
      studentId: s.assignment.userId,
      studentName:
        s.assignment.user?.profile?.fullName ||
        s.assignment.user?.displayName ||
        s.assignment.user?.email.split("@")[0] ||
        "طالب",
      text: s.text,
      linkUrl: s.linkUrl,
      fileUrl: s.fileUrl,
      late: s.late,
      submittedAt: s.submittedAt.toISOString(),
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    title?: string;
    description?: string;
    xpReward?: number;
    pointsReward?: number;
    dueAt?: string;
    submissionId?: string;
    score?: number;
    feedback?: string;
    approve?: boolean;
  };

  if (body.action === "create") {
    const title = (body.title || "").trim();
    const description = (body.description || "").trim();
    if (!title || !description) return jsonErr("أدخل عنوان ووصف المهمة", 400);

    const activeSeason = await db.season.findFirst({ where: { status: "ACTIVE" } });
    const students = await db.user.findMany({
      where: { role: "STUDENT", status: "ACTIVE" },
      select: { id: true },
    });

    const task = await db.task.create({
      data: {
        title,
        description,
        seasonId: activeSeason?.id ?? null,
        submissionType: "TEXT_AND_LINK",
        target: JSON.stringify({ all: true }),
        xpReward: Number(body.xpReward) || 25,
        pointsReward: Number(body.pointsReward) || 15,
        dueAt: body.dueAt ? new Date(body.dueAt) : null,
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: admin.id,
      },
    });

    if (students.length > 0) {
      await db.taskAssignment.createMany({
        data: students.map((s) => ({
          taskId: task.id,
          userId: s.id,
          status: "ASSIGNED",
        })),
        skipDuplicates: true,
      });
    }

    return jsonOk({ taskId: task.id, assignedCount: students.length });
  }

  if (body.action === "evaluate" && body.submissionId) {
    const sub = await db.taskSubmission.findUnique({
      where: { id: body.submissionId },
      include: { assignment: { include: { task: true } } },
    });
    if (!sub) return jsonErr("التسليم غير موجود", 404);

    const approve = body.approve !== false;
    const score = Math.max(0, Math.min(100, Number(body.score) || 100));
    const pts = approve ? sub.assignment.task.pointsReward : 0;
    const xp = approve ? sub.assignment.task.xpReward : 0;

    await db.taskSubmission.update({
      where: { id: sub.id },
      data: {
        status: approve ? "EVALUATED" : "RETURNED",
        score,
        feedback: (body.feedback || "").trim() || null,
        xpAwarded: xp,
        pointsAwarded: pts,
        evaluatedById: admin.id,
        evaluatedAt: new Date(),
      },
    });

    await db.taskAssignment.update({
      where: { id: sub.assignmentId },
      data: { status: approve ? "EVALUATED" : "ASSIGNED" },
    });

    if (approve && pts > 0 && sub.assignment.userId) {
      const activeSeason = await db.season.findFirst({ where: { status: "ACTIVE" } });
      await db.pointEvent.create({
        data: {
          userId: sub.assignment.userId,
          points: pts,
          reason: `إنجاز مهمة: ${sub.assignment.task.title}`,
          seasonId: activeSeason?.id ?? null,
          createdById: admin.id,
        },
      });
    }

    return jsonOk({ message: approve ? "تم اعتماد التسليم ومنح النقاط ✅" : "تم إعادة التسليم للطالب" });
  }

  return jsonErr("إجراء غير معروف", 400);
}
