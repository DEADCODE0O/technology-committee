import { DEFAULT_DOC_BRANDING, getDefaultAcademicYear } from "./branding";
import { hlValue } from "./html-utils";
import type {
  ActivityListBlockData,
  DocBlock,
  DocBrandingDefaults,
  DocGalleryImage,
  DocParticipant,
  DocParticipantSource,
  FooterBlockData,
  HeaderBlockData,
  ImageGalleryBlockData,
  ParagraphBlockData,
  ParticipantsTableBlockData,
  SessionDocSourceData,
  SignatureBlockData,
  TitleBlockData,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "./types";

// ═══════════════════════════════════════════════════════════════
//  محرك بناء نماذج «طلب إقامة نشاط» و«تقرير ورشة عمل» من بيانات الجلسة
//  طبقة نقية موحدة: تخدم الواجهة + الموبايل + أتمتة الذكاء الاصطناعي لاحقًا
// ═══════════════════════════════════════════════════════════════

const ARABIC_DAYS = [
  "الأحد",
  "الإثنين",
  "الثلاثاء",
  "الأربعاء",
  "الخميس",
  "الجمعة",
  "السبت",
];

/** استخراج اليوم والتاريخ بتوقيت القاهرة بصيغة عربية رسمية (مثال: السبت | 2026 / 10 / 25) */
export function extractCairoDayAndDate(isoDate: string | Date): {
  day: string;
  date: string;
} {
  const d = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  if (isNaN(d.getTime())) {
    return { day: "السبت", date: "" };
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Cairo",
      weekday: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const wkMap: Record<string, string> = {
      Sun: "الأحد",
      Mon: "الإثنين",
      Tue: "الثلاثاء",
      Wed: "الأربعاء",
      Thu: "الخميس",
      Fri: "الجمعة",
      Sat: "السبت",
    };
    const day = wkMap[get("weekday")] || ARABIC_DAYS[d.getDay()];
    const date = `${get("year")} / ${get("month")} / ${get("day")}`;
    return { day, date };
  } catch {
    return {
      day: ARABIC_DAYS[d.getDay()],
      date: `${d.getFullYear()} / ${d.getMonth() + 1} / ${d.getDate()}`,
    };
  }
}

/** استخلاص نقاط/عناصر التقرير تلقائيًا من وصف الجلسة أو الورشة */
export function extractReportElementsFromDescription(
  sessionDescription: string | null | undefined,
  activityDescription: string | null | undefined,
  fallbackActivityTitle: string
): string[] {
  const raw = (sessionDescription || activityDescription || "").trim();
  if (!raw) {
    return [`التعريف بمحاور ${fallbackActivityTitle} وتطبيقاتها العملية.`];
  }
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s•\-–—*✓✔🔹🔸👉📌⚡✨\d.)]+/, "").trim())
    .filter((l) => l.length >= 4);

  if (lines.length >= 2) {
    return lines.slice(0, 6);
  }
  // لو الوصف فقرة واحدة طويلة: نقسمه بجُمل قصيرة
  const sentences = raw
    .split(/[.،؛؟!]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8);
  if (sentences.length >= 2) {
    return sentences.slice(0, 5);
  }
  return [raw.slice(0, 180)];
}

export function filterParticipantsByMode(
  participants: DocParticipant[],
  mode: DocParticipantSource
): DocParticipant[] {
  const list =
    mode === "ATTENDED"
      ? participants.filter((p) => p.attended === true)
      : participants;
  return list.map((p, i) => ({ ...p, index: i + 1 }));
}

