import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { getMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

/**
 * نقطة مزامنة الإشعارات الخلفية لتطبيق أندرويد (WorkManager)
 * تعمل مجانًا 100% عبر كوكي الجلسة أو Bearer Token، وترجع الإشعارات الجديدة
 * + تنبيه الورش المفتوحة القادمة لتصل للطالب حتى لو التطبيق مغلق!
 */
export async function GET(req: NextRequest) {
  try {
    const user = (await getMobileUser(req)) || (await getCurrentUser());
    const sinceParam = req.nextUrl.searchParams.get("since");
    const sinceDate = sinceParam ? new Date(sinceParam) : new Date(Date.now() - 24 * 3600 * 1000);
    const validSince = isNaN(sinceDate.getTime())
      ? new Date(Date.now() - 24 * 3600 * 1000)
      : sinceDate;

    const notifications = await db.notification.findMany({
      where: {
        createdAt: { gt: validSince },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: {
        id: true,
        title: true,
        body: true,
        target: true,
        createdAt: true,
      },
    });

    const items: Array<{
      id: string;
      title: string;
      body: string;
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
        title: n.title,
        body: n.body || "افتح تطبيق النهاية والبداية لمعرفة التفاصيل",
        url: "/notifications",
        createdAt: n.createdAt.toISOString(),
      });
    }

    // إشعار تلقائي للورش الجديدة المنشورة بعد آخر فحص
    const recentWorkshops = await db.activity.findMany({
      where: {
        publish: "PUBLISHED",
        createdAt: { gt: validSince },
      },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, title: true, createdAt: true },
    });

    for (const w of recentWorkshops) {
      items.push({
        id: `ws-${w.id}`,
        title: `ورشة جديدة متاحة للتسجيل! 🚀`,
        body: `تم فتح التسجيل في «${w.title}» — احجز مكانك الآن قبل اكتمال العدد`,
        url: `/activities/${w.id}`,
        createdAt: w.createdAt.toISOString(),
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
