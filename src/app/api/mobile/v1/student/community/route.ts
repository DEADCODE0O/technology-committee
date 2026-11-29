import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { levelFromPoints } from "@/lib/constants";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const posts = await db.studentPost.findMany({
    where: { status: "APPROVED" },
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 35,
    include: {
      user: {
        select: {
          id: true,
          displayName: true,
          avatarUrl: true,
          avatarFrameId: true,
          profile: { select: { fullName: true } },
        },
      },
      reactions: { select: { userId: true, type: true } },
      _count: { select: { comments: true } },
    },
  });

  const authorIds = Array.from(new Set(posts.map((p) => p.userId)));
  const xpGroups = authorIds.length
    ? await db.pointEvent.groupBy({
        by: ["userId"],
        where: { userId: { in: authorIds } },
        _sum: { points: true },
      })
    : [];
  const xpMap = new Map(xpGroups.map((g) => [g.userId, g._sum.points ?? 0]));

  return jsonOk({
    posts: posts.map((p) => ({
      id: p.id,
      body: p.body,
      imageUrl: p.imageUrl,
      category: p.category,
      pinned: p.pinned,
      createdAt: p.createdAt.toISOString(),
      likesCount: p.reactions.length,
      commentsCount: p._count.comments,
      likedByMe: p.reactions.some((r) => r.userId === user.id),
      author: {
        id: p.user.id,
        name: p.user.profile?.fullName || p.user.displayName || "طالب",
        avatarUrl: p.user.avatarUrl,
        avatarFrameId: p.user.avatarFrameId,
        level: levelFromPoints(xpMap.get(p.user.id) ?? 0),
      },
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as {
      action?: "create" | "like";
      postId?: string;
      text?: string;
      category?: string;
    };

    if (body.action === "like" && body.postId) {
      const existing = await db.studentPostReaction.findUnique({
        where: { postId_userId: { postId: body.postId, userId: user.id } },
      });
      if (existing) {
        await db.studentPostReaction.delete({
          where: { postId_userId: { postId: body.postId, userId: user.id } },
        });
        return jsonOk({ liked: false });
      } else {
        await db.studentPostReaction.create({
          data: { postId: body.postId, userId: user.id, type: "LIKE" },
        });
        return jsonOk({ liked: true });
      }
    }

    const text = (body.text || "").trim();
    if (text.length < 3) return jsonErr("اكتب محتوى مناسبًا للمنشور (3 أحرف على الأقل)", 400);

    const post = await db.studentPost.create({
      data: {
        userId: user.id,
        body: text.slice(0, 1500),
        category: body.category || "GENERAL",
        status: "APPROVED",
      },
    });
    return jsonOk({ postId: post.id, message: "تم نشر مشاركتك بنجاح!" }, 201);
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تنفيذ الإجراء", 500);
  }
}