export function resolveRequestFields(
  src: SessionDocSourceData,
  overrides?: WorkshopRequestOverrides
) {
  const brand: DocBrandingDefaults = { ...DEFAULT_DOC_BRANDING, ...src.brandingDefaults };
  const ov = overrides ?? src.requestOverrides ?? {};
  const { day, date } = extractCairoDayAndDate(src.startsAt);
  const academicYear = brand.academicYear || getDefaultAcademicYear(new Date(src.startsAt));

  return {
    institute: ov.institute?.trim() || brand.institute,
    department: ov.department?.trim() || brand.department,
    committee: ov.committee?.trim() || brand.committee,
    logoSrc: brand.logoSrc || DEFAULT_DOC_BRANDING.logoSrc,
    title: ov.title?.trim() || brand.committee,
    subtitle: ov.subtitle !== undefined ? ov.subtitle : "العام الأكاديمي",
    academicYear: ov.academicYear?.trim() || academicYear,
    requestIntro:
      ov.requestIntro?.trim() || "بالرجاء التكرم بالموافقة على إقامة الأنشطة التالية:",
    // القاعدة المطلوبة: الاسم العام للورشة/الكورس افتراضيًا بدل اسم المحاضرة الفرعية
    activityName: ov.activityName?.trim() || src.activityTitle,
    day: ov.day?.trim() || day,
    date: ov.date?.trim() || date,
    tableIntro:
      ov.tableIntro?.trim() || `والتي أسماؤهم من ${ov.committee?.trim() || brand.committee}:`,
    rightRole: ov.rightRole?.trim() || brand.rightRole,
    rightName: ov.rightName?.trim() || brand.rightName,
    leftRole: ov.leftRole?.trim() || brand.leftRole,
    leftName: ov.leftName?.trim() || brand.leftName,
    footerLeft:
      ov.footerLeft?.trim() || `طلب نشاط — ${ov.committee?.trim() || brand.committee}`,
  };
}

export function buildWorkshopRequestBlocks(
  src: SessionDocSourceData,
  mode: DocParticipantSource = "REGISTERED",
  overrides?: WorkshopRequestOverrides
): DocBlock[] {
  const f = resolveRequestFields(src, overrides);
  const rows = filterParticipantsByMode(src.participants, mode);

  const headerData: HeaderBlockData = {
    institute: f.institute,
    department: f.department,
    committee: f.committee,
    logoSrc: f.logoSrc,
    logoWidth: 96,
  };

  const titleData: TitleBlockData = {
    pretitle: "",
    title: f.title,
    subtitle: f.subtitle,
    year: f.academicYear,
    useSerifTitle: true,
  };

  const requestData: ParagraphBlockData = {
    text: f.requestIntro,
    align: "right",
    variant: "body",
  };

  const activityListData: ActivityListBlockData = {
    intro: "",
    items: [
      {
        id: "act-1",
        text: f.activityName,
        day: f.day,
        date: f.date,
      },
    ],
  };

  const participantsData: ParticipantsTableBlockData = {
    intro: f.tableIntro,
    columns: [
      { key: "index", label: "م", width: "12%" },
      { key: "name", label: "الاسم", width: "48%" },
      { key: "grade", label: "الفرقة", width: "20%" },
      { key: "division", label: "الشعبة", width: "20%" },
    ],
    rows,
    showIndex: true,
  };

  const signatureData: SignatureBlockData = {
    title: "التوقيعات",
    right: { role: f.rightRole, name: f.rightName },
    left: { role: f.leftRole, name: f.leftName },
  };

  const footerData: FooterBlockData = {
    leftText: f.footerLeft,
    rightText: "صفحة 1",
    showPageNumber: true,
  };

  return [
    { id: "block-header", type: "header", visible: true, data: headerData },
    { id: "block-title", type: "title", visible: true, data: titleData },
    { id: "block-request", type: "paragraph", visible: true, data: requestData },
    { id: "block-activities", type: "activityList", visible: true, data: activityListData },
    { id: "block-participants", type: "participantsTable", visible: true, data: participantsData },
    { id: "block-signatures", type: "signature", visible: true, data: signatureData },
    { id: "block-footer", type: "footer", visible: true, data: footerData },
  ];
}

