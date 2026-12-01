import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: "verify" | "resend";
      email?: string;
      code?: string;
    };
    const email = (body.email || "").trim().toLowerCase();
    if (!email) return jsonErr("أدخل البريد الإلكتروني", 400);

    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supaUrl || !supaAnon) return jsonErr("خطأ في إعدادات السيرفر", 500);

    if (body.action === "resend") {
      const res = await fetch(`${supaUrl}/auth/v1/resend`, {
        method: "POST",
        headers: { apikey: supaAnon, "Content-Type": "application/json" },
        body: JSON.stringify({ type: "signup", email }),
      });
      if (!res.ok) return jsonErr("انتظر دقيقة قبل إعادة إرسال الرمز", 429);
      return jsonOk({ message: "تم إعادة إرسال رمز التحقق إلى بريدك الإلكتروني ✅" });
    }

    const token = (body.code || "").trim().replace(/\s+/g, "");
    if (!/^\d{6,8}$/.test(token)) {
      return jsonErr("أدخل رمز التحقق المكون من 6 أرقام بشكل صحيح", 400);
    }

    const res = await fetch(`${supaUrl}/auth/v1/verify`, {
      method: "POST",
      headers: { apikey: supaAnon, "Content-Type": "application/json" },
      body: JSON.stringify({ email, token, type: "signup" }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      user?: { id?: string; email?: string };
      error_description?: string;
      msg?: string;
    };

    if (!res.ok || !data.access_token) {
      return jsonErr("رمز التحقق غير صحيح أو منتهي الصلاحية — جرّب إعادة الإرسال", 400);
    }

    await db.user.updateMany({
      where: { email },
      data: { status: "ACTIVE" },
    });

    return jsonOk({
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? null,
      email,
      message: "تم توثيق بريدك الإلكتروني وتفعيل حسابك في Spark بنجاح 🎉",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر التحقق من الرمز", 500);
  }
}
