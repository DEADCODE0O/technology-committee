"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Archive,
  Download,
  HardDrive,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import {
  clearVaultPhotos,
  exportFullTermBackupZip,
  getVaultStats,
  importFullTermBackupZip,
  type VaultStats,
} from "@/lib/documents/local-vault";
import { Button } from "@/components/ui/button";

export function TermBackupVaultCard({
  activeTermId,
  activeTermName,
  academicYear,
}: {
  activeTermId?: string | null;
  activeTermName?: string;
  academicYear?: string;
}) {
  const [stats, setStats] = useState<VaultStats>({
    sessionsCount: 0,
    photosCount: 0,
    totalBytes: 0,
  });
  const [busy, setBusy] = useState<"export" | "import" | "clear" | null>(null);

  const refreshStats = () => {
    getVaultStats().then(setStats).catch(() => {});
  };

  useEffect(() => {
    refreshStats();
  }, []);

  const mbLabel = (stats.totalBytes / (1024 * 1024)).toFixed(2);

  async function handleExport() {
    setBusy("export");
    try {
      const res = await exportFullTermBackupZip({
        termId: activeTermId,
        termName: activeTermName || "أرشيف-الترم",
        academicYear,
      });
      toast.success(
        `تم تصدير باك أب الترم كاملًا (${res.sessionsCount} جلسة · ${res.photosCount} صورة محلية) ✓`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر تصدير الباك أب");
    } finally {
      setBusy(null);
    }
  }

  async function handleImport(file: File) {
    setBusy("import");
    try {
      const res = await importFullTermBackupZip(file);
      refreshStats();
      toast.success(
        `تم استدعاء «${res.termName}» بنجاح: استرجاع ${res.restoredPhotos} صورة إلى ${res.restoredSessions} ورشة في أماكنها الأصلية ✓`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر استيراد ملف الباك أب");
    } finally {
      setBusy(null);
    }
  }

  async function handleClear() {
    if (
      !confirm(
        "هل تأكدت من تصدير ملف الباك أب (.zip) وحفظه على تليجرام أو درايف قبل تفريغ الصور من هذا الجهاز؟"
      )
    ) {
      return;
    }
    setBusy("clear");
    try {
      await clearVaultPhotos();
      refreshStats();
      toast.success("تم تفريغ صور الخزنة المحلية من الجهاز بنجاح ✓");
    } catch {
      toast.error("تعذّر التفريغ");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="rounded-3xl border border-cyan-500/30 bg-card p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300">
            <Archive className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-base font-extrabold text-foreground">
              خزنة الصور المحلية وباك أب الترم الكامل (.zip — 0 MB على Supabase)
            </h2>
            <p className="text-xs text-muted-foreground">
              احفظ صور وتقارير جميع ورش الترم في ملف واحد تبعته لتليجرام/درايف، واستدعه في أي وقت فترجع كل صورة في مكانها الأصلي تلقائيًا
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-2xl border border-border bg-muted/40 px-3.5 py-2 text-xs font-extrabold text-foreground">
          <HardDrive className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
          <span>
            {stats.photosCount} صورة ({stats.sessionsCount} ورش) · {mbLabel} MB محليًا
          </span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button
          type="button"
          disabled={busy !== null}
          onClick={handleExport}
          className="h-10 rounded-xl bg-gradient-to-l from-gold to-gold-light px-4 text-xs font-extrabold text-night hover:brightness-105 cursor-pointer"
        >
          {busy === "export" ? (
            <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />
          ) : (
            <Download className="ml-1.5 h-4 w-4" />
          )}
          تصدير باك أب الترم كاملًا (.zip)
        </Button>

        <label className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-4 text-xs font-extrabold text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/20">
          {busy === "import" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          استدعاء / استيراد باك أب (.zip)
          <input
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            disabled={busy !== null}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = "";
            }}
          />
        </label>

        {stats.photosCount > 0 && (
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={handleClear}
            className="h-10 rounded-xl border-rose-500/30 bg-rose-500/10 px-3.5 text-xs font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
          >
            <Trash2 className="ml-1.5 h-3.5 w-3.5" />
            تفريغ صور الجهاز
          </Button>
        )}
      </div>
    </section>
  );
}
