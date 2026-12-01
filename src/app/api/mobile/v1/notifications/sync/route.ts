import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getMobileUser } from "@/lib/mobile-auth";
import { resolveImageSrc } from "@/lib/links";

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

export async function GET(req: NextRequest) {
  try {
    const user = (await getMobileUser(req)) || (await getCurrentUser());
    const sinceParam = req.nextUrl.searchParams.get("since");
    const sinceDate = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 24 * 3600 * 1000);
    const validSince = isNaN(sinceDate.getTime())
      ? new Date(Date.now() - 24 * 3600 * 1000)
      : sinceDate;

    const [notifications, recentWorkshops, recentPosts] = await Promise.all([
      db.notification.findMany({
        where: { createdAt: { gt: validSince } },
        orderBy: { createdAt: "desc" },
        take: 15,
        select: {
          id: true,
          type: true,
          title: true,
          body: true,
          imageUrl: true,
          ctaUrl: true,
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
    ]);

    const items: Array<{
      id: string;
      kind: string;
      title: string;
      body: string;
      imageUrl: string | null;
      activityId: string | null;
      url: string;
      createdAt: string;
    }> = [];

    for (const n of notifications) {
      let allowed = true;
      if (n.target) {
        try {
          const t = JSON.parse(n.target) as { userIds?: string[] };
          if (Array.isArray(t.userIds) && t.userIds.length > 0) {
            allowed = Boolean(user && t.userIds.includes(user.id));
          }
        } catch {
          allowed = true;
        }
      }
      if (!allowed) continue;
      items.push({
        id: n.id,
        kind: n.type || "INFO",
        title: n.title,
        body: n.body || "افتح تطبيق Starting (البداية) لمعرفة التفاصيل",
        imageUrl: absImageUrl(n.imageUrl),
        activityId: extractActivityId(n.ctaUrl),
        url: n.ctaUrl || "/notifications",
        createdAt: n.createdAt.toISOString(),
      });
    }

    for (const w of recentWorkshops) {
      const kindWord = w.type === "COURSE" ? "كورس جديد" : w.type === "EVENT" ? "فعالية جديدة" : "ورشة جديدة";
      items.push({
        id: `ws-${w.id}`,
        kind: "WORKSHOP",
        title: `${kindWord}: ${w.title}`,
        body: "التسجيل متاح الآن في Starting — احجز مقعدك قبل اكتمال العدد!",
        imageUrl: absImageUrl(w.image),
        activityId: w.id,
        url: `/activities/${w.id}`,
        createdAt: w.updatedAt.toISOString(),
      });
    }

    for (const p of recentPosts) {
      items.push({
        id: `post-${p.id}`,
        kind: "POST",
        title: `منشور جديد: ${p.title}`,
        body: p.body.slice(0, 140),
        imageUrl: absImageUrl(p.imageUrl),
        activityId: null,
        url: "/community",
        createdAt: p.createdAt.toISOString(),
      });
    }

    return NextResponse.json({
      ok: true,
      serverTime: new Date().toISOString(),
      count: items.length,
      items,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "sync error", items: [] },
      { status: 500 }
    );
  }
}
