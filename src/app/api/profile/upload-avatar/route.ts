import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { deleteSupabaseStorageObjects } from "@/lib/supabase/storage";
import { rateLimit, clientIp, waitMessage } from "@/lib/rate-limit";

// ═══════════════════════════════════════════════════════════════
//  POST /api/profile/upload-avatar — رفع صورة شخصية مضغوطة للطالب
//  حد أقصى 150KB (WebP 256×256) + حذف الصيغ القديمة لحماية باقة Supabase المجانية
// ═══════════════════════════════════════════════════════════════

const MAX_SIZE = 150 * 1024; // 150KB حد أقصى (العميل يضغطها إلى ~15-30KB WebP)

const SIGNATURES = [
  { ext: "webp", mime: "image/webp", bytes: [0x52, 0x49, 0x46, 0x46] },
  { ext: "jpg", mime: "image/jpeg", bytes: [0xff, 0xd8, 0xff] },
  { ext: "png", mime: "image/png", bytes: [0x89, 0x50, 0x4e, 0x47] },
  { ext: "gif", mime: "image/gif", bytes: [0x47, 0x49, 0x46, 0x38] },
] as const;

function detectImage(bytes: Uint8Array) {
  for (const sig of SIGNATURES) {
    if (bytes.length < sig.bytes.length) continue;
    if (!sig.bytes.every((b, i) => bytes[i] === b)) continue;
    if (sig.ext === "webp") {
      if (bytes.length < 12) continue;
      if (String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]) !== "WEBP") continue;
    }
    return sig;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const ip = clientIp(req.headers);
  const limit = rateLimit(`avatar-upload:${ip}`, 20, 60 * 60 * 1000);
  if (!limit.ok) {
    return NextResponse.json({ error: waitMessage(limit.retryAfterSec) }, { status: 429 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "طلب غير صالح" }, { status: 400 });
  }

  const file = form.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "لم يتم اختيار صورة للرفع" }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_SIZE) {
    return NextResponse.json(
      { error: "حجم الصورة يجب ألا يتجاوز 150 كيلوبايت لحماية خطة التخزين المجانية" },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = detectImage(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: "الصيغ المدعومة فقط: WEBP · JPG · PNG · GIF" },
      { status: 415 }
    );
  }

  // اسم ومسار ثابت ومحدد لكل مستخدم (ملف واحد فقط لكل طالب بدلاً من التراكم العشوائي)
  const userFileBase = `user-${user.id}`;
  const fileName = `${userFileBase}.${detected.ext}`;
  const timestamp = Date.now();
  let finalUrl = "";

  // 1) محاولة الرفع على Supabase Storage مع استبدال الملف القديم (x-upsert)
  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const bucket = process.env.SUPABASE_BUCKET || "avatars";

  if (supabaseUrl && serviceKey) {
    try {
      const storagePath = `user-avatars/${fileName}`;
      const res = await fetch(
        `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/${bucket}/${storagePath}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            "Content-Type": detected.mime,
            "x-upsert": "true", // استبدال فوري للملف القديم لعدم استهلاك مساحة التخزين المجانية
            "cache-control": "public, max-age=31536000, immutable",
          },
          body: bytes,
        }
      );

      if (res.ok) {
        // حذف أي صيغ سابقة لنفس الطالب من Supabase Storage (مثل png/jpg قديمة) لمنع تراكم ملفات يتيمة
        const oldPaths = (["webp", "jpg", "png", "gif"] as const)
          .filter((ext) => ext !== detected.ext)
          .map((ext) => `user-avatars/${userFileBase}.${ext}`);
        await deleteSupabaseStorageObjects(oldPaths, bucket).catch(() => {});

        // نضع معامل كاش بستر حتى يتم تحديث الصورة فوراً في المتصفح
        finalUrl = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${bucket}/${storagePath}?v=${timestamp}`;
      }
    } catch {
      // الرجوع للتخزين المحلي في حال حدوث أي انقطاع في التخزين السحابي
      finalUrl = "";
    }
  }

  // 2) التخزين المحلي الاحتياطي (تنظيف أي ملف سابق لنفس المستخدم)
  if (!finalUrl) {
    try {
      const uploadsDir = path.join(process.cwd(), "uploads");
      await mkdir(uploadsDir, { recursive: true });

      // تنظيف أي صورة قديمة لنفس المستخدم لتوفير المساحة
      const exts = ["webp", "jpg", "png", "gif"];
      for (const e of exts) {
        try {
          const { unlink } = await import("fs/promises");
          await unlink(path.join(uploadsDir, `${userFileBase}.${e}`));
        } catch {
          // الملف غير موجود - لا مشكلة
        }
      }

      await writeFile(path.join(uploadsDir, fileName), bytes);
      finalUrl = `/api/uploads/${fileName}?v=${timestamp}`;
    } catch (err) {
      console.error("Local avatar save error:", err);
      return NextResponse.json({ error: "تعذر حفظ الصورة على السيرفر" }, { status: 500 });
    }
  }

  // حفظ مسار الرابط الصغير فقط (~80 حرفاً) في قاعدة البيانات (حجم يكاد لا يذكر لحماية 500MB)
  await db.user.update({
    where: { id: user.id },
    data: { avatarUrl: finalUrl },
  });
  purgeCacheTag(`user-${user.id}`);

  return NextResponse.json({
    ok: true,
    url: finalUrl,
    message: "تم رفع صورتك الشخصية وتعيينها بنجاح مع الحفاظ على سرعة وأداء الحساب! 📸",
  });
}
