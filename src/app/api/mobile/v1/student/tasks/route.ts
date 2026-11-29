import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const assignments = await db.taskAssignment.findMany({
    where: {
      userId: user.id,
      task: { status: { in: ["PUBLISHED", "CLOSED"] } },
    },
    orderBy: [{ assignedAt: "desc" }],
    take: 50,
    include: {
      task: {
        include: {
          activity: { select: { id: true, title: true } },
        },
      },
      submission: true,
    },
  });

  return jsonOk({
    tasks: assignments.map((a) => ({
      assignmentId: a.id,
      taskId: a.task.id,
      title: a.task.title,
      description: a.task.description,
      activityTitle: a.task.activity?.title ?? null,
      submissionType: a.task.submissionType,
      dueAt: a.task.dueAt?.toISOString() ?? null,
      xpReward: a.task.xpReward,
      pointsReward: a.task.pointsReward,
      taskStatus: a.task.status,
      status: a.status,
      submission: a.submission
        ? {
            id: a.submission.id,
            text: a.submission.text,
            linkUrl: a.submission.linkUrl,
            fileUrl: a.submission.fileUrl,
            submittedAt: a.submission.submittedAt.toISOString(),
            late: a.submission.late,
            score: a.submission.score,
            feedback: a.submission.feedback,
            status: a.submission.status,
          }
        : null,
    })),
  });
}
