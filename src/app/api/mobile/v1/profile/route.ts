import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { normalizePhone, isValidArabicFullName } from "@/lib/validation";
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

    const fullName = (body.fullName || user.profile?.fullName || "").trim();
    if (!isValidArabicFullName(fullName)) {
      return jsonErr("يرجى إدخال الاسم الثلاثي أو الرباعي باللغة العربية بشكل صحيح");
    }

    const phone = normalizePhone(body.phone || user.profile?.phone || "");
    if (!/^01[0125]\d{8}$/.test(phone)) {
      return jsonErr("يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 01");
    }

    const validGrades = ["FIRST", "SECOND", "THIRD", "FOURTH"];
    const validSections = ["IS", "COMMERCIAL", "TOURISM", "LANGS"];
    const validGenders = ["MALE", "FEMALE"];

    const grade = validGrades.includes(body.grade || "")
      ? body.grade!
      : user.profile?.grade || "FIRST";
    const section = validSections.includes(body.section || "")
      ? body.section!
      : user.profile?.section || "IS";
    const gender = validGenders.includes(body.gender || "")
      ? body.gender!
      : user.profile?.gender || "MALE";
    const studentCode =
      body.studentCode !== undefined
        ? body.studentCode.trim() || null
        : user.profile?.studentCode ?? null;

    // تحديث الحقول الاجتماعية (displayName / username / bio)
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

    const [profile] = await Promise.all([
      db.studentProfile.upsert({
        where: { userId: user.id },
        create: {
          userId: user.id,
          fullName,
          phone,
          phoneVerified: true,
          grade,
          section,
          gender,
          studentCode,
        },
        update: {
          fullName,
          phone,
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

    return jsonOk({
      profile,
      message: "تم حفظ تحديثات ملفك الشخصي بنجاح ✅",
    });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر حفظ بيانات الملف", 500);
  }
}
