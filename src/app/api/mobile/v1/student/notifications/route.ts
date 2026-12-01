import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonOk, requireMobileUser } from "@/lib/mobile-auth";
import { parseNotificationButtons } from "@/lib/links";
import { parseTarget } from "@/lib/targeting";

export const dynamic = "force-dynamic";

function extractActivityId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/(?:activities|workshops)\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

function extractSessionId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/\/sessions\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : null;
}

export async function GET(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;
  const now = new Date();

  const list = await db.notification.findMany({
    where: {
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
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
    const t = parseTarget(n.target);
    if (t.userIds.length > 0 && !t.userIds.includes(user.id)) return false;
    if (user.profile) {
      if (t.grades.length > 0 && !t.grades.includes(user.profile.grade)) return false;
      if (t.sections.length > 0 && !t.sections.includes(user.profile.section)) return false;
      if (t.genders.length > 0 && !t.genders.includes(user.profile.gender)) return false;
    }
    return true;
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
        sessionId: extractSessionId(primaryUrl),
        buttons: buttons.map((b) => ({
          label: b.label,
          url: b.url,
          activityId: extractActivityId(b.url),
          sessionId: extractSessionId(b.url),
        })),
        pinned: n.pinned,
        read: n.reads.length > 0,
        createdAt: n.createdAt.toISOString(),
      };
    }),
  });
}
