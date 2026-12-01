"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireActionUser } from "@/lib/auth";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import { DEFAULT_TARGET } from "@/lib/targeting";
import { safeExternalUrl } from "@/lib/links";
import { sendPushBroadcast } from "@/lib/push/web-push-server";

export async function sendAdminPushBroadcastAction(input: {
  title: string;
  body: string;
  url?: string;
}): Promise<{ ok: boolean; id?: string; reached?: number; sent?: number; cleaned?: number; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.NOTIFICATIONS, "manage");
    const title = (input.title || "").trim();
    const body = (input.body || "").trim();
    if (title.length < 2 || body.length < 2) {
      return { ok: false, error: "أدخل عنوان ونص الإشعار (حرفان على الأقل)" };
    }

    const rawUrl = (input.url || "/notifications").trim() || "/notifications";
    const safeUrl = safeExternalUrl(rawUrl);
    const finalUrl = safeUrl === "#" ? "/notifications" : safeUrl;

    // 1) حفظ الإشعار في قاعدة البيانات ليصل فورًا لتطبيق Spark (Android) ومركز إشعارات المنصة
    const [notification, studentsCount] = await Promise.all([
      db.notification.create({
        data: {
          type: "ANNOUNCEMENT",
          pinned: false,
          title: title.slice(0, 140),
          body: body.slice(0, 2000),
          ctaLabel: finalUrl !== "/notifications" ? "فتح التفاصيل" : null,
          ctaUrl: finalUrl !== "/notifications" ? finalUrl : null,
          ctaNewTab: finalUrl.startsWith("http"),
          target: JSON.stringify(DEFAULT_TARGET),
          createdById: admin.id,
        },
      }),
      db.user.count({ where: { role: "STUDENT", status: "ACTIVE" } }),
    ]);

    purgeCacheTag("notifications");

    // 2) بث فوري عبر Web Push لكل أجهزة المتصفح و iPhone PWA المشتركة
    const res = await sendPushBroadcast({
      title,
      body,
      url: finalUrl,
    }).catch(() => ({ sent: 0, failed: 0, cleaned: 0 }));

    await logAudit({
      actor: admin,
      action: "PUSH_BROADCAST_SENT",
      entity: "NOTIFICATION",
      entityId: notification.id,
      summary: `إرسال إشعار فوري للجميع: «${title}» (${studentsCount} طالب + ${res.sent} متصفح مشترك)`,
    });

    revalidatePath("/admin/notifications");
    revalidatePath("/panel");
    revalidatePath("/notifications");

    return {
      ok: true,
      id: notification.id,
      reached: studentsCount,
      sent: res.sent,
      cleaned: res.cleaned,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر إرسال الإشعار" };
  }
}
