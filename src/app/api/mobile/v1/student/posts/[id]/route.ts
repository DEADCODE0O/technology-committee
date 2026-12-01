import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

const ALLOWED_REACTIONS = ["LIKE", "LOVE", "FIRE", "CLAP", "WOW", "INSIGHTFUL"];

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;
  const { id } = await context.params;

  const post = await db.communityPost.findUnique({
    where: { id },
    include: {
      reactions: { select: { userId: true, kind: true } },
      comments: {
        where: { status: { in: ["APPROVED", "PENDING"] } },
        orderBy: { createdAt: "asc" },
        take: 80,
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
        },
      },
    },
  });
  if (!post) return jsonErr("المنشور غير موجود", 404);

  const counts: Record<string, number> = {};
  let myReaction: string | null = null;
  for (const r of post.reactions) {
    counts[r.kind] = (counts[r.kind] || 0) + 1;
    if (r.userId === me.id) myReaction = r.kind;
  }

  return jsonOk({
    lockedComments: post.lockedComments,
    reactionCounts: counts,
    totalReactions: post.reactions.length,
    myReaction,
    comments: post.comments
      .filter((c) => c.status === "APPROVED" || c.userId === me.id)
      .map((c) => ({
        id: c.id,
        body: c.body,
        status: c.status,
        isMine: c.userId === me.id,
        authorName: c.user.profile?.fullName || c.user.displayName || "طالب",
        authorAvatarUrl: c.user.avatarUrl,
        authorFrameId: c.user.avatarFrameId,
        createdAt: c.createdAt.toISOString(),
      })),
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;
  const { id } = await context.params;

  const body = (await req.json().catch(() => ({}))) as {
    action?: "react" | "comment";
    kind?: string;
    body?: string;
  };

  if (body.action === "react") {
    const kind = ALLOWED_REACTIONS.includes((body.kind || "").toUpperCase())
      ? body.kind!.toUpperCase()
      : "LIKE";
    const existing = await db.postReaction.findUnique({
      where: { postId_userId: { postId: id, userId: me.id } },
    });
    if (existing && existing.kind === kind) {
      await db.postReaction.delete({
        where: { postId_userId: { postId: id, userId: me.id } },
      });
      return jsonOk({ myReaction: null });
    }
    await db.postReaction.upsert({
      where: { postId_userId: { postId: id, userId: me.id } },
      create: { postId: id, userId: me.id, kind },
      update: { kind },
    });
    return jsonOk({ myReaction: kind });
  }

  if (body.action === "comment") {
    const post = await db.communityPost.findUnique({
      where: { id },
      select: { lockedComments: true, autoApproveComments: true },
    });
    if (!post) return jsonErr("المنشور غير موجود", 404);
    if (post.lockedComments) return jsonErr("التعليقات مغلقة على هذا المنشور", 403);

    const text = (body.body || "").trim();
    if (text.length < 1) return jsonErr("اكتب تعليقًا أولاً", 400);

    const commentStatus = post.autoApproveComments ? "APPROVED" : "PENDING";
    const comment = await db.comment.create({
      data: {
        postId: id,
        userId: me.id,
        body: text.slice(0, 600),
        status: commentStatus,
      },
    });
    return jsonOk({
      commentId: comment.id,
      status: commentStatus,
      message:
        commentStatus === "APPROVED"
          ? "تم نشر تعليقك بنجاح ✅"
          : "تم إرسال تعليقك للمراجعة — سيظهر للجميع فور موافقة الإدارة ⏳",
    });
  }

  return jsonErr("إجراء غير معروف", 400);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;
  const { id } = await context.params;
  const commentId = req.nextUrl.searchParams.get("commentId");
  if (!commentId) return jsonErr("حدد التعليق", 400);

  await db.comment.deleteMany({
    where: { id: commentId, postId: id, userId: me.id },
  });
  return jsonOk({ message: "تم حذف التعليق" });
}
