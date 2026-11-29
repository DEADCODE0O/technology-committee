"use server";

import { requireActionUser } from "@/lib/auth";
import { MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import { sendPushBroadcast } from "@/lib/push/web-push-server";

export async function sendAdminPushBroadcastAction(input: {
  title: string;
  body: string;
  url?: string;
}): Promise<{ ok: boolean; sent?: number; cleaned?: number; error?: string }> {
  try {
    const admin = await requireActionUser(MODULES.NOTIFICATIONS, "manage");
    const title = (input.title || "").trim();
    const body = (input.body || "").trim();
    if (title.length < 2 || body.length < 2) {
      return { ok: false, error: "أدخل عنوان ونص الإشعار" };
    }

    const res = await sendPushBroadcast({
      title,
      body,
      url: (input.url || "/activities").trim() || "/activities",
    });

    await logAudit({
      actor: admin,
      action: "PUSH_BROADCAST_SENT",
      entity: "PUSH_SUBSCRIPTION",
      summary: `إرسال إشعار موبايل فوري: «${title}» (وصل إلى ${res.sent} جهاز)`,
    });

    return { ok: true, sent: res.sent, cleaned: res.cleaned };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "تعذّر إرسال الإشعار" };
  }
}
