import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const user = await getCurrentUser();
    const body = (await req.json()) as {
      platform?: "WEB" | "ANDROID_FCM";
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      fcmToken?: string;
    };

    const platform = body.platform === "ANDROID_FCM" ? "ANDROID_FCM" : "WEB";
    const endpoint =
      platform === "ANDROID_FCM"
        ? `fcm://${(body.fcmToken || "").trim()}`
        : (body.endpoint || "").trim();

    if (!endpoint || endpoint.length < 12) {
      return NextResponse.json({ ok: false, error: "Invalid push subscription" }, { status: 400 });
    }

    const ua = (req.headers.get("user-agent") || "").slice(0, 180);

    await db.pushSubscription.upsert({
      where: { endpoint },
      create: {
        userId: user?.id ?? null,
        platform,
        endpoint,
        p256dh: body.keys?.p256dh ?? null,
        auth: body.keys?.auth ?? null,
        fcmToken: body.fcmToken ?? null,
        userAgent: ua,
        lastUsedAt: new Date(),
      },
      update: {
        userId: user?.id ?? undefined,
        p256dh: body.keys?.p256dh ?? undefined,
        auth: body.keys?.auth ?? undefined,
        fcmToken: body.fcmToken ?? undefined,
        userAgent: ua,
        lastUsedAt: new Date(),
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to save subscription" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const body = (await req.json()) as { endpoint?: string };
    if (body.endpoint) {
      await db.pushSubscription.deleteMany({ where: { endpoint: body.endpoint } });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
