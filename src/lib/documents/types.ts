// ═══════════════════════════════════════════════════════════════
//  نظام أنواع المستندات الرسمية للجلسات (طلب إقامة نشاط + تقرير ورشة)
//  مصمم ليعمل مع الواجهة اليدوية، الموبايل، والأتمتة المستقبلية بالـ AI
// ═══════════════════════════════════════════════════════════════

export type ReportStatus = "PENDING" | "DRAFT" | "COMPLETED";

export type DocParticipantSource = "REGISTERED" | "ATTENDED";

export type DocBlockType =
  | "header"
  | "title"
  | "paragraph"
  | "activityList"
  | "participantsTable"
  | "signature"
  | "footer"
  | "imageGallery"
  | "sectionTitle";

export interface HeaderBlockData {
  institute: string;
  department: string;
  committee: string;
  logoSrc: string;
  logoWidth: number;
}

export interface TitleBlockData {
  pretitle: string;
  title: string;
  subtitle: string;
  year: string;
  useSerifTitle: boolean;
}

export interface ParagraphBlockData {
  text: string;
  align: "right" | "center" | "justify";
  variant: "intro" | "body" | "note";
}

export interface ActivityItem {
  id: string;
  text: string;
  day: string;
  date: string;
}

export interface ActivityListBlockData {
  intro: string;
  items: ActivityItem[];
}

export interface DocParticipant {
  id: string;
  index: number;
  name: string;
  grade: string;
  division: string;
  attended?: boolean;
  source?: string;
}

export interface ParticipantsTableBlockData {
  intro: string;
  columns: Array<{ key: string; label: string; width: string }>;
  rows: DocParticipant[];
  showIndex: boolean;
}

export interface SignatureInfo {
  role: string;
  name: string;
}

export interface SignatureBlockData {
  title: string;
  right: SignatureInfo;
  left: SignatureInfo;
}

export interface FooterBlockData {
  leftText: string;
  rightText: string;
  showPageNumber: boolean;
}

export interface SectionTitleBlockData {
  title: string;
}

export interface DocGalleryImage {
  id: string;
  src: string;
  caption: string;
  width: number;
  height: number;
  fullPage: boolean;
  orientation: "portrait" | "landscape";
  naturalWidth?: number;
  naturalHeight?: number;
  autoOriented?: boolean;
  /** true عند استخدام الوضع المحلي الفوري (0 بايت على السحابة — لا يُحفظ في قاعدة البيانات) */
  isLocalOnly?: boolean;
}

export interface ImageGalleryBlockData {
  title: string;
  images: DocGalleryImage[];
  layout: "grid" | "stacked" | "pages";
  autoSize: boolean;
}

export type DocBlockData =
  | HeaderBlockData
  | TitleBlockData
  | ParagraphBlockData
  | ActivityListBlockData
  | ParticipantsTableBlockData
  | SignatureBlockData
  | FooterBlockData
  | ImageGalleryBlockData
  | SectionTitleBlockData;

export interface DocBlock<T extends DocBlockData = DocBlockData> {
  id: string;
  type: DocBlockType;
  visible: boolean;
  data: T;
  zoom?: number;
}

export interface DocBrandingDefaults {
  institute: string;
  department: string;
  committee: string;
  academicYear: string;
  logoSrc: string;
  rightRole: string;
  rightName: string;
  leftRole: string;
  leftName: string;
}

export interface WorkshopRequestOverrides {
  institute?: string;
  department?: string;
  committee?: string;
  title?: string;
  subtitle?: string;
  academicYear?: string;
  requestIntro?: string;
  activityName?: string;
  day?: string;
  date?: string;
  tableIntro?: string;
  rightRole?: string;
  rightName?: string;
  leftRole?: string;
  leftName?: string;
  footerLeft?: string;
}

export interface WorkshopReportOverrides {
  institute?: string;
  department?: string;
  committee?: string;
  title?: string;
  greeting?: string;
  activityName?: string;
  day?: string;
  date?: string;
  presenterName?: string;
  presenterDepartment?: string;
  /** نص مخصص كامل للمتن إن اختار الأدمن تجاوز الصياغة التلقائية */
  customBodyHtml?: string;
  elements?: string[];
  galleryTitle?: string;
  rightRole?: string;
  rightName?: string;
  leftRole?: string;
  leftName?: string;
  footerLeft?: string;
}

export interface SessionDocSourceData {
  sessionId: string;
  activityId: string;
  activityTitle: string;
  activityType: string;
  activityDescription: string;
  sessionTitle: string;
  sessionDescription: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  presenter: string | null;
  sessionState: "UPCOMING" | "ONGOING" | "COMPLETED";
  participants: DocParticipant[];
  reportStatus: ReportStatus;
  reportCompletedAt: string | null;
  reportImages: DocGalleryImage[];
  requestOverrides: WorkshopRequestOverrides;
  reportOverrides: WorkshopReportOverrides;
  brandingDefaults: DocBrandingDefaults;
}
