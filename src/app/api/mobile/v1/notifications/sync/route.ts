import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getMobileUser } from "@/lib/mobile-auth";
import { parseNotificationButtons, resolveImageSrc } from "@/lib/links";
import { parseTarget } from "@/lib/targeting";

export const dynamic = "force-dynamic";

const WEB_ORIGIN = "https://end-and-beginning.vercel.app";

function absImageUrl(raw: string | null | undefined): string | null {
  const src = resolveImageSrc(raw);
  if (!src) return null;
  return src.startsWith("http") ? src : `${WEB_ORIGIN}${src}`;
}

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
  try {
    const user = (await getMobileUser(req)) || (await getCurrentUser());
    const sinceParam = req.nextUrl.searchParams.get("since");
    const now = new Date();
    const parsedSince = sinceParam ? new Date(sinceParam) : new Date(now.getTime() - 24 * 3600 * 1000);
    // هامش أمان 90 ثانية للخلف لمنع ضياع أي إشعار بسبب فرق التوقيت بين Vercel و Postgres (التطبيق يمنع التكرار بـ seen_ids)
    const validSince = isNaN(parsedSince.getTime())
      ? new Date(now.getTime() - 24 * 3600 * 1000)
      : new Date(parsedSince.getTime() - 90 * 1000);

    const [notifications, recentWorkshops, recentPosts, unreadDms] = await Promise.all([
      db.notification.findMany({
        where: {
          createdAt: { gt: validSince },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        orderBy: { createdAt: "desc" },
        take: 20,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          imageUrl: true,
          buttons: true,
          ctaLabel: true,
          ctaUrl: true,
          ctaNewTab: true,
          target: true,
          createdAt: true,
        },
      }),
      db.activity.findMany({
        where: {
          publish: "PUBLISHED",
          OR: [{ createdAt: { gt: validSince } }, { updatedAt: { gt: validSince } }],
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
        select: {
          id: true,
          title: true,
          type: true,
          image: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      db.communityPost.findMany({
        where: {
          status: "PUBLISHED",
          createdAt: { gt: validSince },
        },
        orderBy: { createdAt: "desc" },
        take: 3,
        select: {
          id: true,
          title: true,
          body: true,
          imageUrl: true,
          createdAt: true,
        },
      }),
      // رسائل الأصدقاء الجديدة غير المقروءة لعرضها بإشعارات شبيهة بالواتساب (MessagingStyle)
      user
        ? db.directMessage.findMany({
            where: {
              receiverId: user.id,
              readAt: null,
              deletedByReceiver: false,
              createdAt: { gt: validSince },
            },
            orderBy: { createdAt: "desc" },
            take: 10,
            include: {
              sender: {
                select: {
                  id: true,
                  email: true,
                  displayName: true,
                  avatarUrl: true,
                  profile: { select: { fullName: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
    ]);

    const items: Array<{
      id: string;
      kind: string;
      title: string;
      body: string;
      imageUrl: string | null;
      activityId: string | null;
      sessionId: string | null;
      peerId: string | null;
      peerName: string | null;
      peerAvatarUrl: string | null;
      url: string;
      createdAt: string;
    }> = [];

    for (const n of notifications) {
      let allowed = true;
      if (n.target) {
        const t = parseTarget(n.target);
        if (t.userIds.length > 0) {
          allowed = Boolean(user && t.userIds.includes(user.id));
        }
        if (allowed && user?.profile) {
          if (t.grades.length > 0 && !t.grades.includes(user.profile.grade)) allowed = false;
          if (t.sections.length > 0 && !t.sections.includes(user.profile.section)) allowed = false;
          if (t.genders.length > 0 && !t.genders.includes(user.profile.gender)) allowed = false;
        }
      }
      if (!allowed) continue;

      const btns = parseNotificationButtons(n.buttons, {
        ctaLabel: n.ctaLabel,
        ctaUrl: n.ctaUrl,
        ctaNewTab: n.ctaNewTab,
      });
      const primaryUrl = btns[0]?.url || n.ctaUrl || "/notifications";
      const actId =
        extractActivityId(primaryUrl) ||
        btns.map((b) => extractActivityId(b.url)).find(Boolean) ||
        null;
      const sesId =
        extractSessionId(primaryUrl) ||
        btns.map((b) => extractSessionId(b.url)).find(Boolean) ||
        null;

      items.push({
        id: n.id,
        kind: sesId || actId ? "WORKSHOP" : n.type || "INFO",
        title: n.title,
        body: n.body || "افتح تطبيق Spark لمعرفة التفاصيل",
        imageUrl: absImageUrl(n.imageUrl),
        activityId: actId,
        sessionId: sesId,
        peerId: null,
        peerName: null,
        peerAvatarUrl: null,
        url: primaryUrl,
        createdAt: n.createdAt.toISOString(),
      });
    }

    const existingActIds = new Set(items.map((x) => x.activityId).filter(Boolean));
    for (const w of recentWorkshops) {
      if (existingActIds.has(w.id)) continue;
      const kindWord = w.type === "COURSE" ? "كورس جديد" : w.type === "EVENT" ? "فعالية جديدة" : "ورشة جديدة";
      items.push({
        id: `ws-${w.id}`,
        kind: "WORKSHOP",
        title: `${kindWord}: ${w.title}`,
        body: "التسجيل متاح الآن في Spark — احجز مقعدك قبل اكتمال العدد!",
        imageUrl: absImageUrl(w.image),
        activityId: w.id,
        sessionId: null,
        peerId: null,
        peerName: null,
        peerAvatarUrl: null,
        url: `/activities/${w.id}`,
        createdAt: w.updatedAt.toISOString(),
      });
    }

    const existingUrls = new Set(items.map((x) => x.url));
    for (const p of recentPosts) {
      if (existingUrls.has(`/community#${p.id}`)) continue;
      items.push({
        id: `post-${p.id}`,
        kind: "POST",
        title: `📢 ${p.title}`,
        body: p.body.slice(0, 140),
        imageUrl: absImageUrl(p.imageUrl),
        activityId: null,
        sessionId: null,
        peerId: null,
        peerName: null,
        peerAvatarUrl: null,
        url: `/community#${p.id}`,
        createdAt: p.createdAt.toISOString(),
      });
    }

    // رسائل خاصة جديدة من الأصدقاء — بإشعارات MessagingStyle شبيهة بالواتساب
    for (const m of unreadDms) {
      const senderName =
        m.sender.profile?.fullName || m.sender.displayName || m.sender.email.split("@")[0];
      items.push({
        id: `dm-${m.id}`,
        kind: "MESSAGE",
        title: senderName,
        body: m.body,
        imageUrl: null,
        activityId: null,
        sessionId: null,
        peerId: m.senderId,
        peerName: senderName,
        peerAvatarUrl: absImageUrl(m.sender.avatarUrl),
        url: `/messages/${m.senderId}`,
        createdAt: m.createdAt.toISOString(),
      });
    }

    return NextResponse.json(
      {
        ok: true,
        serverTime: new Date().toISOString(),
        count: items.length,
        items,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        },
      }
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "sync error", items: [] },
      { status: 500 }
    );
  }
}
