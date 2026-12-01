// ═══════════════════════════════════════════════════════════════
//  محرك الإشعارات — وجهة نظر الطالب
//  الإشعار يُرسل لجمهور (target) — وحالة القراءة/الإغفال لكل طالب
//  الإشعار المهم المثبت يظهر بنرًا أعلى لوحة الطالب حتى «تم»
//  ويبقى دائمًا في مركز الإشعارات للرجوع إليه في أي وقت
// ═══════════════════════════════════════════════════════════════

import "server-only";
import { db } from "@/lib/db";
import { isTargetEveryone, findTargetedStudentIds, parseTarget, type StudentTarget } from "@/lib/targeting";
import { getCachedActiveNotifications, purgeCacheTag } from "@/lib/cache/data-cache";
import { sendPushBroadcast } from "@/lib/push/web-push-server";

export type StudentNotification = {
  id: string;
  type: string;
  pinned: boolean;
  title: string;
  body: string | null;
  buttons: string | null; // JSON أزرار متعددة [{label, url, newTab}]
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  ctaNewTab: boolean;
  linkType: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  readAt: Date | null;
  dismissedAt: Date | null; // «تم» على البنر — يختفي البنر ويبقى بالمركز
};

export type StudentNotificationsResult = {
  notifications: StudentNotification[];
  unreadCount: number;
  pinnedBanner: StudentNotification | null; // الإشعار المثبت غير المُغفَل الأحدث
  pinnedBanners: StudentNotification[]; // قائمة البنرات المثبتة والترحيبية الأحدث (حتى 3)
  pendingImportant: number;
};

type TargetableUser = {
  id: string;
  profile: { grade: string; section: string; gender: string } | null;
};

// هل الطالب ضمن جمهور الإشعار؟ (بدون استعلامات إضافية — للعرض في الذاكرة)
function userMatchesTarget(user: TargetableUser, target: StudentTarget, hasAttended: boolean): boolean {
  if (target.userIds.length && !target.userIds.includes(user.id)) return false;
  if (target.grades.length && user.profile?.grade && !target.grades.includes(user.profile.grade)) return false;
  if (target.sections.length && user.profile?.section && !target.sections.includes(user.profile.section)) return false;
  if (target.genders.length && user.profile?.gender && !target.genders.includes(user.profile.gender)) return false;
  if (target.attendance === "ATTENDED" && !hasAttended) return false;
  if (target.attendance === "NOT_ATTENDED" && hasAttended) return false;
  return true;
}

// جلب إشعارات الطالب مع حالة القراءة — المصدر الوحيد لكل واجهات الطالب (مُحسّن لـ +10,000 طالب)
export async function getStudentNotifications(user: {
  id: string;
  profile: { grade: string; section: string; gender: string } | null;
}): Promise<StudentNotificationsResult> {
  const emptyResult: StudentNotificationsResult = {
    notifications: [],
    unreadCount: 0,
    pinnedBanner: null,
    pinnedBanners: [],
    pendingImportant: 0,
  };

  try {
    // 1) قائمة الإشعارات النشطة من الكاش المشترك (0 استعلام DB معظم الوقت!)
    const all = await getCachedActiveNotifications();
    if (all.length === 0) return emptyResult;

    const now = new Date();
    const activeWithTarget = all
      .filter((n) => !n.expiresAt || n.expiresAt >= now)
      .map((n) => ({ n, target: parseTarget(n.target) }));

    if (activeWithTarget.length === 0) return emptyResult;

    const needsAttendanceCheck = activeWithTarget.some(
      ({ target }) => target.attendance === "ATTENDED" || target.attendance === "NOT_ATTENDED"
    );
    const targetedSessionIds = Array.from(
      new Set(activeWithTarget.map(({ target }) => target.sessionId).filter(Boolean) as string[])
    );

    const [reads, userAttendedRow, userSessionRegs] = await Promise.all([
      db.notificationRead.findMany({
        where: { userId: user.id, notificationId: { in: activeWithTarget.map((x) => x.n.id) } },
      }),
      // استعلام صف واحد للطالب الحالي فقط (بدل مسح جدول الحضور الكامل لآلاف الطلاب!)
      needsAttendanceCheck
        ? db.attendance.findFirst({
            where: { present: true, registration: { userId: user.id } },
            select: { id: true },
          })
        : Promise.resolve(null),
      // استعلام مجمّع واحد للجلسات المستهدفة بدل حلقة N+1
      targetedSessionIds.length > 0
        ? db.registration.findMany({
            where: {
              userId: user.id,
              sessionId: { in: targetedSessionIds },
              status: "REGISTERED",
            },
            select: { sessionId: true },
          })
        : Promise.resolve([]),
    ]);

    const hasAttended = Boolean(userAttendedRow);
    const mySessionSet = new Set(userSessionRegs.map((r) => r.sessionId));
    const readMap = new Map(reads.map((r) => [r.notificationId, r]));

    const visible: StudentNotification[] = [];
    for (const { n, target } of activeWithTarget) {
      if (target.sessionId && !mySessionSet.has(target.sessionId)) continue;
      if (!userMatchesTarget(user, target, hasAttended)) continue;

      const read = readMap.get(n.id);
      visible.push({
        id: n.id,
        type: n.type,
        pinned: n.pinned,
        title: n.title,
        body: n.body,
        buttons: n.buttons,
        imageUrl: n.imageUrl,
        ctaLabel: n.ctaLabel,
        ctaUrl: n.ctaUrl,
        ctaNewTab: n.ctaNewTab,
        linkType: n.linkType,
        expiresAt: n.expiresAt,
        createdAt: n.createdAt,
        readAt: read?.readAt ?? null,
        dismissedAt: read?.dismissedAt ?? null,
      });
    }

  const unreadCount = visible.filter((n) => !n.readAt).length;
  const pendingImportant = visible.filter((n) => !n.readAt && (n.pinned || n.type === "IMPORTANT" || n.type === "WELCOME")).length;
  // البنرات: الإشعارات المثبتة أو المهمة أو الترحيبية غير المُغفَلة — الأحدث أولًا
  const pinnedBanners = visible.filter(
    (n) => (n.pinned || n.type === "IMPORTANT" || n.type === "WELCOME") && !n.dismissedAt && (!n.expiresAt || n.expiresAt > now)
  ).slice(0, 3);
  const bannerCandidate = pinnedBanners[0] ?? null;

    return { notifications: visible, unreadCount, pinnedBanner: bannerCandidate, pinnedBanners, pendingImportant };
  } catch (err) {
    console.warn("[getStudentNotifications] error:", err);
    return emptyResult;
  }
}

