import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  const list = await db.notification.findMany({
    orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
    take: 40,
    include: {
      reads: {
        where: { userId: user.id },
        select: { userId: true },
      },
    },
  });

  // Filter targeted notifications safely
  const filtered = list.filter((n) => {
    if (!n.target) return true;
    try {
      const t = JSON.parse(n.target) as { userIds?: string[] };
      if (Array.isArray(t.userIds) && t.userIds.length > 0) {
        return t.userIds.includes(user.id);
      }
      return true;
    } catch {
      return true;
    }
  });

  return jsonOk({
    notifications: filtered.map((n) => ({
      id: n.id,
      type: n.type,
      title: n.title,
      body: n.body,
      pinned: n.pinned,
      read: n.reads.length > 0,
      createdAt: n.createdAt.toISOString(),
    })),
  });
}
