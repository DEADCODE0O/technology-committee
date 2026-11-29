import "server-only";
import { db } from "@/lib/db";
import { logAudit } from "@/lib/platform";
import { deleteSupabasePublicUrls } from "@/lib/supabase/storage";

/**
 * ═══════════════════════════════════════════════════════════════
 *  نظام استدامة وحماية الباقة المجانية لـ Supabase (Free Tier Guardian)
 *  • ينظّف AuditLog الأقدم من 45 يومًا (مع الإبقاء على أحدث 500 سجل)
 *  • ينظّف رموز OTP المنتهية وإيصالات الإشعارات المنتهية (>90 يومًا)
 *  • يحذف صور التقارير السحابية المؤقتة للتقارير المعتمدة (>7 أيام) من Storage
 *  • ينظّف بقايا جداول الشات والرسائل القديمة
 *  • يحافظ على قاعدة البيانات < 80 MB والتخزين < 80 MB حتى مع +15,000 طالب
 * ═══════════════════════════════════════════════════════════════
 */

export interface MaintenanceReport {
  timestamp: string;
  deletedAuditLogs: number;
  deletedExpiredOtps: number;
  deletedOldNotificationReads: number;
  deletedCompletedReportPhotos: number;
  deletedChatMessages: number;
  deletedDirectMessages: number;
  success: boolean;
  error?: string;
}

export interface SupabaseHealthStats {
  dbSizePretty: string;
  dbSizeMb: number;
  dbLimitMb: number;
  storageFilesCount: number;
  storageSizeMb: number;
  storageLimitMb: number;
  auditLogCount: number;
  studentsCount: number;
  registrationsCount: number;
}

export async function getSupabaseHealthStats(): Promise<SupabaseHealthStats> {
  try {
    const [dbSizeRow, storageRow, auditLogCount, studentsCount, registrationsCount] =
      await Promise.all([
        db
          .$queryRawUnsafe<Array<{ db_size: string; bytes: bigint }>>(
            `SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size, pg_database_size(current_database())::bigint AS bytes`
          )
          .catch(() => [{ db_size: "غير متاح", bytes: BigInt(0) }]),
        db
          .$queryRawUnsafe<Array<{ files: number; total_bytes: bigint }>>(
            `SELECT COUNT(*)::int AS files, COALESCE(SUM((metadata->>'size')::bigint), 0)::bigint AS total_bytes FROM storage.objects`
          )
          .catch(() => [{ files: 0, total_bytes: BigInt(0) }]),
        db.auditLog.count().catch(() => 0),
        db.user.count({ where: { role: "STUDENT" } }).catch(() => 0),
        db.registration.count().catch(() => 0),
      ]);

    const dbBytes = Number(dbSizeRow?.[0]?.bytes ?? 0);
    const storageBytes = Number(storageRow?.[0]?.total_bytes ?? 0);

    return {
      dbSizePretty: dbSizeRow?.[0]?.db_size || "0 MB",
      dbSizeMb: Math.round((dbBytes / (1024 * 1024)) * 10) / 10,
      dbLimitMb: 500,
      storageFilesCount: Number(storageRow?.[0]?.files ?? 0),
      storageSizeMb: Math.round((storageBytes / (1024 * 1024)) * 100) / 100,
      storageLimitMb: 1024,
      auditLogCount,
      studentsCount,
      registrationsCount,
    };
  } catch {
    return {
      dbSizePretty: "غير متاح",
      dbSizeMb: 0,
      dbLimitMb: 500,
      storageFilesCount: 0,
      storageSizeMb: 0,
      storageLimitMb: 1024,
      auditLogCount: 0,
      studentsCount: 0,
      registrationsCount: 0,
    };
  }
}