// تعليم إشعار كمقروء (عند فتحه أو الضغط على CTA)
export async function markNotificationRead(userId: string, notificationId: string): Promise<void> {
  await db.notificationRead.upsert({
    where: { userId_notificationId: { userId, notificationId } },
    create: { userId, notificationId, readAt: new Date() },
    update: { readAt: new Date() },
  });
}

// تعليم الكل كمقروء (عند فتح مركز الإشعارات)
export async function markAllNotificationsRead(userId: string, ids: string[]): Promise<void> {
  for (const notificationId of ids) {
    await markNotificationRead(userId, notificationId);
  }
}

// «تم» على البنر — يخفي البنر ويبقي الإشعار بالمركز مقروءًا
export async function dismissNotification(userId: string, notificationId: string): Promise<void> {
  await db.notificationRead.upsert({
    where: { userId_notificationId: { userId, notificationId } },
    create: { userId, notificationId, readAt: new Date(), dismissedAt: new Date() },
    update: { readAt: new Date(), dismissedAt: new Date() },
  });
}

// ═══════════════════════════════════════════════════════════════
//  إنشاء إشعار موجه لقائمة مستخدمين (يستخدمه محرك المهام
//  والتقييمات تلقائيًا) — audience JSON موحّد + زر اختياري
// ═══════════════════════════════════════════════════════════════

export async function createNotificationForUsers(params: {
  type: string; // INFO | IMPORTANT | ANNOUNCEMENT | TASK | COMMUNITY | POINTS
  title: string;
  body?: string | null;
  imageUrl?: string | null;
  linkUrl?: string | null;
  linkLabel?: string | null;
  ctaNewTab?: boolean;
  target: StudentTarget;
  createdById: string;
  pinned?: boolean;
  sendPush?: boolean;
}): Promise<string | null> {
  try {
    const isInternal = params.linkUrl?.startsWith("/");
    const cleanImage = params.imageUrl?.trim() || null;
    const cleanTitle = params.title.slice(0, 140);
    const cleanBody = params.body?.slice(0, 2000) ?? null;
    const notification = await db.notification.create({
      data: {
        type: params.type,
        pinned: params.pinned ?? false,
        title: cleanTitle,
        body: cleanBody,
        imageUrl: cleanImage,
        ctaLabel: params.linkLabel ?? null,
        ctaUrl: params.linkUrl ?? null,
        ctaNewTab: params.ctaNewTab ?? (isInternal ? false : true),
        target: JSON.stringify(params.target),
        createdById: params.createdById,
      },
    });
    purgeCacheTag("notifications");

    if (params.sendPush !== false) {
      const everyone = isTargetEveryone(params.target);
      const userIds = everyone ? undefined : await findTargetedStudentIds(params.target);
      if (everyone || (userIds && userIds.length > 0)) {
        await sendPushBroadcast({
          title: cleanTitle,
          body: cleanBody || "افتح Spark لمعرفة التفاصيل",
          url: params.linkUrl || "/notifications",
          image: cleanImage,
          userIds,
        }).catch(() => {});
      }
    }

    return notification.id;
  } catch (err) {
    console.error("createNotificationForUsers error:", err);
    return null;
  }
}
