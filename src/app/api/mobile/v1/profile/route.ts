import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { normalizePhone, isValidArabicFullName, normalizeArabicName } from "@/lib/validation";
import { jsonErr, jsonOk, requireMobileUser } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await requireMobileUser(req);
  if (auth.error) return auth.error;
  const user = auth.user;

  try {
    const body = (await req.json()) as {
      fullName?: string;
      displayName?: string;
      username?: string;
      bio?: string;
      phone?: string;
      grade?: string;
      section?: string;
      gender?: string;
      studentCode?: string;
    };

    const hasExistingProfile = Boolean(user.profile);

    // إذا كان لدى الطالب ملف رسمي بالفعل: يُسمح فقط بتعديل (الاسم الظاهر، @username، النبذة، ورقم الهاتف)
    // وتبقى البيانات الأكاديمية الرسمية (الاسم الرسمي، الفرقة، الشعبة، النوع، كود الطالب) محمية من التعديل!
    const phone = normalizePhone(body.phone || user.profile?.phone || "");
    if (!/^01[0125]\d{8}$/.test(phone)) {
      return jsonErr("يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 01");
    }

    const userUpdates: { displayName?: string | null; username?: string | null; bio?: string | null } = {};
    if (body.displayName !== undefined) {
      userUpdates.displayName = body.displayName.trim().slice(0, 60) || null;
    }
    if (body.bio !== undefined) {
      userUpdates.bio = body.bio.trim().slice(0, 160) || null;
    }
    if (body.username !== undefined) {
      const cleanUser = body.username.trim().replace(/^@+/, "").toLowerCase();
      if (cleanUser.length > 0) {
        if (!/^[a-z0-9._]{3,24}$/.test(cleanUser)) {
          return jsonErr("اسم المستخدم يجب أن يكون من 3 إلى 24 حرفًا إنجليزيًا أو أرقامًا فقط");
        }
        const clash = await db.user.findFirst({
          where: { username: cleanUser, id: { not: user.id } },
          select: { id: true },
        });
        if (clash) return jsonErr("اسم المستخدم مستخدم بالفعل — اختر اسمًا آخر");
        userUpdates.username = cleanUser;
      } else {
        userUpdates.username = null;
      }
    }

    if (hasExistingProfile) {
      const [profile] = await Promise.all([
        db.studentProfile.update({
          where: { userId: user.id },
          data: { phone },
        }),
        Object.keys(userUpdates).length > 0
          ? db.user.update({ where: { id: user.id }, data: userUpdates })
          : Promise.resolve(null),
      ]);
      return jsonOk({ profile, message: "تم حفظ التعديلات بنجاح ✅" });
    }

    // إكمال الملف لأول مرة (مثلاً بعد دخول Google لأول مرة)
    const fullName = normalizeArabicName(body.fullName || "");
    if (!isValidArabicFullName(fullName)) {
      return jsonErr("يرجى إدخال الاسم الثلاثي أو الرباعي باللغة العربية فقط بدون أحرف إنجليزية");
    }
    const validGrades = ["FIRST", "SECOND", "THIRD", "FOURTH"];
    const validSections = ["IS", "COMMERCIAL", "TOURISM", "LANGS"];
    const validGenders = ["MALE", "FEMALE"];
    const grade = validGrades.includes(body.grade || "") ? body.grade! : "FIRST";
    const section = validSections.includes(body.section || "") ? body.section! : "IS";
    const gender = validGenders.includes(body.gender || "") ? body.gender! : "MALE";
    const studentCode = (body.studentCode || "").trim() || null;

    const [profile] = await Promise.all([
      db.studentProfile.create({
        data: {
          userId: user.id,
          fullName,
          phone,
          phoneVerified: true,
          grade,
          section,
          gender,
          studentCode,
        },
      }),
      Object.keys(userUpdates).length > 0
        ? db.user.update({ where: { id: user.id }, data: userUpdates })
        : Promise.resolve(null),
    ]);

    return jsonOk({ profile, message: "تم إكمال ملفك الشخصي بنجاح ✅" });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر حفظ بيانات الملف", 500);
  }
}
