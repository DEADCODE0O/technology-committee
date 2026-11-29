// ═══════════════════════════════════════════════════════════════
//  بوابة البيانات الإلزامية (نسخة خفيفة لـ +10,000 طالب)
//  • تعتمد على كاش إعداد كود الطالب فقط (0 استعلامات في 99% من الزيارات)
//  • أُلغي مسح جدول DataRequest و findTargetedStudentIds المكلف نهائيًا
// ═══════════════════════════════════════════════════════════════

import "server-only";
import type { SessionUser } from "@/lib/auth";
import { getStudentCodeConfig } from "@/lib/platform";

export type MandatoryDataRequest = {
  id: string;
  title: string;
  description: string | null;
  deadline: Date | null;
  fields: { id: string; label: string; type: string; options?: string[]; required?: boolean }[];
};

export type StudentGate = {
  blocked: boolean;
  needsStudentCode: boolean;
  codeHint: string;
  codePattern: string;
  mandatoryRequests: MandatoryDataRequest[];
};

export async function getStudentGate(user: SessionUser): Promise<StudentGate> {
  const empty: StudentGate = {
    blocked: false,
    needsStudentCode: false,
    codeHint: "",
    codePattern: "",
    mandatoryRequests: [],
  };

  try {
    if (!user.profile) return empty;
    const codeConfig = await getStudentCodeConfig();
    const needsStudentCode =
      codeConfig.requiredGrades.includes(user.profile.grade) && !user.profile.studentCode;

    return {
      blocked: needsStudentCode,
      needsStudentCode,
      codeHint: codeConfig.hint,
      codePattern: codeConfig.pattern,
      mandatoryRequests: [],
    };
  } catch (gateErr) {
    console.warn("[getStudentGate] error:", gateErr);
    return empty;
  }
}
