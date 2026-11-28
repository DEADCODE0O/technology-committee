import type { DocBrandingDefaults } from "./types";

// ═══════════════════════════════════════════════════════════════
//  الهوية الرسمية الافتراضية للمستندات الورقية المطبوعة للمعهد
//  (خاصة بلوحة الإدارة فقط — الشعار يُقدم عبر مسار /api/admin/doc-logo المحمي)
// ═══════════════════════════════════════════════════════════════

export const DOC_BRAND_COLORS = {
  primary: "#0D1117",
  primarySoft: "#1A1F2B",
  gold: "#D4AF37",
  goldLight: "#F5C542",
  goldDeep: "#996515",
  border: "#CBD5E1",
  text: "#0D1117",
  textMuted: "#334155",
  textSubtle: "#64748B",
} as const;

export const DOC_BRAND_LOGO_URL = "/api/admin/doc-logo";

export function getDefaultAcademicYear(refDate: Date = new Date()): string {
  const year = refDate.getFullYear();
  const month = refDate.getMonth() + 1;
  // العام الأكاديمي المصري يبدأ من سبتمبر
  const startYear = month >= 9 ? year : year - 1;
  return `${startYear} / ${startYear + 1}`;
}

export const DEFAULT_DOC_BRANDING: DocBrandingDefaults = {
  institute: "المعهد العالي للدراسات النوعية",
  department: "إدارة الأنشطة الطلابية",
  committee: "اللجنة التكنولوجية",
  academicYear: "2026 / 2027",
  logoSrc: DOC_BRAND_LOGO_URL,
  rightRole: "رائد عام الأنشطة الطلابية",
  rightName: "م / مديحة البطران",
  leftRole: "رائد اللجنة التكنولوجية",
  leftName: "د / بسمة أحمد",
};

export const DOC_BRANDING_SETTING_KEY = "doc_branding_defaults";
