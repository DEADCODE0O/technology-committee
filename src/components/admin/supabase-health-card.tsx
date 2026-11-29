"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Database, HardDrive, Loader2, Sparkles, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SupabaseHealthStats } from "@/lib/data-retention";

export function SupabaseHealthCard({ stats }: { stats: SupabaseHealthStats }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);

  const dbPercent = Math.min(100, Math.round((stats.dbSizeMb / stats.dbLimitMb) * 100));
  const storagePercent = Math.min(
    100,
    Math.round((stats.storageSizeMb / stats.storageLimitMb) * 100)
  );

  const runCleanup = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/cron/cleanup", { method: "POST" });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast.error(data.error || "تعذر تشغيل الصيانة");
        return;
      }
      const r = data.report;
      const total =
        (r.deletedAuditLogs || 0) +
        (r.deletedExpiredOtps || 0) +
        (r.deletedOldNotificationReads || 0) +
        (r.deletedCompletedReportPhotos || 0) +
        (r.deletedChatMessages || 0) +
        (r.deletedDirectMessages || 0);
      toast.success(
        total > 0
          ? `تمت الصيانة بنجاح: تنظيف ${total} عنصر/صورة قديمة ✓`
          : "القاعدة والتخزين نظيفان بالفعل — لا توجد ملفات زائدة ✓"
      );
      router.refresh();
    } catch {
      toast.error("حدث خطأ أثناء الاتصال بخدمة التنظيف");
    } finally {
      setRunning(false);
    }
  };

  return (
    <section className="rounded-3xl border border-border bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
            <Sparkles className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              صحة الباقة المجانية لـ Supabase
            </h2>
            <p className="text-xs text-muted-foreground">
              التنظيف التلقائي يعمل يوميًا الساعة 3 فجرًا (صور التقارير السحابية المؤقتة · السجلات القديمة · OTP)
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="sm"
          onClick={runCleanup}
          disabled={running}
          className="h-10 gap-2 rounded-xl font-bold"
        >
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          تنظيف فوري الآن
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* قاعدة البيانات */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5 text-foreground">
              <Database className="h-4 w-4 text-cyan-500" />
              قاعدة البيانات (Postgres)
            </span>
            <span className="text-muted-foreground">
              {stats.dbSizeMb} MB / {stats.dbLimitMb} MB ({dbPercent}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all ${
                dbPercent > 75 ? "bg-rose-500" : dbPercent > 45 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.max(3, dbPercent)}%` }}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {stats.studentsCount.toLocaleString("ar-EG")} طالب · {stats.registrationsCount.toLocaleString("ar-EG")} تسجيل · {stats.auditLogCount.toLocaleString("ar-EG")} سجل تدقيق
          </p>
        </div>

        {/* التخزين */}
        <div className="rounded-2xl border border-border bg-muted/30 p-4 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="flex items-center gap-1.5 text-foreground">
              <HardDrive className="h-4 w-4 text-amber-500" />
              تخزين الملفات (Storage)
            </span>
            <span className="text-muted-foreground">
              {stats.storageSizeMb} MB / {stats.storageLimitMb} MB ({storagePercent}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full rounded-full transition-all ${
                storagePercent > 75 ? "bg-rose-500" : storagePercent > 45 ? "bg-amber-500" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.max(2, storagePercent)}%` }}
            />
          </div>
          <p className="text-[11px] text-muted-foreground">
            إجمالي {stats.storageFilesCount.toLocaleString("ar-EG")} ملف مخزّن · صور التقارير الافتراضية تستخدم 0 MB (معالجة محلية)
          </p>
        </div>
      </div>
    </section>
  );
}