export async function runDataRetentionMaintenance(opts?: {
  auditRetentionDays?: number;
  reportPhotosRetentionDays?: number;
}): Promise<MaintenanceReport> {
  const auditDays = opts?.auditRetentionDays ?? 45;
  const reportPhotoDays = opts?.reportPhotosRetentionDays ?? 7;

  const now = new Date();
  const cutoffAudit = new Date(now.getTime() - auditDays * 24 * 3600 * 1000);
  const cutoffNotifRead = new Date(now.getTime() - 90 * 24 * 3600 * 1000);
  const cutoffReportPhotos = new Date(now.getTime() - reportPhotoDays * 24 * 3600 * 1000);
  const cutoffChat = new Date(now.getTime() - 30 * 24 * 3600 * 1000);

  let deletedAuditLogs = 0;
  let deletedExpiredOtps = 0;
  let deletedOldNotificationReads = 0;
  let deletedCompletedReportPhotos = 0;
  let deletedChatMessages = 0;
  let deletedDirectMessages = 0;

  try {
    // 1. تنظيف AuditLog الأقدم من 45 يومًا مع الإبقاء دائمًا على آخر 500 سجل
    const newest500 = await db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      skip: 500,
      take: 1,
      select: { createdAt: true },
    });
    if (newest500.length > 0) {
      const effectiveCutoff =
        newest500[0].createdAt < cutoffAudit ? newest500[0].createdAt : cutoffAudit;
      const auditRes = await db.auditLog.deleteMany({
        where: { createdAt: { lt: effectiveCutoff } },
      });
      deletedAuditLogs = auditRes.count;
    }

    // 2. حذف رموز OTP المنتهية
    const otpRes = await db.otpCode.deleteMany({
      where: { expiresAt: { lt: now } },
    });
    deletedExpiredOtps = otpRes.count;

    // 3. حذف إيصالات قراءة الإشعارات القديمة جدًا (>90 يومًا) للإشعارات المنتهية
    const notifReadRes = await db.notificationRead.deleteMany({
      where: {
        readAt: { lt: cutoffNotifRead },
        notification: { expiresAt: { lt: now } },
      },
    });
    deletedOldNotificationReads = notifReadRes.count;

    // 4. حذف صور التقارير السحابية المؤقتة للتقارير المعتمدة (>7 أيام) من Supabase Storage
    //    مع الإبقاء على حالة التقرير COMPLETED وبياناته النصية محفوظة للأبد
    const oldCompletedDocs = await db.sessionDocument.findMany({
      where: {
        reportStatus: "COMPLETED",
        reportCompletedAt: { lt: cutoffReportPhotos },
        reportImages: { not: null },
      },
      select: { id: true, reportImages: true },
    });

    for (const doc of oldCompletedDocs) {
      if (!doc.reportImages || doc.reportImages === "[]") continue;
      try {
        const imgs = JSON.parse(doc.reportImages) as Array<{ src?: string }>;
        if (!Array.isArray(imgs) || imgs.length === 0) continue;
        const urls = imgs.map((i) => i.src).filter((u): u is string => typeof u === "string");
        if (urls.length > 0) {
          deletedCompletedReportPhotos += await deleteSupabasePublicUrls(urls);
        }
        await db.sessionDocument.update({
          where: { id: doc.id },
          data: { reportImages: "[]" },
        });
      } catch {
        // تجاهل JSON تالف
      }
    }

    // 5. تنظيف بقايا جداول الشات/الرسائل القديمة (الميزات المُزالة)
    const [chatRes, directRes] = await Promise.all([
      db.chatMessage.deleteMany({ where: { createdAt: { lt: cutoffChat } } }),
      db.directMessage.deleteMany({ where: { createdAt: { lt: cutoffChat } } }),
    ]);
    deletedChatMessages = chatRes.count;
    deletedDirectMessages = directRes.count;

    const totalCleaned =
      deletedAuditLogs +
      deletedExpiredOtps +
      deletedOldNotificationReads +
      deletedCompletedReportPhotos +
      deletedChatMessages +
      deletedDirectMessages;

    if (totalCleaned > 0) {
      await logAudit({
        action: "system.data_retention",
        entity: "Maintenance",
        summary: `صيانة تلقائية: تنظيف ${deletedAuditLogs} سجل تدقيق، ${deletedCompletedReportPhotos} صورة تقرير مؤقتة، ${deletedExpiredOtps} رمز OTP.`,
        details: {
          deletedAuditLogs,
          deletedExpiredOtps,
          deletedOldNotificationReads,
          deletedCompletedReportPhotos,
          deletedChatMessages,
          deletedDirectMessages,
        },
      });
    }

    return {
      timestamp: now.toISOString(),
      deletedAuditLogs,
      deletedExpiredOtps,
      deletedOldNotificationReads,
      deletedCompletedReportPhotos,
      deletedChatMessages,
      deletedDirectMessages,
      success: true,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "خطأ أثناء صيانة البيانات";
    console.error("runDataRetentionMaintenance error:", err);
    return {
      timestamp: now.toISOString(),
      deletedAuditLogs,
      deletedExpiredOtps,
      deletedOldNotificationReads,
      deletedCompletedReportPhotos,
      deletedChatMessages,
      deletedDirectMessages,
      success: false,
      error: errorMsg,
    };
  }
}
