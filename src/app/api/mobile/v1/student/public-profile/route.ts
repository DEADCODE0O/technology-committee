import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";
import { getStudentProgress } from "@/lib/progress";
import { getAccountFlair } from "@/lib/account-style";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const userId = req.nextUrl.searchParams.get("userId");
  const username = req.nextUrl.searchParams.get("username");
  if (!userId && !username) return jsonErr("حدد الطالب", 400);

  const target = await db.user.findFirst({
    where: userId ? { id: userId } : { username: username! },
    include: {
      profile: true,
      badges: { include: { badge: true }, take: 20 },
      talents: { where: { status: "VERIFIED" }, take: 10 },
    },
  });
  if (!target) return jsonErr("الطالب غير موجود", 404);

  const [prog, friendship] = await Promise.all([
    getStudentProgress(target.id).catch(() => ({
      xp: 0,
      level: 1,
      attendedCount: 0,
      tasksCompleted: 0,
      streakWeeks: 0,
    })),
    target.id !== me.id
      ? db.friendship.findFirst({
          where: {
            OR: [
              { senderId: me.id, receiverId: target.id },
              { senderId: target.id, receiverId: me.id },
            ],
          },
        })
      : Promise.resolve(null),
  ]);

  const flair = getAccountFlair(prog.level);

  return jsonOk({
    profile: {
      id: target.id,
      isMe: target.id === me.id,
      fullName: target.profile?.fullName || target.displayName || target.email.split("@")[0],
      username: target.username,
      bio: target.bio,
      avatarUrl: target.avatarUrl,
      avatarFrameId: target.avatarFrameId,
      grade: target.profile?.grade ?? null,
      section: target.profile?.section ?? null,
      level: prog.level,
      xp: prog.xp,
      rankTitle: flair.rankTitle,
      attendedCount: prog.attendedCount,
      tasksCompleted: prog.tasksCompleted,
      streakWeeks: prog.streakWeeks,
      friendshipId: friendship?.id ?? null,
      friendshipStatus: friendship
        ? friendship.status === "ACCEPTED"
          ? "FRIEND"
          : friendship.senderId === me.id
            ? "OUTGOING"
            : "INCOMING"
        : "NONE",
      badges: target.badges.map((b) => ({
        id: b.badge.id,
        name: b.badge.name,
        icon: b.badge.icon,
        description: b.badge.description,
      })),
      talents: target.talents.map((t) => ({
        id: t.id,
        name: t.customName || t.name,
        category: t.category,
        imageUrl: t.imageUrl,
      })),
    },
  });
}
