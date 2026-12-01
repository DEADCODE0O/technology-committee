import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isValidArabicFullName, normalizeArabicName, normalizePhone } from "@/lib/validation";
import { validateRegistrationEmail } from "@/lib/email-domains";
import { jsonErr, jsonOk } from "@/lib/mobile-auth";
import { ROLES } from "@/lib/constants";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      email?: string;
      password?: string;
      fullName?: string;
      phone?: string;
      grade?: string;
      section?: string;
      gender?: string;
    };

    const email = (body.email || "").trim().toLowerCase();
    const emailCheck = validateRegistrationEmail(email);
    if (!emailCheck.ok) return jsonErr(emailCheck.error || "بريد إلكتروني غير صالح", 400);

    const password = body.password || "";
    if (password.length < 8) {
      return jsonErr("كلمة المرور يجب أن تكون 8 أحرف على الأقل", 400);
    }

    const fullName = normalizeArabicName(body.fullName || "");
    if (!isValidArabicFullName(fullName)) {
      return jsonErr("يرجى كتابة الاسم الثلاثي أو الرباعي باللغة العربية فقط (بدون أحرف إنجليزية أو أرقام)", 400);
    }

    const phone = normalizePhone(body.phone || "");
    if (!/^01[0125]\d{8}$/.test(phone)) {
      return jsonErr("رقم الهاتف غير صحيح — أدخل 11 رقمًا يبدأ بـ 01", 400);
    }

    const grade = ["FIRST", "SECOND", "THIRD", "FOURTH"].includes(body.grade || "")
      ? body.grade!
      : "FIRST";
    const section = ["IS", "COMMERCIAL", "TOURISM", "LANGS"].includes(body.section || "")
      ? body.section!
      : "IS";
    const gender = ["MALE", "FEMALE"].includes(body.gender || "") ? body.gender! : "MALE";

    const existing = await db.user.findUnique({ where: { email }, include: { profile: true } });
    if (existing?.profile && existing.status === "ACTIVE") {
      if (existing.provider === "GOOGLE") {
        return jsonErr("هذا البريد مسجّل بالفعل بحساب Google — استخدم زر المتابعة بـ Google", 400);
      }
      return jsonErr("هذا البريد مسجّل بالفعل — يمكنك تسجيل الدخول مباشرة", 400);
    }

    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supaAnon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    const supaAdmin = getSupabaseAdmin();
    if (!supaUrl || !supaAnon) {
      return jsonErr("إعدادات المصادقة غير مكتملة على السيرفر", 500);
    }

    let finalUserId: string | null = existing?.id ?? null;

    if (supaAdmin) {
      const { data: created, error: createErr } = await supaAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: false,
        user_metadata: { full_name: fullName, app_name: "Spark" },
      });
      if (created?.user) {
        finalUserId = created.user.id;
      } else if (/already|exists/i.test(createErr?.message || "")) {
        const raw = await db.$queryRawUnsafe<{ id: string }[]>(
          `SELECT id FROM auth.users WHERE lower(email) = lower($1) LIMIT 1`,
          email
        );
        if (raw?.[0]?.id) {
          finalUserId = raw[0].id;
          await supaAdmin.auth.admin
            .updateUserById(finalUserId, { password, email_confirm: false })
            .catch(() => {});
        }
      }
    }

    if (!finalUserId) {
      return jsonErr("تعذّر إنشاء الحساب حاليًا — حاول مرة أخرى", 500);
    }

    // حفظ المستخدم وملفه بحالة PENDING_VERIFICATION حتى يؤكد كود الـ OTP
    await db.user.upsert({
      where: { id: finalUserId },
      create: {
        id: finalUserId,
        email,
        provider: "EMAIL",
        role: ROLES.STUDENT,
        status: "PENDING_VERIFICATION",
        profile: {
          create: {
            fullName,
            phone,
            phoneVerified: true,
            grade,
            section,
            gender,
          },
        },
      },
      update: {
        status: "PENDING_VERIFICATION",
        profile: {
          upsert: {
            create: { fullName, phone, phoneVerified: true, grade, section, gender },
            update: { fullName, phone, grade, section, gender },
          },
        },
      },
    });

    // إرسال كود OTP المكون من 6 أرقام عبر Supabase Auth
    await fetch(`${supaUrl}/auth/v1/resend`, {
      method: "POST",
      headers: { apikey: supaAnon, "Content-Type": "application/json" },
      body: JSON.stringify({ type: "signup", email }),
    }).catch(() => {});

    return jsonOk({
      needsVerification: true,
      email,
      message: "تم إرسال رمز التحقق (6 أرقام) إلى بريدك الإلكتروني ✅",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر إنشاء الحساب", 500);
  }
}
