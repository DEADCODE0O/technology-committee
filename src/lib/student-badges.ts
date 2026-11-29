import "server-only";
import { db } from "@/lib/db";
import { getStudentNotifications, type StudentNotification } from "@/lib/notifications";

export interface StudentBadgesResult {
  unreadCount: number;
  openTaskCount: number;
  unreadMessagesCount: number;
  pendingCount: number;
  notifications: StudentNotification[];
  pinnedBanners: StudentNotification[];
  pinnedBanner: StudentNotification | null;
}

export function clearBadgesCache(_userId?: string) {}

/**
 * دالة خفيفة ومُحسّنة لجلب إشعارات الطالب وعدد المهام المفتوحة فقط
 * (بدون أي مسح ثقيل للفرق أو طلبات البيانات)
 */
export async function getStudentBadges(user: {
  id: string;
  profile?: { grade: string; section: string; gender: string } | null;
}): Promise<StudentBadgesResult> {
  try {
    const [notificationsRes, openTaskCount] = await Promise.all([
      getStudentNotifications({
        id: user.id,
        profile: user.profile ?? null,
      }).catch(() => ({
        notifications: [],
        unreadCount: 0,
        pinnedBanner: null,
        pinnedBanners: [],
        pendingImportant: 0,
      })),
      db.taskAssignment
        .count({
          where: {
            userId: user.id,
            task: { status: "PUBLISHED" },
            OR: [{ submission: null }, { submission: { status: "RETURNED" } }],
          },
        })
        .catch(() => 0),
    ]);

    return {
      unreadCount: notificationsRes.unreadCount,
      openTaskCount,
      unreadMessagesCount: 0,
      pendingCount: 0,
      notifications: notificationsRes.notifications,
      pinnedBanners: notificationsRes.pinnedBanners,
      pinnedBanner: notificationsRes.pinnedBanner,
    };
  } catch (err) {
    console.error("[getStudentBadges] error:", err);
    return {
      unreadCount: 0,
      openTaskCount: 0,
      unreadMessagesCount: 0,
      pendingCount: 0,
      notifications: [],
      pinnedBanners: [],
      pinnedBanner: null,
    };
  }
}
