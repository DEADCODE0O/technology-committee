import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

async function areFriends(userA: string, userB: string): Promise<boolean> {
  const f = await db.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [
        { senderId: userA, receiverId: userB },
        { senderId: userB, receiverId: userA },
      ],
    },
    select: { id: true },
  });
  return Boolean(f);
}

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const peerId = req.nextUrl.searchParams.get("userId");
  const roomId = req.nextUrl.searchParams.get("roomId");

  if (peerId) {
    if (peerId === me.id) return jsonErr("لا يمكنك مراسلة نفسك", 400);
    const friendsOk = await areFriends(me.id, peerId);
    if (!friendsOk && me.role === "STUDENT") {
      return jsonErr("لا يمكن المراسلة إلا بين الأصدقاء فقط — أرسل طلب صداقة أولاً 🤝", 403);
    }
    const [peer, messages] = await Promise.all([
      db.user.findUnique({
        where: { id: peerId },
        select: {
          id: true,
          email: true,
          displayName: true,
          username: true,
          avatarUrl: true,
          avatarFrameId: true,
          profile: { select: { fullName: true } },
        },
      }),
      db.directMessage.findMany({
        where: {
          OR: [
            { senderId: me.id, receiverId: peerId, deletedBySender: false },
            { senderId: peerId, receiverId: me.id, deletedByReceiver: false },
          ],
        },
        orderBy: { createdAt: "asc" },
        take: 100,
      }),
    ]);

    await db.directMessage.updateMany({
      where: { senderId: peerId, receiverId: me.id, readAt: null },
      data: { readAt: new Date() },
    });

    return jsonOk({
      peer: peer
        ? {
            id: peer.id,
            fullName: peer.profile?.fullName || peer.displayName || peer.email.split("@")[0],
            avatarUrl: peer.avatarUrl,
            avatarFrameId: peer.avatarFrameId,
          }
        : null,
      messages: messages.map((m) => ({
        id: m.id,
        senderId: m.senderId,
        isMine: m.senderId === me.id,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
        readAt: m.readAt?.toISOString() ?? null,
      })),
    });
  }

  if (roomId) {
    const [room, messages] = await Promise.all([
      db.chatRoom.findUnique({ where: { id: roomId } }),
      db.chatMessage.findMany({
        where: { roomId, status: "VISIBLE" },
        orderBy: { createdAt: "asc" },
        take: 100,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              displayName: true,
              avatarUrl: true,
              avatarFrameId: true,
              profile: { select: { fullName: true } },
            },
          },
        },
      }),
    ]);
    if (!room) return jsonErr("الغرفة غير موجودة", 404);
    return jsonOk({
      room: {
        id: room.id,
        name: room.name,
        icon: room.icon,
        description: room.description,
        type: room.type,
      },
      messages: messages.map((m) => ({
        id: m.id,
        senderId: m.userId,
        senderName: m.user.profile?.fullName || m.user.displayName || m.user.email.split("@")[0],
        senderAvatarUrl: m.user.avatarUrl,
        senderFrameId: m.user.avatarFrameId,
        isMine: m.userId === me.id,
        body: m.body,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  }

  // Inbox overview: Chat rooms + DM conversations
  const [rooms, recentDms, friendships] = await Promise.all([
    db.chatRoom.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        _count: { select: { messages: true } },
        messages: {
          where: { status: "VISIBLE" },
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { body: true, createdAt: true },
        },
      },
    }),
    db.directMessage.findMany({
      where: {
        OR: [
          { senderId: me.id, deletedBySender: false },
          { receiverId: me.id, deletedByReceiver: false },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 120,
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true } },
          },
        },
        receiver: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true } },
          },
        },
      },
    }),
    db.friendship.findMany({
      where: {
        OR: [{ senderId: me.id }, { receiverId: me.id }],
        status: "ACCEPTED",
      },
      include: {
        sender: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true } },
          },
        },
        receiver: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
            avatarFrameId: true,
            profile: { select: { fullName: true } },
          },
        },
      },
    }),
  ]);

  const convMap = new Map<
    string,
    {
      peerId: string;
      fullName: string;
      avatarUrl: string | null;
      avatarFrameId: string | null;
      lastMessage: string;
      lastAt: string;
      unread: number;
    }
  >();

  for (const m of recentDms) {
    const other = m.senderId === me.id ? m.receiver : m.sender;
    const existing = convMap.get(other.id);
    const unreadInc = m.receiverId === me.id && !m.readAt ? 1 : 0;
    if (!existing) {
      convMap.set(other.id, {
        peerId: other.id,
        fullName: other.profile?.fullName || other.displayName || other.email.split("@")[0],
        avatarUrl: other.avatarUrl,
        avatarFrameId: other.avatarFrameId,
        lastMessage: m.body,
        lastAt: m.createdAt.toISOString(),
        unread: unreadInc,
      });
    } else {
      existing.unread += unreadInc;
    }
  }

  for (const f of friendships) {
    const other = f.senderId === me.id ? f.receiver : f.sender;
    if (!convMap.has(other.id)) {
      convMap.set(other.id, {
        peerId: other.id,
        fullName: other.profile?.fullName || other.displayName || other.email.split("@")[0],
        avatarUrl: other.avatarUrl,
        avatarFrameId: other.avatarFrameId,
        lastMessage: "ابدأ المحادثة الآن...",
        lastAt: f.updatedAt.toISOString(),
        unread: 0,
      });
    }
  }

  return jsonOk({
    rooms: rooms.map((r) => ({
      id: r.id,
      name: r.name,
      icon: r.icon,
      type: r.type,
      description: r.description,
      messagesCount: r._count.messages,
      lastMessage: r.messages[0]?.body ?? null,
      lastAt: r.messages[0]?.createdAt.toISOString() ?? r.createdAt.toISOString(),
    })),
    conversations: Array.from(convMap.values()),
  });
}

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    peerId?: string;
    roomId?: string;
    body?: string;
  };
  const text = (body.body || "").trim();
  if (!text) return jsonErr("اكتب رسالة أولاً", 400);

  if (body.peerId) {
    if (body.peerId === me.id) return jsonErr("لا يمكنك مراسلة نفسك", 400);
    const friendsOk = await areFriends(me.id, body.peerId);
    if (!friendsOk && me.role === "STUDENT") {
      return jsonErr("لا يمكن إرسال رسائل إلا للأصدقاء فقط — أرسل طلب صداقة وانتظر القبول أولاً 🤝", 403);
    }
    const msg = await db.directMessage.create({
      data: {
        senderId: me.id,
        receiverId: body.peerId,
        body: text.slice(0, 1000),
      },
    });
    return jsonOk({
      message: {
        id: msg.id,
        senderId: msg.senderId,
        isMine: true,
        body: msg.body,
        createdAt: msg.createdAt.toISOString(),
      },
    });
  }

  if (body.roomId) {
    const msg = await db.chatMessage.create({
      data: {
        roomId: body.roomId,
        userId: me.id,
        body: text.slice(0, 500),
        status: "VISIBLE",
      },
    });
    return jsonOk({
      message: {
        id: msg.id,
        senderId: me.id,
        senderName: me.profile?.fullName || me.displayName || me.email.split("@")[0],
        senderAvatarUrl: me.avatarUrl,
        senderFrameId: me.avatarFrameId,
        isMine: true,
        body: msg.body,
        createdAt: msg.createdAt.toISOString(),
      },
    });
  }

  return jsonErr("حدد المستلم أو غرفة المحادثة", 400);
}

