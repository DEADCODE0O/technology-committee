export interface BlockedDateRange {
  label: string;
  start: string; // YYYY-MM-DD
  end: string;   // YYYY-MM-DD
}

export interface TermConfigLike {
  startsAt: string | Date;
  endsAt?: string | Date | null;
  weeksCount: number;
  excludedWeekdays: number[]; // 0=الأحد .. 6=السبت (5=الجمعة)
  blockedRanges: BlockedDateRange[];
}

export interface PlanItemLike {
  id?: string;
  title: string;
  type: string;
  weekNumber: number;
  dayOfWeek: number;
  plannedDate: string; // YYYY-MM-DD
  startTime: string;
  location?: string | null;
  presenter?: string | null;
  seats?: number;
  notes?: string | null;
  status?: string;
  activityId?: string | null;
  sessionId?: string | null;
}

export interface PlanValidationIssue {
  severity: "warning" | "info";
  code:
    | "EXCLUDED_WEEKDAY"
    | "BLOCKED_RANGE"
    | "OUTSIDE_TERM"
    | "SAME_DAY_CONFLICT"
    | "WEEK_OVERLOAD";
  message: string;
}

export const ARABIC_WEEKDAYS = [
  { value: 6, label: "السبت" },
  { value: 0, label: "الأحد" },
  { value: 1, label: "الإثنين" },
  { value: 2, label: "الثلاثاء" },
  { value: 3, label: "الأربعاء" },
  { value: 4, label: "الخميس" },
  { value: 5, label: "الجمعة" },
] as const;

export const WEEKDAY_LABEL_MAP: Record<number, string> = {
  0: "الأحد",
  1: "الإثنين",
  2: "الثلاثاء",
  3: "الأربعاء",
  4: "الخميس",
  5: "الجمعة",
  6: "السبت",
};