export function resolveReportFields(
  src: SessionDocSourceData,
  overrides?: WorkshopReportOverrides
) {
  const brand: DocBrandingDefaults = { ...DEFAULT_DOC_BRANDING, ...src.brandingDefaults };
  const ov = overrides ?? src.reportOverrides ?? {};
  const { day, date } = extractCairoDayAndDate(src.startsAt);

  const activityName = ov.activityName?.trim() || src.activityTitle;
  const resolvedDay = ov.day?.trim() || day;
  const resolvedDate = ov.date?.trim() || date;
  const committee = ov.committee?.trim() || brand.committee;
  const presenterName = ov.presenterName !== undefined ? ov.presenterName.trim() : (src.presenter || "").trim();
  const presenterDepartment = ov.presenterDepartment?.trim() || "";

  const elements =
    ov.elements && ov.elements.length > 0
      ? ov.elements
      : extractReportElementsFromDescription(
          src.sessionDescription,
          src.activityDescription,
          activityName
        );

  const presenterClause = presenterName
    ? presenterDepartment
      ? ` وقام ${hlValue(presenterName)} (${hlValue(presenterDepartment)}) بشرح ورشة العمل للطلاب الحضور،`
      : ` وقام ${hlValue(presenterName)} بشرح ورشة العمل للطلاب الحضور،`
    : "";

  const autoBodyHtml = `نحيط علم سيادتكم بأنه في يوم ${hlValue(resolvedDay)} بتاريخ ${hlValue(resolvedDate)} قامت ${committee} بإقامة ورشة عن ${hlValue(activityName)}${presenterClause} وتناولت الورشة بعض العناصر الرئيسية موضحة في النقاط التالية:`;

  return {
    institute: ov.institute?.trim() || brand.institute,
    department: ov.department?.trim() || brand.department,
    committee,
    logoSrc: brand.logoSrc || DEFAULT_DOC_BRANDING.logoSrc,
    title: ov.title?.trim() || "تقرير ورشة العمل",
    greeting: ov.greeting?.trim() || "تحية طيبة لسيادتكم وبعد،",
    activityName,
    day: resolvedDay,
    date: resolvedDate,
    presenterName,
    presenterDepartment,
    bodyHtml: ov.customBodyHtml?.trim() ? ov.customBodyHtml.trim() : autoBodyHtml,
    customBodyHtml: ov.customBodyHtml || "",
    elements,
    galleryTitle: ov.galleryTitle?.trim() || "صور الورشة",
    rightRole: ov.rightRole?.trim() || brand.rightRole,
    rightName: ov.rightName?.trim() || brand.rightName,
    leftRole: ov.leftRole?.trim() || brand.leftRole,
    leftName: ov.leftName?.trim() || brand.leftName,
    footerLeft: ov.footerLeft?.trim() || `تقرير ورشة عمل — ${committee}`,
  };
}

export function buildWorkshopReportBlocks(
  src: SessionDocSourceData,
  images?: DocGalleryImage[],
  overrides?: WorkshopReportOverrides
): DocBlock[] {
  const f = resolveReportFields(src, overrides);
  const resolvedImages = images ?? src.reportImages ?? [];

  const headerData: HeaderBlockData = {
    institute: f.institute,
    department: f.department,
    committee: f.committee,
    logoSrc: f.logoSrc,
    logoWidth: 96,
  };

  const titleData: TitleBlockData = {
    pretitle: "",
    title: f.title,
    subtitle: "",
    year: "",
    useSerifTitle: true,
  };

  const greetingData: ParagraphBlockData = {
    text: f.greeting,
    align: "right",
    variant: "body",
  };

  const bodyData: ParagraphBlockData = {
    text: f.bodyHtml,
    align: "justify",
    variant: "body",
  };

  const elementsData: ActivityListBlockData = {
    intro: "",
    items: f.elements
      .filter((t) => t.trim().length > 0)
      .map((text, idx) => ({
        id: `rep-el-${idx + 1}`,
        text: text.trim(),
        day: "",
        date: "",
      })),
  };

  const signatureData: SignatureBlockData = {
    title: "التوقيعات",
    right: { role: f.rightRole, name: f.rightName },
    left: { role: f.leftRole, name: f.leftName },
  };

  const galleryData: ImageGalleryBlockData = {
    title: f.galleryTitle,
    images: resolvedImages,
    layout: "pages",
    autoSize: true,
  };

  const footerData: FooterBlockData = {
    leftText: f.footerLeft,
    rightText: "صفحة 1",
    showPageNumber: true,
  };

  return [
    { id: "rep-block-header", type: "header", visible: true, data: headerData },
    { id: "rep-block-title", type: "title", visible: true, data: titleData },
    { id: "rep-block-greeting", type: "paragraph", visible: true, data: greetingData },
    { id: "rep-block-body", type: "paragraph", visible: true, data: bodyData },
    { id: "rep-block-elements", type: "activityList", visible: true, data: elementsData },
    { id: "rep-block-signatures", type: "signature", visible: true, data: signatureData },
    { id: "rep-block-gallery", type: "imageGallery", visible: true, data: galleryData },
    { id: "rep-block-footer", type: "footer", visible: true, data: footerData },
  ];
}