export async function PATCH(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const body = (await req.json().catch(() => ({}))) as {
    messageId?: string;
    scope?: "DM" | "ROOM";
    body?: string;
  };
  const text = (body.body || "").trim();
  if (!body.messageId || !text) return jsonErr("أدخل النص الجديد للرسالة", 400);

  if (body.scope === "ROOM") {
    const res = await db.chatMessage.updateMany({
      where: { id: body.messageId, userId: me.id },
      data: { body: text.slice(0, 500), editedAt: new Date() },
    });
    if (res.count === 0) return jsonErr("لا يمكنك تعديل هذه الرسالة", 403);
    return jsonOk({ message: "تم تعديل الرسالة ✅" });
  }

  const res = await db.directMessage.updateMany({
    where: { id: body.messageId, senderId: me.id },
    data: { body: text.slice(0, 1000) },
  });
  if (res.count === 0) return jsonErr("لا يمكنك تعديل هذه الرسالة", 403);
  return jsonOk({ message: "تم تعديل الرسالة ✅" });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const me = auth.user;

  const messageId = req.nextUrl.searchParams.get("messageId");
  const scope = req.nextUrl.searchParams.get("scope") || "DM";
  const clearPeerId = req.nextUrl.searchParams.get("clearPeerId");

  if (clearPeerId) {
    await Promise.all([
      db.directMessage.updateMany({
        where: { senderId: me.id, receiverId: clearPeerId },
        data: { deletedBySender: true },
      }),
      db.directMessage.updateMany({
        where: { senderId: clearPeerId, receiverId: me.id },
        data: { deletedByReceiver: true },
      }),
    ]);
    return jsonOk({ message: "تم مسح المحادثة بنجاح" });
  }

  if (!messageId) return jsonErr("حدد الرسالة المطلوب حذفها", 400);

  if (scope === "ROOM") {
    await db.chatMessage.updateMany({
      where: { id: messageId, userId: me.id },
      data: { status: "DELETED" },
    });
    return jsonOk({ message: "تم حذف الرسالة" });
  }

  await Promise.all([
    db.directMessage.updateMany({
      where: { id: messageId, senderId: me.id },
      data: { deletedBySender: true, deletedByReceiver: true },
    }),
    db.directMessage.updateMany({
      where: { id: messageId, receiverId: me.id },
      data: { deletedByReceiver: true },
    }),
  ]);
  return jsonOk({ message: "تم حذف الرسالة" });
}
