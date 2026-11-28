import type { DocParticipant } from "./types";

// ═══════════════════════════════════════════════════════════════
//  توحيد وتقسيم الشُّعب الأربع والفرق الدراسية للمستندات الرسمية
// ═══════════════════════════════════════════════════════════════

export interface DivisionGroup {
  id: string;
  name: string;
  shortName: string;
  rawNames: string[];
  participants: DocParticipant[];
  count: number;
  percentage: number;
}

export interface DivisionStats {
  totalCount: number;
  groups: DivisionGroup[];
}

function normalizeArabic(str: string): string {
  return (str || "")
    .trim()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[إأآا]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function formatGradeShort(rawGrade: string | null | undefined): string {
  if (!rawGrade) return "";
  const g = rawGrade.trim().toUpperCase();
  if (g === "FIRST") return "الأولى";
  if (g === "SECOND") return "الثانية";
  if (g === "THIRD") return "الثالثة";
  if (g === "FOURTH") return "الرابعة";
  return rawGrade.replace(/^الفرقة\s+/, "").trim();
}

export function formatSectionLabel(rawSection: string | null | undefined): string {
  if (!rawSection) return "";
  const s = rawSection.trim().toUpperCase();
  if (s === "IS") return "نظم المعلومات";
  if (s === "COMMERCIAL") return "علوم تجارية";
  if (s === "TOURISM") return "سياحة";
  if (s === "LANGS") return "لغات";
  return rawSection.trim();
}

export function getCanonicalDivisionName(raw: string): string {
  const norm = normalizeArabic(raw);
  if (!norm) return "شعبة عامة (غير محددة)";

  if (
    norm === "is" ||
    norm.includes("نظم") ||
    norm.includes("معلومات") ||
    norm.includes("حاسب") ||
    norm.includes("تكنولوجيا")
  ) {
    return "شعبة نظم المعلومات الإدارية";
  }

  if (
    norm === "tourism" ||
    norm.includes("سياح") ||
    norm.includes("فندق") ||
    norm.includes("ضياف") ||
    norm.includes("ارشاد")
  ) {
    return "شعبة الدراسات السياحية والفندقية";
  }

  if (
    norm === "langs" ||
    norm.includes("لغات") ||
    norm.includes("ترجم") ||
    norm.includes("انجليز") ||
    norm.includes("فرنس") ||
    norm.includes("السن")
  ) {
    return "شعبة اللغات والترجمة";
  }

  if (
    norm === "commercial" ||
    norm.includes("تجار") ||
    norm.includes("محاسب") ||
    norm.includes("اداره اعمال") ||
    norm.includes("مالي") ||
    norm.includes("تسويق")
  ) {
    return "شعبة العلوم التجارية";
  }

  const trimmed = raw.trim();
  if (trimmed.startsWith("شعبة")) return trimmed;
  return `شعبة ${trimmed}`;
}

export function getShortDivisionName(canonical: string): string {
  if (canonical.includes("نظم المعلومات")) return "نظم المعلومات";
  if (canonical.includes("السياحية")) return "سياحة وفنادق";
  if (canonical.includes("اللغات")) return "لغات وترجمة";
  if (canonical.includes("التجارية")) return "علوم تجارية";
  return canonical.replace(/^شعبة\s+/, "");
}

export function safeDocFilename(value: string): string {
  return (value || "مستند")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "")
    .replace(/\s+/g, "_")
    .replace(/_{2,}/g, "_")
    .slice(0, 80);
}

export function getDivisionFilename(divisionName: string, prefix = "طلب_نشاط"): string {
  return `${safeDocFilename(prefix)}_${safeDocFilename(divisionName)}.pdf`;
}

const PRIORITY_ORDER = [
  "شعبة نظم المعلومات الإدارية",
  "شعبة الدراسات السياحية والفندقية",
  "شعبة اللغات والترجمة",
  "شعبة العلوم التجارية",
];

export function groupParticipantsByDivision(
  participants: DocParticipant[]
): DivisionStats {
  const totalCount = participants.length;
  if (totalCount === 0) {
    return { totalCount: 0, groups: [] };
  }

  const map = new Map<
    string,
    { name: string; rawNames: Set<string>; participants: DocParticipant[] }
  >();

  participants.forEach((p) => {
    const raw = (p.division || "").trim();
    const canonical = getCanonicalDivisionName(raw);
    if (!map.has(canonical)) {
      map.set(canonical, {
        name: canonical,
        rawNames: new Set<string>(),
        participants: [],
      });
    }
    const entry = map.get(canonical)!;
    if (raw) entry.rawNames.add(raw);
    entry.participants.push(p);
  });

  const groups: DivisionGroup[] = Array.from(map.entries())
    .map(([name, data], idx) => {
      const count = data.participants.length;
      const percentage = Math.round((count / totalCount) * 100);
      return {
        id: `div-${idx}-${encodeURIComponent(name.slice(0, 15))}`,
        name,
        shortName: getShortDivisionName(name),
        rawNames: Array.from(data.rawNames),
        participants: data.participants,
        count,
        percentage,
      };
    })
    .sort((a, b) => {
      const pA = PRIORITY_ORDER.indexOf(a.name);
      const pB = PRIORITY_ORDER.indexOf(b.name);
      if (pA !== -1 && pB !== -1) return pA - pB;
      if (pA !== -1) return -1;
      if (pB !== -1) return 1;
      return b.count - a.count;
    });

  return { totalCount, groups };
}
