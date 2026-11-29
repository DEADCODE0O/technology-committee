import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { deleteSupabaseStorageObjects } from "@/lib/supabase/storage";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as {
      presetUrl?: string | null;
      base64?: string | null;
      mimeType?: string | null;
    };

    // 1) إزالة الصورة أو اختيار شخصية جاهزة
    if (body.presetUrl !== undefined && body.presetUrl !== null && !body.base64) {
      const val = body.presetUrl.trim();
      const nextUrl = val === "INITIALS" || val === "" ? null : val;
      await db.user.update({ where: { id: user.id }, data: { avatarUrl: nextUrl } });
      purgeCacheTag(`user-${user.id}`);
      purgeCacheTag("leaderboard");
      return jsonOk({ avatarUrl: nextUrl, message: "تم تحديث الصورة الرمزية بنجاح" });
    }

    // 2) رفع صورة مضغوطة من هاتف الطالب إلى Supabase Storage
    if (!body.base64) return jsonErr("لم يتم إرسال صورة صالحة", 400);
    const bytes = Buffer.from(body.base64, "base64");
    if (bytes.length === 0 || bytes.length > 220 * 1024) {
      return jsonErr("حجم الصورة كبير جدًا — يجب أن يكون أقل من 200 كيلوبايت", 400);
    }

    const mime = body.mimeType || "image/jpeg";
    const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
    const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const bucket = process.env.SUPABASE_BUCKET || "avatars";

    if (!supabaseUrl || !serviceKey) {
      return jsonErr("خدمة تخزين الصور غير مهيأة حاليًا", 500);
    }

    const fileBase = `user-${user.id}`;
    const storagePath = `user-avatars/${fileBase}.${ext}`;
    const uploadRes = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/${bucket}/${storagePath}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          "Content-Type": mime,
          "x-upsert": "true",
          "cache-control": "public, max-age=31536000, immutable",
        },
        body: new Uint8Array(bytes),
      }
    );

    if (!uploadRes.ok) {
      return jsonErr("تعذّر رفع الصورة للتخزين السحابي", 500);
    }

    const oldPaths = (["webp", "jpg", "png", "gif"] as const)
      .filter((e) => e !== ext)
      .map((e) => `user-avatars/${fileBase}.${e}`);
    await deleteSupabaseStorageObjects(oldPaths, bucket).catch(() => {});

    const finalUrl = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${storagePath}?v=${Date.now()}`;
    await db.user.update({ where: { id: user.id }, data: { avatarUrl: finalUrl } });
    purgeCacheTag(`user-${user.id}`);
    purgeCacheTag("leaderboard");

    return jsonOk({ avatarUrl: finalUrl, message: "تم تحديث صورتك الشخصية بنجاح 📸" });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر تحديث الصورة", 500);
  }
}
