import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getMobileUser } from "@/lib/mobile-auth";
import { resolveImageSrc } from "@/lib/links";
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

    const [notifications, recentWorkshops, recentPosts] = await Promise.all([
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
      items.push({
        id: n.id,
        kind: n.type || "INFO",
        title: n.title,
        body: n.body || "افتح تطبيق Spark لمعرفة التفاصيل",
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
        body: "التسجيل متاح الآن في Spark — احجز مقعدك قبل اكتمال العدد!",
        imageUrl: absImageUrl(w.image),
        activityId: w.id,
        url: `/activities/${w.id}`,
        createdAt: w.updatedAt.toISOString(),
      });
    }

    // تجنّب تكرار إشعار المنشور إذا كان موجودًا بالفعل في جدول Notification
    const existingPostUrls = new Set(items.map((x) => x.url));
    for (const p of recentPosts) {
      if (existingPostUrls.has(`/community#${p.id}`)) continue;
      items.push({
        id: `post-${p.id}`,
        kind: "POST",
        title: `📢 ${p.title}`,
        body: p.body.slice(0, 140),
        imageUrl: absImageUrl(p.imageUrl),
        activityId: null,
        url: `/community#${p.id}`,
        createdAt: p.createdAt.toISOString(),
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
