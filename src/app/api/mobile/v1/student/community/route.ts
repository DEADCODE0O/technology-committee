import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { levelFromPoints } from "@/lib/constants";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const [officialPosts, studentPosts] = await Promise.all([
    db.communityPost.findMany({
      where: { status: "PUBLISHED" },
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      take: 25,
      include: {
        createdBy: {
          select: { id: true, displayName: true, avatarUrl: true, avatarFrameId: true },
        },
        reactions: { select: { userId: true } },
        _count: { select: { comments: true } },
      },
    }),
    db.studentPost.findMany({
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
    }),
  ]);

  const authorIds = Array.from(new Set(studentPosts.map((p) => p.userId)));
  const xpGroups = authorIds.length
    ? await db.pointEvent.groupBy({
        by: ["userId"],
        where: { userId: { in: authorIds } },
        _sum: { points: true },
      })
    : [];
  const xpMap = new Map(xpGroups.map((g) => [g.userId, g._sum.points ?? 0]));

  const merged = [
    ...officialPosts.map((p) => ({
      id: p.id,
      kind: "OFFICIAL",
      isOfficial: true,
      title: p.title,
      body: p.body,
      imageUrl: p.imageUrl,
      category: p.type,
      pinned: p.pinned,
      createdAt: p.createdAt.toISOString(),
      likes: p.reactions.length,
      likesCount: p.reactions.length,
      commentsCount: p._count.comments,
      likedByMe: p.reactions.some((r) => r.userId === user.id),
      isMine: false,
      authorName: p.createdBy?.displayName || "اللجنة التكنولوجية",
      authorAvatarUrl: p.createdBy?.avatarUrl ?? null,
      authorFrameId: p.createdBy?.avatarFrameId ?? null,
      authorLevel: 12,
    })),
    ...studentPosts.map((p) => ({
      id: p.id,
      kind: "STUDENT",
      isOfficial: false,
      title: null,
      body: p.body,
      imageUrl: p.imageUrl,
      category: p.category,
      pinned: p.pinned,
      createdAt: p.createdAt.toISOString(),
      likes: p.reactions.length,
      likesCount: p.reactions.length,
      commentsCount: p._count.comments,
      likedByMe: p.reactions.some((r) => r.userId === user.id),
      isMine: p.userId === user.id,
      authorName: p.user.profile?.fullName || p.user.displayName || "طالب",
      authorAvatarUrl: p.user.avatarUrl,
      authorFrameId: p.user.avatarFrameId,
      authorLevel: levelFromPoints(xpMap.get(p.user.id) ?? 0),
    })),
  ].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return jsonOk({ posts: merged });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as {
      action?: "create" | "like" | "delete";
      postId?: string;
      kind?: "OFFICIAL" | "STUDENT";
      text?: string;
      category?: string;
    };

    if (body.action === "like" && body.postId) {
      if (body.kind === "OFFICIAL") {
        const existing = await db.postReaction.findUnique({
          where: { postId_userId: { postId: body.postId, userId: user.id } },
        });
        if (existing) {
          await db.postReaction.delete({
            where: { postId_userId: { postId: body.postId, userId: user.id } },
          });
          return jsonOk({ liked: false });
        }
        await db.postReaction.create({
          data: { postId: body.postId, userId: user.id, kind: "LIKE" },
        });
        return jsonOk({ liked: true });
      }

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

    if (body.action === "delete" && body.postId) {
      await db.studentPost.deleteMany({
        where: { id: body.postId, userId: user.id },
      });
      return jsonOk({ message: "تم حذف المنشور" });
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
