import "server-only";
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

export function clearBadgesCache(_userId?: string) {
  // لم نعد نعتمد على Map ذاكرة عديمة الجدوى في Serverless؛ الكاش الآن عبر unstable_cache
}

/**
 * دالة خفيفة لجلب إشعارات وبنرات الطالب فقط (بدون استعلامات المهام/الفرق/طلبات البيانات المُزالة)
 */
export async function getStudentBadges(user: {
  id: string;
  profile?: { grade: string; section: string; gender: string } | null;
}): Promise<StudentBadgesResult> {
  try {
    const notificationsRes = await getStudentNotifications({
      id: user.id,
      profile: user.profile ?? null,
    }).catch(() => ({
      notifications: [],
      unreadCount: 0,
      pinnedBanner: null,
      pinnedBanners: [],
      pendingImportant: 0,
    }));

    return {
      unreadCount: notificationsRes.unreadCount,
      openTaskCount: 0,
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
