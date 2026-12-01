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

/**
 * نقطة مزامنة الإشعارات الفورية والخلفية لتطبيق Starting (البداية)
 * ترجع الإشعارات الجديدة + الأنشطة/الورش المنشورة حديثًا (حتى لو كانت مسودة ونُشرت للتو!)
 * مع صورة البوستر ونوع التنبيه للعرض الاحترافي في أندرويد وداخل التطبيق.
 */
export async function GET(req: NextRequest) {
  try {
    const user = (await getMobileUser(req)) || (await getCurrentUser());
    const sinceParam = req.nextUrl.searchParams.get("since");
    const sinceDate = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 24 * 3600 * 1000);
    const validSince = isNaN(sinceDate.getTime())
      ? new Date(Date.now() - 24 * 3600 * 1000)
      : sinceDate;

    const [notifications, recentWorkshops] = await Promise.all([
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
        activityId: null,
        url: "/notifications",
        createdAt: n.createdAt.toISOString(),
      });
    }

    for (const w of recentWorkshops) {
      const kindWord = w.type === "COURSE" ? "كورس جديد" : w.type === "EVENT" ? "فعالية جديدة" : "ورشة جديدة";
      items.push({
        id: `ws-${w.id}`,
        kind: "WORKSHOP",
        title: `${kindWord}: ${w.title}`,
        body: "التسجيل متاح الآن في تطبيق Starting — احجز مقعدك قبل اكتمال العدد!",
        imageUrl: absImageUrl(w.image),
        activityId: w.id,
        url: `/activities/${w.id}`,
        createdAt: w.updatedAt.toISOString(),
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
