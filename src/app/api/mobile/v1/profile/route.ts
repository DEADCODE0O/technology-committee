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
      phone?: string;
      grade?: string;
      section?: string;
      gender?: string;
      studentCode?: string;
    };

    const fullName = (body.fullName || "").trim();
    if (!isValidArabicFullName(fullName)) {
      return jsonErr("يرجى إدخال الاسم الثلاثي أو الرباعي باللغة العربية بشكل صحيح");
    }

    const phone = normalizePhone(body.phone || "");
    if (!/^01[0125]\d{8}$/.test(phone)) {
      return jsonErr("يرجى إدخال رقم هاتف مصري صحيح يبدأ بـ 01");
    }

    const validGrades = ["FIRST", "SECOND", "THIRD", "FOURTH"];
    const validSections = ["IS", "COMMERCIAL", "TOURISM", "LANGS"];
    const validGenders = ["MALE", "FEMALE"];

    const grade = validGrades.includes(body.grade || "") ? body.grade! : "FIRST";
    const section = validSections.includes(body.section || "") ? body.section! : "IS";
    const gender = validGenders.includes(body.gender || "") ? body.gender! : "MALE";
    const studentCode = (body.studentCode || "").trim() || null;

    const profile = await db.studentProfile.upsert({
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
    });

    return jsonOk({ profile });
  } catch (err) {
    return jsonErr(err instanceof Error ? err.message : "تعذّر حفظ بيانات الملف", 500);
  }
}
