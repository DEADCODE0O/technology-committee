import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";
import { getStudentProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;
  const q = (req.nextUrl.searchParams.get("q") || "").trim();

  const [friendships, searchResults] = await Promise.all([
    db.friendship.findMany({
      where: {
        OR: [{ senderId: me.id }, { receiverId: me.id }],
        status: { in: ["ACCEPTED", "PENDING"] },
      },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true, section: true, grade: true } },
          },
        },
        receiver: {
          select: {
            id: true,
            email: true,
            username: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true, section: true, grade: true } },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    q.length >= 2
      ? db.user.findMany({
          where: {
            id: { not: me.id },
            status: "ACTIVE",
            OR: [
              { username: { contains: q, mode: "insensitive" } },
              { displayName: { contains: q, mode: "insensitive" } },
              { profile: { fullName: { contains: q, mode: "insensitive" } } },
            ],
          },
          take: 20,
          select: {
            id: true,
            username: true,
            displayName: true,
            email: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true, section: true, grade: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const formatUser = async (u: {
    id: string;
    email: string;
    username: string | null;
    displayName: string | null;
    avatarUrl: string | null;
    avatarFrameId: string | null;
    profile: { fullName: string; section: string; grade: string } | null;
  }) => {
    const prog = await getStudentProgress(u.id).catch(() => ({ level: 1, xp: 0 }));
    return {
      id: u.id,
      fullName: u.profile?.fullName || u.displayName || u.email.split("@")[0],
      username: u.username,
      avatarUrl: u.avatarUrl,
      avatarFrameId: u.avatarFrameId,
      section: u.profile?.section ?? null,
      grade: u.profile?.grade ?? null,
      level: prog.level,
      xp: prog.xp,
    };
  };

  const friends = [];
  const incoming = [];
  const outgoing = [];

  for (const f of friendships) {
    const other = f.senderId === me.id ? f.receiver : f.sender;
    const u = await formatUser(other);
    if (f.status === "ACCEPTED") {
      friends.push({ friendshipId: f.id, ...u });
    } else if (f.receiverId === me.id) {
      incoming.push({ friendshipId: f.id, ...u });
    } else {
      outgoing.push({ friendshipId: f.id, ...u });
    }
  }

  const friendIds = new Set(friends.map((x) => x.id));
  const pendingIds = new Set([...incoming.map((x) => x.id), ...outgoing.map((x) => x.id)]);

  const searched = [];
  for (const s of searchResults) {
    const u = await formatUser(s);
    searched.push({
      ...u,
      relation: friendIds.has(s.id)
        ? "FRIEND"
        : pendingIds.has(s.id)
          ? "PENDING"
          : "NONE",
    });
  }

  return jsonOk({ friends, incoming, outgoing, searchResults: searched });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    targetUserId?: string;
    friendshipId?: string;
  };

  if (body.action === "send" && body.targetUserId) {
    if (body.targetUserId === me.id) return jsonErr("لا يمكنك إضافة نفسك", 400);
    const existing = await db.friendship.findFirst({
      where: {
        OR: [
          { senderId: me.id, receiverId: body.targetUserId },
          { senderId: body.targetUserId, receiverId: me.id },
        ],
      },
    });
    if (existing) {
      if (existing.status === "ACCEPTED") return jsonOk({ status: "ACCEPTED" });
      if (existing.receiverId === me.id && existing.status === "PENDING") {
        await db.friendship.update({
          where: { id: existing.id },
          data: { status: "ACCEPTED" },
        });
        return jsonOk({ status: "ACCEPTED" });
      }
      await db.friendship.update({
        where: { id: existing.id },
        data: { senderId: me.id, receiverId: body.targetUserId, status: "PENDING" },
      });
      return jsonOk({ status: "PENDING" });
    }
    await db.friendship.create({
      data: { senderId: me.id, receiverId: body.targetUserId, status: "PENDING" },
    });
    return jsonOk({ status: "PENDING" });
  }

  if (body.action === "accept" && body.friendshipId) {
    await db.friendship.updateMany({
      where: { id: body.friendshipId, receiverId: me.id },
      data: { status: "ACCEPTED" },
    });
    return jsonOk({ status: "ACCEPTED" });
  }

  if ((body.action === "decline" || body.action === "remove") && body.friendshipId) {
    await db.friendship.deleteMany({
      where: {
        id: body.friendshipId,
        OR: [{ senderId: me.id }, { receiverId: me.id }],
      },
    });
    return jsonOk({ status: "REMOVED" });
  }

  return jsonErr("إجراء غير معروف", 400);
}