export function toIsoDateOnly(d: Date | string): string {
  const dt = typeof d === "string" ? new Date(d) : d;
  if (isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const day = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseLocalDate(isoYmd: string): Date {
  const [y, m, d] = isoYmd.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
}

/**
 * يحسب التاريخ الدقيق من (تاريخ بداية الترم + رقم الأسبوع + اليوم المطلوب).
 * الأسبوع 1 يغطي الأيام السبعة التي تبدأ من startsAt.
 */
export function computeDateFromWeekAndDay(
  termStartsAt: Date | string,
  weekNumber: number,
  dayOfWeek: number
): string {
  const start =
    typeof termStartsAt === "string"
      ? parseLocalDate(termStartsAt.slice(0, 10))
      : parseLocalDate(toIsoDateOnly(termStartsAt));
  const startDow = start.getDay();
  const offsetInWeek = (dayOfWeek - startDow + 7) % 7;
  const totalDays = Math.max(0, weekNumber - 1) * 7 + offsetInWeek;
  const target = new Date(start.getTime() + totalDays * 86400 * 1000);
  return toIsoDateOnly(target);
}

/**
 * يحسب (رقم الأسبوع + اليوم) تلقائيًا عند اختيار تاريخ مباشر من التقويم.
 */
export function computeWeekAndDayFromDate(
  termStartsAt: Date | string,
  isoYmd: string
): { weekNumber: number; dayOfWeek: number } {
  const start =
    typeof termStartsAt === "string"
      ? parseLocalDate(termStartsAt.slice(0, 10))
      : parseLocalDate(toIsoDateOnly(termStartsAt));
  const target = parseLocalDate(isoYmd);
  const diffDays = Math.floor((target.getTime() - start.getTime()) / 86400000);
  const weekNumber = Math.max(1, Math.floor(diffDays / 7) + 1);
  return { weekNumber, dayOfWeek: target.getDay() };
}

export function formatArabicMonthKey(isoYmd: string): { key: string; label: string } {
  const dt = parseLocalDate(isoYmd);
  const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  const label = new Intl.DateTimeFormat("ar-EG", {
    month: "long",
    year: "numeric",
  }).format(dt);
  return { key, label };
}

export function formatArabicShortDate(isoYmd: string): string {
  const dt = parseLocalDate(isoYmd);
  return new Intl.DateTimeFormat("ar-EG", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(dt);
}

export function parseExcludedWeekdays(raw?: string | null): number[] {
  if (!raw) return [5]; // الجمعة افتراضيًا
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((n) => typeof n === "number") : [5];
  } catch {
    return [5];
  }
}

export function parseBlockedRanges(raw?: string | null): BlockedDateRange[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * محرك التحقق الذكي (Smart Validation) لبند في خطة الترم
 */
export function validatePlanItem(
  candidate: {
    id?: string;
    plannedDate: string;
    weekNumber: number;
    dayOfWeek: number;
    location?: string | null;
  },
  term: TermConfigLike,
  existingItems: PlanItemLike[]
): PlanValidationIssue[] {
  const issues: PlanValidationIssue[] = [];
  if (!candidate.plannedDate) return issues;

  const ymd = candidate.plannedDate.slice(0, 10);
  const dt = parseLocalDate(ymd);
  const dow = dt.getDay();

  // 1. يوم إجازة مستبعد (مثل الجمعة)
  if (term.excludedWeekdays.includes(dow)) {
    const dayName = WEEKDAY_LABEL_MAP[dow] || "يوم إجازة";
    issues.push({
      severity: "warning",
      code: "EXCLUDED_WEEKDAY",
      message: `تنبيه: التاريخ المختار يوافق يوم ${dayName} (مُدرج كأجازة في إعدادات الترم) — يمكنك تغييره أو اعتماده إذا كان النشاط أونلاين.`,
    });
  }

  // 2. داخل فترة محظورة (مثل أسبوع الميدتيرم أو إجازة رسمية)
  for (const r of term.blockedRanges) {
    if (r.start && r.end && ymd >= r.start && ymd <= r.end) {
      issues.push({
        severity: "warning",
        code: "BLOCKED_RANGE",
        message: `تنبيه: هذا التاريخ يقع داخل فترة «${r.label}» (${r.start} → ${r.end}).`,
      });
    }
  }

  // 3. خارج حدود الترم
  const termStartYmd = toIsoDateOnly(term.startsAt);
  const termEndYmd = term.endsAt ? toIsoDateOnly(term.endsAt) : "";
  if (termStartYmd && ymd < termStartYmd) {
    issues.push({
      severity: "warning",
      code: "OUTSIDE_TERM",
      message: `تنبيه: هذا التاريخ يسبق بداية أنشطة الترم (${termStartYmd}).`,
    });
  } else if (termEndYmd && ymd > termEndYmd) {
    issues.push({
      severity: "warning",
      code: "OUTSIDE_TERM",
      message: `تنبيه: هذا التاريخ يتجاوز نهاية الترم (${termEndYmd}).`,
    });
  }

  // 4. تعارض نفس اليوم
  const others = existingItems.filter((it) => it.id !== candidate.id && it.status !== "CANCELLED");
  const sameDay = others.filter((it) => it.plannedDate.slice(0, 10) === ymd);
  if (sameDay.length > 0) {
    const names = sameDay.map((x) => `«${x.title}»`).join(" و ");
    issues.push({
      severity: "warning",
      code: "SAME_DAY_CONFLICT",
      message: `تعارض موعد: يوجد بالفعل نشاط آخر في نفس اليوم (${names}).`,
    });
  }

  // 5. تكدّس الأسبوع (3 أنشطة أو أكثر في نفس الأسبوع)
  const sameWeek = others.filter((it) => it.weekNumber === candidate.weekNumber);
  if (sameWeek.length >= 2) {
    issues.push({
      severity: "info",
      code: "WEEK_OVERLOAD",
      message: `الأسبوع ${candidate.weekNumber} مزدحم (${sameWeek.length + 1} أنشطة) — فكّر في توزيع بعضها على أسبوع أخف.`,
    });
  }

  return issues;
}
