import { NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { sendPushBroadcast } from "@/lib/push/web-push-server";
import { createNotificationForUsers } from "@/lib/notifications";
import { DEFAULT_TARGET } from "@/lib/targeting";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const admin = auth.user;

  try {
    const body = (await req.json()) as {
      title?: string;
      body?: string;
      url?: string;
      pinInApp?: boolean;
    };
    const title = (body.title || "").trim();
    const message = (body.body || "").trim();
    if (title.length < 2 || message.length < 2) {
      return jsonErr("أدخل عنوانًا ومحتوى مناسبين للإشعار", 400);
    }

    const [pushRes] = await Promise.all([
      sendPushBroadcast({
        title,
        body: message,
        url: body.url || "/panel",
      }).catch(() => ({ sent: 0, failed: 0, cleaned: 0 })),
      createNotificationForUsers({
        type: "ANNOUNCEMENT",
        title,
        body: message,
        target: DEFAULT_TARGET,
        createdById: admin.id,
        pinned: Boolean(body.pinInApp),
      }).catch(() => null),
    ]);

    purgeCacheTag("notifications");
    revalidatePath("/admin/notifications");
    revalidatePath("/panel");
    revalidatePath("/notifications");

    return jsonOk({
      push: pushRes,
      message: `تم إرسال الإشعار بنجاح (وصل لـ ${pushRes.sent} جهاز مشترك + تنبيه داخل التطبيق)`,
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إرسال الإشعار", 500);
  }
}
