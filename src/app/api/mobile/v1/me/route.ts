import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { isAdminRole } from "@/lib/permissions";
import { getStudentProgress } from "@/lib/progress";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const [progress, activeRegsCount, pendingTasksCount] = await Promise.all([
    getStudentProgress(user.id).catch(() => ({
      xp: 0,
      level: 1,
      nextLevel: 2,
      progressToNext: 0,
      seasonXp: 0,
      seasonName: null,
      streakWeeks: 0,
      attendedCount: 0,
      tasksCompleted: 0,
      questsCompleted: 0,
    })),
    db.registration.count({
      where: { userId: user.id, status: "REGISTERED" },
    }),
    db.taskAssignment.count({
      where: { userId: user.id, status: "ASSIGNED" },
    }),
  ]);

  return jsonOk({
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      isAdmin: isAdminRole(user.role),
      avatarUrl: user.avatarUrl,
      unexcusedAbsences: user.unexcusedAbsences,
      attendanceRestricted: user.attendanceRestricted,
      profile: user.profile
        ? {
            fullName: user.profile.fullName,
            phone: user.profile.phone,
            grade: user.profile.grade,
            section: user.profile.section,
            gender: user.profile.gender,
            studentCode: user.profile.studentCode,
          }
        : null,
      stats: {
        ...progress,
        activeRegsCount,
        pendingTasksCount,
      },
    },
  });
}
