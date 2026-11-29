import { NextResponse } from "next/server";
import { ensureVapidKeys } from "@/lib/push/web-push-server";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { publicKey } = await ensureVapidKeys();
    return NextResponse.json({ ok: true, publicKey });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to get VAPID key" },
      { status: 500 }
    );
  }
}
