import { db } from "@/lib/db";
import { getSessionState } from "@/lib/activities";
import {
  DEFAULT_DOC_BRANDING,
  DOC_BRANDING_SETTING_KEY,
  DOC_BRAND_LOGO_URL,
  getDefaultAcademicYear,
} from "./branding";
import { formatGradeShort, formatSectionLabel } from "./divisions";
import type {
  DocBrandingDefaults,
  DocGalleryImage,
  DocParticipant,
  ReportStatus,
  SessionDocSourceData,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "./types";

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeReportStatus(raw: string | null | undefined): ReportStatus {
  if (raw === "COMPLETED" || raw === "DRAFT") return raw;
  return "PENDING";
}

export async function loadDocBrandingDefaults(): Promise<DocBrandingDefaults> {
  const row = await db.setting.findUnique({
    where: { key: DOC_BRANDING_SETTING_KEY },
  });
  const parsed = safeParseJson<Partial<DocBrandingDefaults>>(row?.value, {});
  return {
    ...DEFAULT_DOC_BRANDING,
    academicYear: getDefaultAcademicYear(),
    ...parsed,
    // Always route official logo through the admin-protected endpoint
    logoSrc: parsed.logoSrc?.trim() || DOC_BRAND_LOGO_URL,
  };
}

export async function loadSessionDocSource(
  sessionId: string
): Promise<SessionDocSourceData | null> {
  const [session, brandingDefaults] = await Promise.all([
    db.session.findUnique({
      where: { id: sessionId },
      include: {
        activity: {
          select: {
            id: true,
            title: true,
            type: true,
            description: true,
          },
        },
        registrations: {
          where: { status: "REGISTERED" },
          orderBy: [{ createdAt: "asc" }],
          include: {
            attendance: {
              where: { sessionId },
              select: { present: true },
            },
          },
        },
        document: true,
      },
    }),
    loadDocBrandingDefaults(),
  ]);

  if (!session) return null;

  const state = getSessionState(session);

  const participants: DocParticipant[] = session.registrations.map((r, idx) => ({
    id: r.id,
    index: idx + 1,
    name: (r.fullName || "").trim(),
    grade: formatGradeShort(r.grade),
    division: formatSectionLabel(r.section),
    attended: r.attendance.some((a) => a.present),
    source: r.source,
  }));

  const doc = session.document;
  const reportImages = safeParseJson<DocGalleryImage[]>(doc?.reportImages, []);
  const requestOverrides = safeParseJson<WorkshopRequestOverrides>(doc?.requestOverrides, {});
  const reportOverrides = safeParseJson<WorkshopReportOverrides>(doc?.reportOverrides, {});

  return {
    sessionId: session.id,
    activityId: session.activity.id,
    activityTitle: session.activity.title,
    activityType: session.activity.type,
    activityDescription: session.activity.description,
    sessionTitle: session.title,
    sessionDescription: session.description,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt ? session.endsAt.toISOString() : null,
    location: session.location,
    presenter: session.presenter,
    sessionState: state,
    participants,
    reportStatus: normalizeReportStatus(doc?.reportStatus),
    reportCompletedAt: doc?.reportCompletedAt ? doc.reportCompletedAt.toISOString() : null,
    reportImages,
    requestOverrides,
    reportOverrides,
    brandingDefaults,
  };
}
