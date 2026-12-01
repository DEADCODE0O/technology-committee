import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";
import { parseNotificationButtons } from "@/lib/links";

export const dynamic = "force-dynamic";

function extractActivityId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/(?:activities|workshops)\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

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
    notifications: filtered.map((n) => {
      const buttons = parseNotificationButtons(n.buttons, {
        ctaLabel: n.ctaLabel,
        ctaUrl: n.ctaUrl,
        ctaNewTab: n.ctaNewTab,
      });
      const primaryUrl = buttons[0]?.url || n.ctaUrl || null;
      return {
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        imageUrl: n.imageUrl,
        ctaLabel: buttons[0]?.label || n.ctaLabel || null,
        ctaUrl: primaryUrl,
        activityId: extractActivityId(primaryUrl),
        buttons: buttons.map((b) => ({
          label: b.label,
          url: b.url,
          activityId: extractActivityId(b.url),
        })),
        pinned: n.pinned,
        read: n.reads.length > 0,
        createdAt: n.createdAt.toISOString(),
      };
    }),
  });
}
