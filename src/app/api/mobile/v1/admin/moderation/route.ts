import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;

  const [talents, studentPosts, polls, dataRequests] = await Promise.all([
    db.talent.findMany({
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      take: 40,
      include: {
        user: {
          select: {
            email: true,
            displayName: true,
            profile: { select: { fullName: true } },
          },
        },
      },
    }),
    db.studentPost.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        user: {
          select: {
            email: true,
            displayName: true,
            profile: { select: { fullName: true } },
          },
        },
      },
    }),
    db.demandPoll.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { _count: { select: { votes: true } } },
    }),
    db.dataRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 15,
      include: { _count: { select: { responses: true } } },
    }),
  ]);

  return jsonOk({
    talents: talents.map((t) => ({
      id: t.id,
      personName:
        t.personName ||
        t.user?.profile?.fullName ||
        t.user?.displayName ||
        t.user?.email.split("@")[0] ||
        "طالب",
      name: t.customName || t.name,
      category: t.category,
      description: t.description,
      imageUrl: t.imageUrl,
      status: t.status,
      featured: t.featured,
    })),
    studentPosts: studentPosts.map((p) => ({
      id: p.id,
      authorName: p.user.profile?.fullName || p.user.displayName || p.user.email.split("@")[0],
      body: p.body,
      imageUrl: p.imageUrl,
      status: p.status,
      likes: p.likes,
      createdAt: p.createdAt.toISOString(),
    })),
    polls: polls.map((p) => ({
      id: p.id,
      title: p.title,
      status: p.status,
      votesCount: p._count.votes,
    })),
    dataRequests: dataRequests.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      mandatory: r.mandatory,
      responsesCount: r._count.responses,
    })),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    id?: string;
    title?: string;
    body?: string;
    options?: string[];
  };

  if (body.action === "approve_talent" && body.id) {
    await db.talent.update({ where: { id: body.id }, data: { status: "VERIFIED" } });
    return jsonOk({ message: "تم اعتماد الموهبة ✅" });
  }
  if (body.action === "reject_talent" && body.id) {
    await db.talent.update({ where: { id: body.id }, data: { status: "REJECTED" } });
    return jsonOk({ message: "تم رفض الموهبة" });
  }
  if (body.action === "delete_post" && body.id) {
    await db.studentPost.delete({ where: { id: body.id } });
    return jsonOk({ message: "تم حذف المنشور" });
  }
  if (body.action === "create_community_post") {
    const title = (body.title || "").trim();
    const content = (body.body || "").trim();
    if (!title || !content) return jsonErr("أدخل العنوان والمحتوى", 400);
    await db.communityPost.create({
      data: {
        title,
        body: content,
        type: "ANNOUNCEMENT",
        status: "PUBLISHED",
        autoApproveComments: true,
        createdById: admin.id,
      },
    });
    return jsonOk({ message: "تم نشر منشور اللجنة في المجتمع ✅" });
  }
  if (body.action === "create_poll") {
    const title = (body.title || "").trim();
    const opts = (body.options || []).map((o) => o.trim()).filter(Boolean);
    if (!title || opts.length < 2) return jsonErr("أدخل عنوان الاستطلاع وخيارين على الأقل", 400);
    await db.demandPoll.create({
      data: {
        title,
        status: "ACTIVE",
        options: JSON.stringify(opts.map((label, idx) => ({ id: `${idx + 1}`, label }))),
      },
    });
    return jsonOk({ message: "تم نشر الاستطلاع للطلاب ✅" });
  }
  if (body.action === "toggle_poll" && body.id) {
    const p = await db.demandPoll.findUnique({ where: { id: body.id } });
    if (!p) return jsonErr("الاستطلاع غير موجود", 404);
    await db.demandPoll.update({
      where: { id: p.id },
      data: { status: p.status === "ACTIVE" ? "CLOSED" : "ACTIVE" },
    });
    return jsonOk({ message: "تم تحديث حالة الاستطلاع" });
  }

  return jsonErr("إجراء غير معروف", 400);
}
