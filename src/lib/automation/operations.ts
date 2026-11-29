import "server-only";
import { randomBytes } from "crypto";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { purgeCacheTag } from "@/lib/cache/data-cache";
import { getSessionState } from "@/lib/activities";
import { loadSessionDocSource, normalizeReportStatus } from "@/lib/documents/server";
import { groupParticipantsByDivision } from "@/lib/documents/divisions";
import { filterParticipantsByMode } from "@/lib/documents/session-doc-builder";
import { normalizePhone } from "@/lib/validation";
import type {
  DocParticipantSource,
  ReportStatus,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";

// ═══════════════════════════════════════════════════════════════
//  طبقة العمليات المشتركة (تغذي: الإنشاء السريع + REST API + MCP Server)
// ═══════════════════════════════════════════════════════════════

const EXTERNAL_BASE_URL = (
  process.env.NEXT_PUBLIC_EXTERNAL_REG_URL || "https://k9m4x2v8q7.vercel.app"
).replace(/\/+$/, "");

function makeToken(bytes = 18): string {
  return randomBytes(bytes).toString("base64url");
}

function makeQrToken(): string {
  return randomBytes(12).toString("hex");
}

export function externalLinkForToken(token: string | null | undefined): string | null {
  return token ? `${EXTERNAL_BASE_URL}/${token}` : null;
}

function revalidateActivityAndSession(ids: {
  activityId?: string;
  sessionId?: string;
  externalToken?: string | null;
}) {
  purgeCacheTag("activities");
  purgeCacheTag("programs");
  if (ids.activityId) purgeCacheTag(`activity-${ids.activityId}`);
  if (ids.sessionId) purgeCacheTag(`session-${ids.sessionId}`);
  if (ids.externalToken) purgeCacheTag(`ext-${ids.externalToken}`);
  revalidatePath("/admin");
  revalidatePath("/admin/activities");
  revalidatePath("/activities");
  revalidatePath("/panel");
  if (ids.activityId) revalidatePath(`/admin/activities/${ids.activityId}`);
  if (ids.sessionId) {
    revalidatePath(`/admin/sessions/${ids.sessionId}`);
    revalidatePath(`/sessions/${ids.sessionId}`);
  }
  if (ids.externalToken) {
    revalidatePath(`/r/${ids.externalToken}`);
  }
}

export interface QuickWorkshopInput {
  title: string;
  startsAt: string; // ISO string or Cairo local datetime
  endsAt?: string | null;
  location?: string | null;
  seats?: number;
  presenter?: string | null;
  description?: string | null;
  type?: "WORKSHOP" | "COURSE" | "EVENT";
  publish?: "PUBLISHED" | "UNLISTED" | "DRAFT";
  sessionTitle?: string | null;
  whatsappUrl?: string | null;
  telegramUrl?: string | null;
  generateExternalLink?: boolean;
}

/** إنشاء ورشة كاملة + جلستها + رابط التسجيل المستقل في عملية واحدة */
export async function quickCreateWorkshopCore(input: QuickWorkshopInput) {
  const title = (input.title || "").trim();
  if (title.length < 2) {
    throw new Error("اسم الورشة يجب أن يكون حرفين على الأقل");
  }

  const startsAt = new Date(input.startsAt);
  if (isNaN(startsAt.getTime())) {
    throw new Error("تاريخ ووقت بداية الورشة غير صالح");
  }

  const endsAt = input.endsAt ? new Date(input.endsAt) : new Date(startsAt.getTime() + 2 * 3600 * 1000);
  if (isNaN(endsAt.getTime()) || endsAt <= startsAt) {
    throw new Error("وقت الانتهاء يجب أن يكون بعد وقت البداية");
  }

  const type =
    input.type === "COURSE" || input.type === "EVENT" ? input.type : "WORKSHOP";
  const publish =
    input.publish === "UNLISTED" || input.publish === "DRAFT" ? input.publish : "PUBLISHED";
  const seats = Number.isFinite(Number(input.seats)) && Number(input.seats) >= 0 ? Math.floor(Number(input.seats)) : 0;
  const externalToken = input.generateExternalLink !== false ? makeToken(18) : null;
  const location = (input.location || "").trim() || null;
  const presenter = (input.presenter || "").trim() || null;
  const description = (input.description || "").trim() || `ورشة عمل: ${title}`;
  const sessionTitle = (input.sessionTitle || "").trim() || (type === "COURSE" ? "المحاضرة الأولى" : title);

  const activeTerm = await db.academicTerm.findFirst({
    where: { isActive: true },
    select: { id: true },
  });

  const activity = await db.activity.create({
    data: {
      title,
      type,
      description,
      presenter,
      publish,
      termId: activeTerm?.id ?? null,
      whatsappUrl: (input.whatsappUrl || "").trim() || null,
      telegramUrl: (input.telegramUrl || "").trim() || null,
      sessions: {
        create: {
          order: 1,
          title: sessionTitle,
          description: (input.description || "").trim() || null,
          startsAt,
          endsAt,
          location,
          presenter,
          seats,
          closingMode: seats === 0 ? "OPEN_UNLIMITED" : "EITHER",
          registrationOpen: true,
          allowGuests: true,
          allowAdminOverride: true,
          status: "SCHEDULED",
          qrToken: makeQrToken(),
          externalToken,
        },
      },
    },
    include: {
      sessions: { take: 1 },
    },
  });

  const session = activity.sessions[0];
  revalidateActivityAndSession({
    activityId: activity.id,
    sessionId: session.id,
    externalToken: session.externalToken,
  });

  return {
    activityId: activity.id,
    sessionId: session.id,
    title: activity.title,
    sessionTitle: session.title,
    type: activity.type,
    publish: activity.publish,
    startsAt: session.startsAt.toISOString(),
    endsAt: session.endsAt?.toISOString() ?? null,
    location: session.location,
    seats: session.seats,
    externalToken: session.externalToken,
    externalRegistrationUrl: externalLinkForToken(session.externalToken),
    adminSessionUrl: `/admin/sessions/${session.id}`,
    adminDocumentsUrl: `/admin/sessions/${session.id}?tab=documents`,
  };
}

/** إضافة جلسة/محاضرة جديدة داخل نشاط أو كورس قائم */
export async function createSessionForActivityCore(input: {
  activityId: string;
  title: string;
  startsAt: string;
  endsAt?: string | null;
  location?: string | null;
  seats?: number;
  presenter?: string | null;
  description?: string | null;
  generateExternalLink?: boolean;
}) {
  const activity = await db.activity.findUnique({
    where: { id: input.activityId },
    include: { _count: { select: { sessions: true } } },
  });
  if (!activity) throw new Error("النشاط غير موجود");

  const startsAt = new Date(input.startsAt);
  if (isNaN(startsAt.getTime())) throw new Error("تاريخ البداية غير صالح");
  const endsAt = input.endsAt ? new Date(input.endsAt) : new Date(startsAt.getTime() + 2 * 3600 * 1000);
  const seats = Number.isFinite(Number(input.seats)) && Number(input.seats) >= 0 ? Math.floor(Number(input.seats)) : 0;
  const externalToken = input.generateExternalLink !== false ? makeToken(18) : null;

  const session = await db.session.create({
    data: {
      activityId: activity.id,
      order: activity._count.sessions + 1,
      title: (input.title || "").trim() || `جلسة ${activity._count.sessions + 1}`,
      description: (input.description || "").trim() || null,
      startsAt,
      endsAt,
      location: (input.location || "").trim() || null,
      presenter: (input.presenter || "").trim() || activity.presenter || null,
      seats,
      closingMode: seats === 0 ? "OPEN_UNLIMITED" : "EITHER",
      registrationOpen: true,
      allowGuests: true,
      allowAdminOverride: true,
      status: "SCHEDULED",
      qrToken: makeQrToken(),
      externalToken,
    },
  });

  revalidateActivityAndSession({
    activityId: activity.id,
    sessionId: session.id,
    externalToken: session.externalToken,
  });

  return {
    sessionId: session.id,
    activityId: activity.id,
    activityTitle: activity.title,
    title: session.title,
    startsAt: session.startsAt.toISOString(),
    externalRegistrationUrl: externalLinkForToken(session.externalToken),
    adminSessionUrl: `/admin/sessions/${session.id}`,
  };
}

/** عرض قائمة الأنشطة والورش مع الجلسات وروابط التسجيل وحالة التقارير */
export async function listWorkshopsCore(opts?: { limit?: number }) {
  const take = Math.min(50, Math.max(1, opts?.limit ?? 20));
  const now = new Date();
  const activities = await db.activity.findMany({
    orderBy: { createdAt: "desc" },
    take,
    include: {
      program: { select: { id: true, name: true } },
      sessions: {
        orderBy: { startsAt: "desc" },
        include: {
          _count: { select: { registrations: { where: { status: "REGISTERED" } } } },
          document: { select: { reportStatus: true, reportCompletedAt: true } },
        },
      },
    },
  });

  return activities.map((a) => ({
    id: a.id,
    title: a.title,
    type: a.type,
    publish: a.publish,
    program: a.program?.name ?? null,
    sessions: a.sessions.map((s) => {
      const state = getSessionState(s, now);
      const reportStatus = normalizeReportStatus(s.document?.reportStatus);
      return {
        id: s.id,
        title: s.title,
        startsAt: s.startsAt.toISOString(),
        endsAt: s.endsAt?.toISOString() ?? null,
        location: s.location,
        seats: s.seats,
        registeredCount: s._count.registrations,
        state,
        reportStatus,
        needsReport: state === "COMPLETED" && s.status !== "CANCELLED" && reportStatus !== "COMPLETED",
        externalRegistrationUrl: externalLinkForToken(s.externalToken),
      };
    }),
  }));
}

const VALID_GRADES = new Set(["FIRST", "SECOND", "THIRD", "FOURTH"]);
const VALID_SECTIONS = new Set(["IS", "COMMERCIAL", "TOURISM", "LANGS"]);
const VALID_GENDERS = new Set(["MALE", "FEMALE"]);

function mapGrade(raw?: string): string {
  const v = (raw || "").trim().toUpperCase();
  if (VALID_GRADES.has(v)) return v;
  if (raw?.includes("أول") || raw?.includes("اول") || v === "1") return "FIRST";
  if (raw?.includes("ثان") || raw?.includes("تان") || v === "2") return "SECOND";
  if (raw?.includes("ثالث") || raw?.includes("تالت") || v === "3") return "THIRD";
  if (raw?.includes("رابع") || v === "4") return "FOURTH";
  return "FIRST";
}

function mapSection(raw?: string): string {
  const v = (raw || "").trim().toUpperCase();
  if (VALID_SECTIONS.has(v)) return v;
  if (raw?.includes("نظم") || raw?.includes("معلومات")) return "IS";
  if (raw?.includes("تجار") || raw?.includes("محاسب")) return "COMMERCIAL";
  if (raw?.includes("سياح") || raw?.includes("فندق")) return "TOURISM";
  if (raw?.includes("لغات") || raw?.includes("ترجم")) return "LANGS";
  return "IS";
}

function mapGender(raw?: string): string {
  const v = (raw || "").trim().toUpperCase();
  if (VALID_GENDERS.has(v)) return v;
  if (raw?.includes("أنث") || raw?.includes("انث") || raw?.includes("بنت")) return "FEMALE";
  return "MALE";
}

/** تسجيل طالب واحد أو مجموعة مشاركين في جلسة مباشرة عبر الـ API/MCP */
export async function registerParticipantsCore(input: {
  sessionId: string;
  participants: Array<{
    fullName: string;
    phone: string;
    grade?: string;
    section?: string;
    gender?: string;
    email?: string;
    studentCode?: string;
    markPresent?: boolean;
  }>;
}) {
  const session = await db.session.findUnique({
    where: { id: input.sessionId },
    select: { id: true, activityId: true, externalToken: true },
  });
  if (!session) throw new Error("الجلسة غير موجودة");

  const results: Array<{ fullName: string; status: "REGISTERED" | "ALREADY_EXISTS" | "ERROR"; id?: string; reason?: string }> = [];

  for (const p of input.participants.slice(0, 100)) {
    const fullName = (p.fullName || "").trim();
    const phone = normalizePhone(p.phone || "") || (p.phone || "").trim();
    if (fullName.length < 3) {
      results.push({ fullName, status: "ERROR", reason: "الاسم قصير جدًا" });
      continue;
    }

    // محاولة ربط الطالب بحساب قائم عن طريق الهاتف أو البريد
    const existingProfile = phone
      ? await db.studentProfile.findFirst({ where: { phone }, select: { userId: true } })
      : null;
    const existingByEmail =
      !existingProfile && p.email
        ? await db.user.findUnique({ where: { email: p.email.trim().toLowerCase() }, select: { id: true } })
        : null;
    const linkedUserId = existingProfile?.userId ?? existingByEmail?.id ?? null;

    // فحص التكرار
    const dup = await db.registration.findFirst({
      where: {
        sessionId: session.id,
        status: { not: "CANCELLED" },
        OR: [
          ...(linkedUserId ? [{ userId: linkedUserId }] : []),
          ...(phone ? [{ phone }] : []),
        ],
      },
      select: { id: true },
    });
    if (dup) {
      results.push({ fullName, status: "ALREADY_EXISTS", id: dup.id });
      continue;
    }

    const created = await db.registration.create({
      data: {
        sessionId: session.id,
        userId: linkedUserId,
        fullName,
        phone: phone || "01000000000",
        email: p.email?.trim().toLowerCase() || null,
        grade: mapGrade(p.grade),
        section: mapSection(p.section),
        gender: mapGender(p.gender),
        studentCode: p.studentCode?.trim() || null,
        source: "GATE_ADDED",
        status: "REGISTERED",
      },
    });

    if (p.markPresent) {
      await db.attendance.create({
        data: {
          sessionId: session.id,
          registrationId: created.id,
          present: true,
          status: "PRESENT",
          method: "MANUAL",
          markedAt: new Date(),
        },
      });
    }

    results.push({ fullName, status: "REGISTERED", id: created.id });
  }

  revalidateActivityAndSession({
    activityId: session.activityId,
    sessionId: session.id,
    externalToken: session.externalToken,
  });

  return {
    sessionId: session.id,
    registeredCount: results.filter((r) => r.status === "REGISTERED").length,
    alreadyExistsCount: results.filter((r) => r.status === "ALREADY_EXISTS").length,
    results,
  };
}

/** جلب المشاركين مقسمين حسب الشُّعب الأربع جاهزين للطباعة */
export async function getSessionDivisionsCore(
  sessionId: string,
  mode: DocParticipantSource = "REGISTERED"
) {
  const source = await loadSessionDocSource(sessionId);
  if (!source) throw new Error("الجلسة غير موجودة");
  const filtered = filterParticipantsByMode(source.participants, mode);
  const divisions = groupParticipantsByDivision(filtered);
  return {
    sessionId: source.sessionId,
    activityTitle: source.activityTitle,
    sessionTitle: source.sessionTitle,
    mode,
    totalCount: divisions.totalCount,
    divisions: divisions.groups.map((g) => ({
      name: g.name,
      shortName: g.shortName,
      count: g.count,
      percentage: g.percentage,
      participants: g.participants.map((p) => ({
        index: p.index,
        name: p.name,
        grade: p.grade,
        division: p.division,
        attended: p.attended,
      })),
    })),
  };
}

/** تحديث بيانات وتقرير الجلسة برمجيًا عبر API/MCP */
export async function updateSessionDocumentCore(input: {
  sessionId: string;
  requestOverrides?: WorkshopRequestOverrides;
  reportOverrides?: WorkshopReportOverrides;
  reportStatus?: ReportStatus;
}) {
  const session = await db.session.findUnique({
    where: { id: input.sessionId },
    select: { id: true, activityId: true, externalToken: true },
  });
  if (!session) throw new Error("الجلسة غير موجودة");

  const nextStatus: ReportStatus | undefined =
    input.reportStatus === "COMPLETED" ||
    input.reportStatus === "DRAFT" ||
    input.reportStatus === "PENDING"
      ? input.reportStatus
      : undefined;

  const updateData: Record<string, unknown> = {};
  if (input.requestOverrides !== undefined) {
    updateData.requestOverrides = JSON.stringify(input.requestOverrides);
  }
  if (input.reportOverrides !== undefined) {
    updateData.reportOverrides = JSON.stringify(input.reportOverrides);
  }
  if (nextStatus !== undefined) {
    updateData.reportStatus = nextStatus;
    updateData.reportCompletedAt = nextStatus === "COMPLETED" ? new Date() : null;
  }

  const saved = await db.sessionDocument.upsert({
    where: { sessionId: session.id },
    create: {
      sessionId: session.id,
      reportStatus: nextStatus ?? "PENDING",
      reportCompletedAt: nextStatus === "COMPLETED" ? new Date() : null,
      requestOverrides: input.requestOverrides ? JSON.stringify(input.requestOverrides) : null,
      reportOverrides: input.reportOverrides ? JSON.stringify(input.reportOverrides) : null,
    },
    update: updateData,
  });

  revalidateActivityAndSession({
    activityId: session.activityId,
    sessionId: session.id,
    externalToken: session.externalToken,
  });

  return {
    ok: true,
    sessionId: session.id,
    reportStatus: saved.reportStatus,
    adminDocumentsUrl: `/admin/sessions/${session.id}?tab=documents&sub=report`,
  };
}

/** ملخص إحصائي فوري للمنصة للذكاء الاصطناعي */
export async function getPlatformStatsCore() {
  const now = new Date();
  const [studentsCount, activitiesCount, totalRegistrations, pastSessions] = await Promise.all([
    db.user.count({ where: { role: "STUDENT" } }),
    db.activity.count(),
    db.registration.count({ where: { status: "REGISTERED" } }),
    db.session.findMany({
      where: { startsAt: { lt: now }, status: { not: "CANCELLED" } },
      take: 30,
      orderBy: { startsAt: "desc" },
      include: {
        activity: { select: { title: true } },
        document: { select: { reportStatus: true } },
      },
    }),
  ]);

  const pendingReports = pastSessions
    .filter((s) => getSessionState(s, now) === "COMPLETED" && s.document?.reportStatus !== "COMPLETED")
    .map((s) => ({
      sessionId: s.id,
      activityTitle: s.activity.title,
      sessionTitle: s.title,
      startsAt: s.startsAt.toISOString(),
    }));

  return {
    studentsCount,
    activitiesCount,
    totalRegistrations,
    pendingReportsCount: pendingReports.length,
    pendingReports,
  };
}
