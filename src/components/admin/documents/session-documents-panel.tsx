"use client";

// ═══════════════════════════════════════════════════════════════
//  لوحة المستندات والتقارير الرسمية للجلسة (موبايل أولاً + كمبيوتر)
//  1) طلب إقامة نشاط (كشوف الشُّعب: ZIP / PDF لشعبة / منفصل / مجمّع)
//  2) تقرير الورشة والصور (التقاط كاميرا الموبايل + ضغط تلقائي + PDF + اعتماد)
// ═══════════════════════════════════════════════════════════════

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Archive,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  ImagePlus,
  Loader2,
  Plus,
  RotateCcw,
  RotateCw,
  Save,
  Settings2,
  Sparkles,
  Trash2,
  Users,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type {
  DocBlock,
  DocGalleryImage,
  DocParticipantSource,
  ReportStatus,
  SessionDocSourceData,
  WorkshopReportOverrides,
  WorkshopRequestOverrides,
} from "@/lib/documents/types";
import {
  buildWorkshopReportBlocks,
  buildWorkshopRequestBlocks,
  filterParticipantsByMode,
  resolveReportFields,
  resolveRequestFields,
} from "@/lib/documents/session-doc-builder";
import {
  groupParticipantsByDivision,
  safeDocFilename,
  type DivisionGroup,
} from "@/lib/documents/divisions";
import {
  buildDivisionBlocks,
  exportAllDivisionsIndividually,
  exportAllDivisionsZip,
  exportBlocksToPdf,
  exportSingleDivisionPdf,
} from "@/lib/documents/pdf-exporter";
import {
  markSessionReportStatus,
  saveDocBrandingDefaults,
  saveSessionDocumentOverrides,
} from "@/actions/session-documents";
import { A4PreviewModal } from "./a4-preview-modal";
import {
  loadSessionPhotosFromVault,
  saveSessionPhotosToVault,
} from "@/lib/documents/photo-vault";

interface SessionDocumentsPanelProps {
  source: SessionDocSourceData;
  initialSubTab?: "request" | "report";
  canManage: boolean;
}

/** ضغط صور الورشة على العميل:
 *  - الوضع المحلي (0 بايت تخزين): 1600px JPEG/WebP عالي الوضوح للطباعة الفورية داخل المتصفح
 *  - الوضع السحابي المؤقت: 1400px WebP q=0.72 (~65-90KB بدل 340KB = أصغر بـ 4-5 أضعاف!)
 */
async function compressImageForReport(
  file: File,
  mode: "local" | "cloud"
): Promise<{
  blob: Blob;
  filename: string;
  naturalWidth: number;
  naturalHeight: number;
}> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const MAX_DIM = mode === "cloud" ? 1400 : 1600;
        let targetW = img.naturalWidth;
        let targetH = img.naturalHeight;

        if (targetW > MAX_DIM || targetH > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / targetW, MAX_DIM / targetH);
          targetW = Math.round(targetW * ratio);
          targetH = Math.round(targetH * ratio);
        }

        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          return resolve({
            blob: file,
            filename: file.name || "photo.jpg",
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
          });
        }

        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const mime = mode === "cloud" ? "image/webp" : "image/jpeg";
        const quality = mode === "cloud" ? 0.72 : 0.84;
        const ext = mode === "cloud" ? "webp" : "jpg";

        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob) {
              return resolve({
                blob: file,
                filename: file.name || "photo.jpg",
                naturalWidth: targetW,
                naturalHeight: targetH,
              });
            }
            const base = (file.name || "photo").replace(/\.[^.]+$/, "");
            resolve({
              blob,
              filename: `${base}.${ext}`,
              naturalWidth: targetW,
              naturalHeight: targetH,
            });
          },
          mime,
          quality
        );
      } catch (e) {
        URL.revokeObjectURL(objectUrl);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("تعذر قراءة الصورة المختارة"));
    };
    img.src = objectUrl;
  });
}

export function SessionDocumentsPanel({
  source,
  initialSubTab = "request",
  canManage,
}: SessionDocumentsPanelProps) {
  const router = useRouter();
  const [subTab, setSubTab] = useState<"request" | "report">(initialSubTab);
  const [saving, startSaveTransition] = useTransition();

  // ===== مصدر المشاركين في طلب إقامة النشاط =====
  const [participantMode, setParticipantMode] = useState<DocParticipantSource>("REGISTERED");

  // ===== وضع تخزين صور التقرير (افتراضيًا محلي فوري = 0 بايت على Supabase!) =====
  const [photoStorageMode, setPhotoStorageMode] = useState<"local" | "cloud">("local");

  // ===== التعديلات القابلة للحفظ =====
  const [requestOverrides, setRequestOverrides] = useState<WorkshopRequestOverrides>(
    source.requestOverrides || {}
  );
  const [reportOverrides, setReportOverrides] = useState<WorkshopReportOverrides>(
    source.reportOverrides || {}
  );
  const [reportImages, setReportImages] = useState<DocGalleryImage[]>(source.reportImages || []);
  const [reportStatus, setReportStatus] = useState<ReportStatus>(source.reportStatus);
  const vaultLoadedRef = useRef(false);

  // استدعاء الصور المحفوظة محليًا في خزنة الجهاز (أو المسترجعة من ملف باك أب الترم .zip) تلقائيًا
  useEffect(() => {
    let active = true;
    loadSessionPhotosFromVault(source.sessionId)
      .then((vaultImgs) => {
        if (!active) return;
        if (vaultImgs.length > 0) {
          setReportImages((prev) => {
            const existingIds = new Set(prev.map((x) => x.id));
            const merged = [...prev];
            for (const v of vaultImgs) {
              if (!existingIds.has(v.id)) merged.push(v);
            }
            return merged;
          });
        }
      })
      .finally(() => {
        vaultLoadedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [source.sessionId]);

  // مزامنة تلقائية للصور المحلية داخل خزنة الجهاز لتدخل تلقائيًا في باك أب الترم (.zip)
  useEffect(() => {
    if (!vaultLoadedRef.current) return;
    saveSessionPhotosToVault(source.sessionId, reportImages).catch(() => {});
  }, [source.sessionId, reportImages]);

  // ===== أقسام التخصيص القابلة للطي =====
  const [showRequestEditor, setShowRequestEditor] = useState(false);
  const [showReportBranding, setShowReportBranding] = useState(false);

  // ===== حالات التحميل والتصدير =====
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);

  // ===== معاينة A4 =====
  const [previewState, setPreviewState] = useState<{
    open: boolean;
    title: string;
    blocks: DocBlock[];
    onDownload?: () => Promise<void>;
    downloadLabel?: string;
  }>({ open: false, title: "", blocks: [] });

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  // ===== القيم المحسوبة للطلب =====
  const liveSource: SessionDocSourceData = useMemo(
    () => ({
      ...source,
      requestOverrides,
      reportOverrides,
      reportImages,
      reportStatus,
    }),
    [source, requestOverrides, reportOverrides, reportImages, reportStatus]
  );

  const registeredCount = source.participants.length;
  const attendedCount = useMemo(
    () => source.participants.filter((p) => p.attended).length,
    [source.participants]
  );

  const activeParticipants = useMemo(
    () => filterParticipantsByMode(source.participants, participantMode),
    [source.participants, participantMode]
  );

  const divisionStats = useMemo(
    () => groupParticipantsByDivision(activeParticipants),
    [activeParticipants]
  );

  const resolvedReq = useMemo(
    () => resolveRequestFields(liveSource, requestOverrides),
    [liveSource, requestOverrides]
  );

  const resolvedRep = useMemo(
    () => resolveReportFields(liveSource, reportOverrides),
    [liveSource, reportOverrides]
  );

  const requestBlocks = useMemo(
    () => buildWorkshopRequestBlocks(liveSource, participantMode, requestOverrides),
    [liveSource, participantMode, requestOverrides]
  );

  const reportBlocks = useMemo(
    () => buildWorkshopReportBlocks(liveSource, reportImages, reportOverrides),
    [liveSource, reportImages, reportOverrides]
  );

  const filePrefix = useMemo(
    () => safeDocFilename(resolvedReq.activityName || source.activityTitle),
    [resolvedReq.activityName, source.activityTitle]
  );

  // ===== دوال الحفظ =====
  const persistSessionDoc = async (
    payload: {
      requestOverrides?: WorkshopRequestOverrides;
      reportOverrides?: WorkshopReportOverrides;
      reportImages?: DocGalleryImage[];
      reportStatus?: ReportStatus;
    },
    successMsg?: string
  ) => {
    const res = await saveSessionDocumentOverrides(source.sessionId, payload);
    if (!res.ok) {
      toast.error(res.error || "تعذر حفظ البيانات");
      return false;
    }
    if (res.reportStatus) setReportStatus(res.reportStatus);
    if (successMsg) toast.success(successMsg);
    router.refresh();
    return true;
  };

  const handleSaveRequestOverrides = () => {
    startSaveTransition(async () => {
      await persistSessionDoc({ requestOverrides }, "تم حفظ تعديلات طلب إقامة النشاط لهذه الجلسة");
    });
  };

  const handleSaveBrandingAsDefault = (from: "request" | "report") => {
    const srcFields = from === "request" ? resolvedReq : resolvedRep;
    startSaveTransition(async () => {
      const res = await saveDocBrandingDefaults({
        institute: srcFields.institute,
        department: srcFields.department,
        committee: srcFields.committee,
        academicYear: resolvedReq.academicYear,
        rightRole: srcFields.rightRole,
        rightName: srcFields.rightName,
        leftRole: srcFields.leftRole,
        leftName: srcFields.leftName,
      });
      if (!res.ok) {
        toast.error(res.error || "تعذر حفظ الإعدادات الافتراضية");
        return;
      }
      toast.success("تم اعتماد الترويسة والتوقيعات كإعداد افتراضي لكل الورش");
      router.refresh();
    });
  };

  // ===== دوال التصدير (طلب إقامة نشاط) =====
  const handleExportZip = async () => {
    if (divisionStats.groups.length === 0) {
      toast.error("لا يوجد طلاب في القائمة الحالية للتصدير");
      return;
    }
    setBusyMessage(`جارٍ تجهيز ملف ZIP (${divisionStats.groups.length} شُعب)...`);
    try {
      await exportAllDivisionsZip(requestBlocks, divisionStats.groups, {
        prefix: `طلب_${filePrefix}`,
        zipFilename: `طلبات_${filePrefix}_حسب_الشعب.zip`,
        onProgress: (cur, tot, name) => {
          setBusyMessage(`جارٍ تجهيز ${name} (${cur} من ${tot})...`);
        },
      });
      toast.success(`تم تنزيل ملف ZIP بنجاح (${divisionStats.groups.length} ملفات PDF)`);
    } catch (err) {
      console.error(err);
      toast.error("حدث خطأ أثناء إنشاء ملف ZIP");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportSingleDivision = async (group: DivisionGroup) => {
    setBusyMessage(`جارٍ تجهيز PDF لـ ${group.name}...`);
    try {
      await exportSingleDivisionPdf(requestBlocks, group, {
        prefix: `طلب_${filePrefix}`,
        onPageProgress: (cur, tot) => {
          setBusyMessage(`جارٍ تجهيز ${group.shortName} — صفحة ${cur} من ${tot}...`);
        },
      });
      toast.success(`تم تنزيل كشف ${group.shortName}`);
    } catch (err) {
      console.error(err);
      toast.error("تعذر تصدير PDF الشعبة");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportAllSeparately = async () => {
    if (divisionStats.groups.length === 0) {
      toast.error("لا يوجد طلاب للتصدير");
      return;
    }
    setBusyMessage("جارٍ تنزيل ملفات الشُّعب منفصلة...");
    try {
      await exportAllDivisionsIndividually(requestBlocks, divisionStats.groups, {
        prefix: `طلب_${filePrefix}`,
        onProgress: (cur, tot, name) => {
          setBusyMessage(`تنزيل ${name} (${cur} من ${tot})...`);
        },
      });
      toast.success("تم تنزيل جميع ملفات الشُّعب بنجاح");
    } catch (err) {
      console.error(err);
      toast.error("حدث خطأ أثناء التنزيل المنفصل");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleExportCombinedRequest = async () => {
    if (activeParticipants.length === 0) {
      toast.error("لا يوجد طلاب للتصدير");
      return;
    }
    setBusyMessage("جارٍ تجهيز ملف PDF المجمّع...");
    try {
      await exportBlocksToPdf(requestBlocks, {
        filename: `طلب_${filePrefix}_مجمع.pdf`,
        onPageProgress: (cur, tot) => {
          setBusyMessage(`جارٍ تجهيز PDF المجمّع — صفحة ${cur} من ${tot}...`);
        },
      });
      toast.success("تم تنزيل PDF المجمّع بنجاح");
    } catch (err) {
      console.error(err);
      toast.error("تعذر تصدير PDF المجمّع");
    } finally {
      setBusyMessage(null);
    }
  };

  // ===== دوال التقرير والصور =====
  const handlePhotoFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (!canManage) {
      toast.error("ليس لديك صلاحية رفع الصور");
      return;
    }

    setUploadingPhotos(true);
    const added: DocGalleryImage[] = [];

    try {
      for (const file of Array.from(files)) {
        const compressed = await compressImageForReport(file, photoStorageMode);
        const isLand = compressed.naturalWidth > compressed.naturalHeight;

        if (photoStorageMode === "local") {
          const localUrl = URL.createObjectURL(compressed.blob);
          added.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            src: localUrl,
            caption: "",
            width: 100,
            height: 100,
            fullPage: true,
            orientation: isLand ? "landscape" : "portrait",
            naturalWidth: compressed.naturalWidth,
            naturalHeight: compressed.naturalHeight,
            autoOriented: true,
            isLocalOnly: true,
          });
          continue;
        }

        const fd = new FormData();
        fd.append("file", compressed.blob, compressed.filename);

        const res = await fetch(`/api/admin/sessions/${source.sessionId}/documents/upload-photo`, {
          method: "POST",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.url) {
          toast.error(data.error || `تعذر رفع ${file.name}`);
          continue;
        }

        added.push({
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          src: data.url,
          caption: "",
          width: 100,
          height: 100,
          fullPage: true,
          orientation: isLand ? "landscape" : "portrait",
          naturalWidth: compressed.naturalWidth,
          naturalHeight: compressed.naturalHeight,
          autoOriented: true,
          isLocalOnly: false,
        });
      }

      if (added.length > 0) {
        const nextImages = [...reportImages, ...added];
        setReportImages(nextImages);
        if (photoStorageMode === "local") {
          toast.success(
            `تم تجهيز ${added.length} ${added.length === 1 ? "صورة" : "صور"} محليًا (0 بايت تخزين على السيرفر ⚡)`
          );
        } else {
          const nextStatus: ReportStatus = reportStatus === "COMPLETED" ? "COMPLETED" : "DRAFT";
          setReportStatus(nextStatus);
          const cloudOnly = nextImages.filter((i) => !i.isLocalOnly);
          await persistSessionDoc(
            { reportImages: cloudOnly, reportStatus: nextStatus },
            `تم رفع ${added.length} ${added.length === 1 ? "صورة" : "صور"} مضغوطة WebP (تُحذف آليًا بعد التصدير/7 أيام)`
          );
        }
      }
    } catch (err) {
      console.error(err);
      toast.error("حدث خطأ أثناء معالجة الصور");
    } finally {
      setUploadingPhotos(false);
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (galleryInputRef.current) galleryInputRef.current.value = "";
    }
  };

  const updatePhotoItem = (id: string, patch: Partial<DocGalleryImage>) => {
    setReportImages((prev) => prev.map((img) => (img.id === id ? { ...img, ...patch } : img)));
  };

  const movePhoto = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= reportImages.length) return;
    const copy = [...reportImages];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    setReportImages(copy);
  };

  const deletePhoto = (id: string) => {
    const target = reportImages.find((img) => img.id === id);
    const next = reportImages.filter((img) => img.id !== id);
    setReportImages(next);

    if (target?.isLocalOnly && target.src.startsWith("blob:")) {
      URL.revokeObjectURL(target.src);
      toast.success("تم حذف الصورة المحلية");
      return;
    }

    if (canManage) {
      startSaveTransition(async () => {
        if (target?.src) {
          await fetch(`/api/admin/sessions/${source.sessionId}/documents/upload-photo`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ urls: [target.src] }),
          }).catch(() => {});
        }
        await persistSessionDoc(
          { reportImages: next.filter((i) => !i.isLocalOnly) },
          "تم حذف الصورة وتحرير مساحتها من السحابة"
        );
      });
    }
  };

  const updateElementAt = (idx: number, val: string) => {
    const next = [...resolvedRep.elements];
    next[idx] = val;
    setReportOverrides((prev) => ({ ...prev, elements: next }));
  };

  const addElementRow = () => {
    setReportOverrides((prev) => ({
      ...prev,
      elements: [...resolvedRep.elements, ""],
    }));
  };

  const removeElementRow = (idx: number) => {
    const next = resolvedRep.elements.filter((_, i) => i !== idx);
    setReportOverrides((prev) => ({ ...prev, elements: next }));
  };

  const handleSaveReportDraft = () => {
    const cleanedElements = resolvedRep.elements.map((e) => e.trim()).filter(Boolean);
    const nextOverrides: WorkshopReportOverrides = {
      ...reportOverrides,
      elements: cleanedElements,
    };
    setReportOverrides(nextOverrides);
    startSaveTransition(async () => {
      const nextStatus: ReportStatus = reportStatus === "COMPLETED" ? "COMPLETED" : "DRAFT";
      await persistSessionDoc(
        {
          reportOverrides: nextOverrides,
          reportImages: reportImages.filter((i) => !i.isLocalOnly),
          reportStatus: nextStatus,
        },
        "تم حفظ مسودة التقرير بنجاح"
      );
    });
  };

  const handleExportReportPdfAndComplete = async () => {
    const cleanedElements = resolvedRep.elements.map((e) => e.trim()).filter(Boolean);
    const nextOverrides: WorkshopReportOverrides = {
      ...reportOverrides,
      elements: cleanedElements,
    };
    const blocksForExport = buildWorkshopReportBlocks(liveSource, reportImages, nextOverrides);
    const repName = safeDocFilename(resolvedRep.activityName || source.activityTitle);

    setBusyMessage("جارٍ تجهيز ملف PDF لتقرير الورشة...");
    try {
      await exportBlocksToPdf(blocksForExport, {
        filename: `تقرير_${repName}.pdf`,
        onPageProgress: (cur, tot) => {
          setBusyMessage(`جارٍ تصدير التقرير — صفحة ${cur} من ${tot}...`);
        },
      });

      if (canManage) {
        // تنظيف أي صور سحابية مؤقتة فور تصدير الـ PDF للحفاظ على مساحة التخزين شبه صفرية
        const cloudUrls = reportImages
          .filter((i) => !i.isLocalOnly && i.src)
          .map((i) => i.src);
        if (cloudUrls.length > 0) {
          await fetch(`/api/admin/sessions/${source.sessionId}/documents/upload-photo`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ urls: cloudUrls }),
          }).catch(() => {});
        }
        await persistSessionDoc(
          {
            reportOverrides: nextOverrides,
            reportImages: [],
            reportStatus: "COMPLETED",
          },
          "تم تنزيل PDF التقرير واعتماده ✓ (تخزين سحابي: 0 بايت)"
        );
      } else {
        toast.success("تم تنزيل PDF التقرير بنجاح");
      }
    } catch (err) {
      console.error(err);
      toast.error("تعذر تصدير PDF التقرير");
    } finally {
      setBusyMessage(null);
    }
  };

  const handleToggleReportCompleted = () => {
    const target: ReportStatus = reportStatus === "COMPLETED" ? "DRAFT" : "COMPLETED";
    startSaveTransition(async () => {
      const res = await markSessionReportStatus(source.sessionId, target);
      if (!res.ok) {
        toast.error(res.error || "تعذر تحديث حالة التقرير");
        return;
      }
      setReportStatus(target);
      toast.success(
        target === "COMPLETED" ? "تم اعتماد التقرير كمكتمل ✓" : "تم إعادة فتح التقرير كمسودة"
      );
      router.refresh();
    });
  };

  const showPendingReportWarning =
    source.sessionState === "COMPLETED" && reportStatus !== "COMPLETED";

  return (
    <div className="space-y-4">
      {/* شريط التقدم العام أثناء توليد الـ PDF/ZIP */}
      {busyMessage && (
        <div className="sticky top-2 z-30 flex items-center justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm font-bold text-amber-700 dark:text-amber-200 shadow-lg backdrop-blur-md">
          <div className="flex items-center gap-2.5">
            <Loader2 className="h-5 w-5 shrink-0 animate-spin text-amber-400" />
            <span>{busyMessage}</span>
          </div>
          <span className="hidden text-xs text-amber-700 dark:text-amber-300/80 sm:inline">يرجى عدم إغلاق الصفحة</span>
        </div>
      )}

      {/* تنبيه ما بعد انتهاء المحاضرة فقط */}
      {showPendingReportWarning && (
        <div className="flex flex-col gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div>
              <p className="text-sm font-bold text-amber-700 dark:text-amber-200">
                انتهت هذه المحاضرة ومطلوب إعداد التقرير الرسمي والصور
              </p>
              <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-200/75">
                ارفع صورتين أو أكثر من الموبايل ثم اضغط «تنزيل PDF التقرير واعتماده» لإزالة هذا التنبيه تلقائيًا.
              </p>
            </div>
          </div>
          {subTab !== "report" && (
            <Button
              type="button"
              size="sm"
              onClick={() => setSubTab("report")}
              className="shrink-0 gap-1.5 bg-amber-500 text-zinc-950 hover:bg-amber-400 font-bold"
            >
              <Camera className="h-4 w-4" />
              إعداد التقرير الآن
            </Button>
          )}
        </div>
      )}

      {/* محول التابات الفرعية — أزرار كبيرة مريحة للموبايل */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl border border-border bg-surface p-1.5">
        <button
          type="button"
          onClick={() => setSubTab("request")}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition sm:text-sm ${
            subTab === "request"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted hover:bg-surface-hover hover:text-foreground"
          }`}
        >
          <FileSpreadsheet className="h-4 w-4 shrink-0" />
          <span className="truncate">طلب إقامة نشاط (الشُّعب)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubTab("report")}
          className={`flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition sm:text-sm ${
            subTab === "report"
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted hover:bg-surface-hover hover:text-foreground"
          }`}
        >
          <Camera className="h-4 w-4 shrink-0" />
          <span className="truncate">تقرير الورشة والصور</span>
          {showPendingReportWarning && (
            <span className="inline-flex h-2 w-2 shrink-0 rounded-full bg-amber-400" />
          )}
          {reportStatus === "COMPLETED" && (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          )}
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════
          التاب الأول: طلب إقامة نشاط (تصدير PDF / ZIP حسب الشُّعب)
         ═══════════════════════════════════════════════════════════════ */}
      {subTab === "request" && (
        <div className="space-y-4">
          {/* بطاقة التحكم السريع ومصدر الأسماء */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-extrabold text-foreground sm:text-lg">
                  كشوف طلب إقامة نشاط حسب الشُّعب
                </h2>
                <p className="mt-1 text-xs text-muted">
                  الاسم المطبوع في الورقة:{" "}
                  <span className="font-bold text-foreground">{resolvedReq.activityName}</span>
                  {" · "}
                  <span>
                    {resolvedReq.day} ({resolvedReq.date})
                  </span>
                </p>
              </div>

              {/* تبديل سريع: المسجلون المؤكدون مقابل الحاضرون فعليًا */}
              <div className="inline-grid w-full grid-cols-2 gap-1 rounded-xl border border-border bg-background/70 p-1 sm:w-auto">
                <button
                  type="button"
                  onClick={() => setParticipantMode("REGISTERED")}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                    participantMode === "REGISTERED"
                      ? "bg-cyan-500/20 text-cyan-700 dark:text-cyan-300 ring-1 ring-cyan-500/40"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  المسجلون ({registeredCount})
                </button>
                <button
                  type="button"
                  onClick={() => setParticipantMode("ATTENDED")}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition ${
                    participantMode === "ATTENDED"
                      ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/40"
                      : "text-muted hover:text-foreground"
                  }`}
                >
                  الحاضرون فقط ({attendedCount})
                </button>
              </div>
            </div>

            {/* أزرار التصدير الرئيسية — كبيرة وسهلة اللمس على الموبايل */}
            <div className="mt-4 flex flex-col gap-2.5">
              <Button
                type="button"
                onClick={handleExportZip}
                disabled={!!busyMessage || divisionStats.groups.length === 0}
                className="h-12 w-full gap-2 rounded-xl bg-amber-500 text-sm font-extrabold text-zinc-950 hover:bg-amber-400 sm:text-base"
              >
                {busyMessage ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Archive className="h-5 w-5" />
                )}
                تنزيل ملف ZIP لجميع الشُّعب المتاحة ({divisionStats.groups.length}{" "}
                {divisionStats.groups.length === 1 ? "ملف PDF" : "ملفات PDF"})
              </Button>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportAllSeparately}
                  disabled={!!busyMessage || divisionStats.groups.length === 0}
                  className="h-11 gap-2 rounded-xl text-xs font-bold sm:text-sm"
                >
                  <Download className="h-4 w-4" />
                  تنزيل كل شعبة منفصلة
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExportCombinedRequest}
                  disabled={!!busyMessage || activeParticipants.length === 0}
                  className="h-11 gap-2 rounded-xl text-xs font-bold sm:text-sm"
                >
                  <FileText className="h-4 w-4" />
                  PDF مجمّع للكل ({activeParticipants.length})
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setPreviewState({
                      open: true,
                      title: `معاينة طلب إقامة نشاط — ${resolvedReq.activityName} (مجمّع)`,
                      blocks: requestBlocks,
                      onDownload: handleExportCombinedRequest,
                      downloadLabel: "تنزيل PDF المجمّع",
                    })
                  }
                  disabled={activeParticipants.length === 0}
                  className="h-11 gap-2 rounded-xl text-xs font-bold sm:text-sm"
                >
                  <Eye className="h-4 w-4" />
                  معاينة ورقة A4
                </Button>
              </div>
            </div>
          </div>

          {/* بطاقات الشُّعب المكتشفة تلقائيًا */}
          {divisionStats.groups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface/50 p-8 text-center">
              <Users className="mx-auto h-8 w-8 text-muted" />
              <p className="mt-2 text-sm font-bold text-foreground">
                {participantMode === "ATTENDED"
                  ? "لا يوجد طلاب مسجّل حضورهم حتى الآن"
                  : "لا يوجد طلاب مسجلون في هذه الجلسة حتى الآن"}
              </p>
              <p className="mt-1 text-xs text-muted">
                {participantMode === "ATTENDED"
                  ? "يمكنك التبديل إلى «المسجلون» بالأعلى لتصدير كشوف جميع المسجلين قبل تسجيل الحضور."
                  : "بمجرد تسجيل الطلاب أو إضافتهم من البوابة ستظهر الشُّعب هنا تلقائيًا للطباعة."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {divisionStats.groups.map((group) => {
                const estPages = Math.max(1, Math.ceil((group.count + 12) / 30));
                return (
                  <div
                    key={group.id}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4 transition hover:border-amber-500/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-extrabold text-foreground sm:text-base">
                          {group.name}
                        </h3>
                        <p className="mt-1 text-xs text-muted">
                          {group.count} طالب ({group.percentage}%) · حوالي {estPages}{" "}
                          {estPages === 1 ? "صفحة" : "صفحات"} A4
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                        {group.count}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        onClick={() => handleExportSingleDivision(group)}
                        disabled={!!busyMessage}
                        className="h-10 flex-1 gap-1.5 rounded-xl text-xs font-bold"
                      >
                        <Download className="h-4 w-4" />
                        تنزيل PDF الشعبة
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() =>
                          setPreviewState({
                            open: true,
                            title: `معاينة كشف ${group.name}`,
                            blocks: buildDivisionBlocks(requestBlocks, group),
                            onDownload: () => handleExportSingleDivision(group),
                            downloadLabel: `تنزيل PDF ${group.shortName}`,
                          })
                        }
                        className="h-10 w-10 shrink-0 rounded-xl"
                        title="معاينة A4 لهذه الشعبة"
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* قسم التخصيص القابل للطي (الاسم العام / اليوم / التاريخ / الترويسة / التوقيعات) */}
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            <button
              type="button"
              onClick={() => setShowRequestEditor((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-right transition hover:bg-surface-hover"
            >
              <div className="flex items-center gap-2.5">
                <Settings2 className="h-4 w-4 text-amber-400" />
                <div>
                  <span className="text-sm font-bold text-foreground">
                    تخصيص بيانات الطلب والترويسة والتوقيعات
                  </span>
                  <p className="text-[11px] text-muted">
                    الاسم الافتراضي هو اسم الكورس العام ({source.activityTitle}) ويمكنك تعديل أي خانة بحرية
                  </p>
                </div>
              </div>
              {showRequestEditor ? (
                <ChevronUp className="h-4 w-4 shrink-0 text-muted" />
              ) : (
                <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
              )}
            </button>

            {showRequestEditor && (
              <div className="space-y-4 border-t border-border p-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <Label className="text-xs font-bold">اسم النشاط / الورشة المطبوع في الورقة</Label>
                      {source.sessionTitle !== source.activityTitle && (
                        <button
                          type="button"
                          onClick={() =>
                            setRequestOverrides((p) => ({
                              ...p,
                              activityName:
                                resolvedReq.activityName === source.activityTitle
                                  ? source.sessionTitle
                                  : source.activityTitle,
                            }))
                          }
                          className="text-[11px] font-semibold text-cyan-400 hover:underline"
                        >
                          {resolvedReq.activityName === source.activityTitle
                            ? `استخدام اسم المحاضرة (${source.sessionTitle})`
                            : `العودة للاسم العام (${source.activityTitle})`}
                        </button>
                      )}
                    </div>
                    <Input
                      value={requestOverrides.activityName ?? resolvedReq.activityName}
                      onChange={(e) =>
                        setRequestOverrides((p) => ({ ...p, activityName: e.target.value }))
                      }
                    />
                  </div>

                  <div>
                    <Label className="mb-1 block text-xs font-bold">اليوم</Label>
                    <Input
                      value={requestOverrides.day ?? resolvedReq.day}
                      onChange={(e) => setRequestOverrides((p) => ({ ...p, day: e.target.value }))}
                    />
                  </div>

                  <div>
                    <Label className="mb-1 block text-xs font-bold">التاريخ</Label>
                    <Input
                      value={requestOverrides.date ?? resolvedReq.date}
                      onChange={(e) => setRequestOverrides((p) => ({ ...p, date: e.target.value }))}
                    />
                  </div>

                  <div>
                    <Label className="mb-1 block text-xs font-bold">العام الأكاديمي</Label>
                    <Input
                      value={requestOverrides.academicYear ?? resolvedReq.academicYear}
                      onChange={(e) =>
                        setRequestOverrides((p) => ({ ...p, academicYear: e.target.value }))
                      }
                    />
                  </div>

                  <div>
                    <Label className="mb-1 block text-xs font-bold">عنوان الكشف أعلى الجدول</Label>
                    <Input
                      value={requestOverrides.tableIntro ?? resolvedReq.tableIntro}
                      onChange={(e) =>
                        setRequestOverrides((p) => ({ ...p, tableIntro: e.target.value }))
                      }
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <Label className="mb-1 block text-xs font-bold">نص طلب الموافقة</Label>
                    <Input
                      value={requestOverrides.requestIntro ?? resolvedReq.requestIntro}
                      onChange={(e) =>
                        setRequestOverrides((p) => ({ ...p, requestIntro: e.target.value }))
                      }
                    />
                  </div>
                </div>

                {/* الترويسة والتوقيعات */}
                <div className="border-t border-border pt-3">
                  <p className="mb-2.5 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                    الترويسة الرسمية والتوقيعات (خاصة بالورق المطبوع فقط)
                  </p>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <Label className="mb-1 block text-xs">المعهد</Label>
                      <Input
                        value={requestOverrides.institute ?? resolvedReq.institute}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, institute: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">الإدارة</Label>
                      <Input
                        value={requestOverrides.department ?? resolvedReq.department}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, department: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">اللجنة</Label>
                      <Input
                        value={requestOverrides.committee ?? resolvedReq.committee}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({
                            ...p,
                            committee: e.target.value,
                            title: e.target.value,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-border/70 bg-background/40 p-3">
                      <Label className="block text-xs font-bold">التوقيع الأيمن — الصفة والاسم</Label>
                      <Input
                        placeholder="الصفة"
                        value={requestOverrides.rightRole ?? resolvedReq.rightRole}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, rightRole: e.target.value }))
                        }
                      />
                      <Input
                        placeholder="الاسم"
                        value={requestOverrides.rightName ?? resolvedReq.rightName}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, rightName: e.target.value }))
                        }
                      />
                    </div>

                    <div className="space-y-2 rounded-xl border border-border/70 bg-background/40 p-3">
                      <Label className="block text-xs font-bold">التوقيع الأيسر — الصفة والاسم</Label>
                      <Input
                        placeholder="الصفة"
                        value={requestOverrides.leftRole ?? resolvedReq.leftRole}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, leftRole: e.target.value }))
                        }
                      />
                      <Input
                        placeholder="الاسم"
                        value={requestOverrides.leftName ?? resolvedReq.leftName}
                        onChange={(e) =>
                          setRequestOverrides((p) => ({ ...p, leftName: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleSaveRequestOverrides}
                      disabled={saving}
                      className="gap-1.5"
                    >
                      {saving ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      حفظ التعديلات للجلسة
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSaveBrandingAsDefault("request")}
                      disabled={saving}
                      className="gap-1.5"
                    >
                      <Sparkles className="h-4 w-4" />
                      حفظ الترويسة والتوقيعات كافتراضي للكل
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setRequestOverrides({})}
                      className="gap-1 text-xs text-muted"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      استعادة التلقائي
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════
          التاب الثاني: تقرير الورشة والصور 📸
         ═══════════════════════════════════════════════════════════════ */}
      {subTab === "report" && (
        <div className="space-y-4">
          {/* شريط حالة التقرير */}
          <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              {reportStatus === "COMPLETED" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  تم إنجاز التقرير واعتماده
                </span>
              ) : reportStatus === "DRAFT" ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-extrabold text-cyan-700 dark:text-cyan-300">
                  <Clock className="h-4 w-4" />
                  مسودة محفوظة
                </span>
              ) : showPendingReportWarning ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" />
                  مطلوب التقرير
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-muted">
                  <FileText className="h-4 w-4" />
                  جاهز للإعداد
                </span>
              )}
              <span className="text-xs text-muted">
                {reportImages.length} {reportImages.length === 1 ? "صورة" : "صور"} مرفقة
              </span>
            </div>

            {canManage && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleToggleReportCompleted}
                disabled={saving}
                className="gap-1.5 text-xs font-bold"
              >
                {reportStatus === "COMPLETED" ? (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    إعادة فتح كمسودة
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    تعليم التقرير كمكتمل
                  </>
                )}
              </Button>
            )}
          </div>

          {/* 1) منطقة التقاط ورفع صور الورشة (مخصصة للموبايل أولاً) */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-extrabold text-foreground sm:text-base">
                  صور الورشة (تُطبع كل صورة في صفحة A4 كاملة)
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {photoStorageMode === "local"
                    ? "الوضع المحلي الفوري: 0 بايت تخزين على Supabase — الصور تُعالج داخل جهازك لإنتاج PDF فورًا ⚡"
                    : "مسودة سحابية مؤقتة: ضغط فائق WebP (~70KB) وتُحذف آليًا من السحابة فور تصدير PDF أو بعد 7 أيام"}
                </p>
              </div>

              {canManage && (
                <div className="inline-grid w-full grid-cols-2 gap-1 rounded-xl border border-border bg-background/70 p-1 sm:w-auto shrink-0">
                  <button
                    type="button"
                    onClick={() => setPhotoStorageMode("local")}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                      photoStorageMode === "local"
                        ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 ring-1 ring-emerald-500/40"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    محلي فوري (0 MB)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhotoStorageMode("cloud")}
                    className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition ${
                      photoStorageMode === "cloud"
                        ? "bg-cyan-500/20 text-cyan-600 dark:text-cyan-300 ring-1 ring-cyan-500/40"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    مسودة سحابية مؤقتة
                  </button>
                </div>
              )}
            </div>

            {/* hidden native file inputs for camera & gallery */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handlePhotoFilesSelected(e.target.files)}
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => handlePhotoFilesSelected(e.target.files)}
            />

            {canManage && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={uploadingPhotos}
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-3 text-sm font-extrabold text-amber-700 dark:text-amber-200 transition active:scale-[0.99] hover:bg-amber-500/20 disabled:opacity-60"
                >
                  {uploadingPhotos ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <Camera className="h-5 w-5" />
                  )}
                  التقاط صورة بالكاميرا
                </button>

                <button
                  type="button"
                  disabled={uploadingPhotos}
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex min-h-[56px] items-center justify-center gap-2.5 rounded-xl border border-dashed border-border bg-background/60 px-4 py-3 text-sm font-bold text-foreground transition active:scale-[0.99] hover:border-primary/50 hover:bg-surface-hover disabled:opacity-60"
                >
                  {uploadingPhotos ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-cyan-400" />
                  )}
                  اختيار صور من الجهاز / المعرض
                </button>
              </div>
            )}

            {/* شبكة الصور المرفوعة */}
            {reportImages.length > 0 && (
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {reportImages.map((img, idx) => (
                  <div
                    key={img.id}
                    className="overflow-hidden rounded-xl border border-border bg-background/50"
                  >
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-card">
                      <img
                        src={img.src}
                        alt={img.caption || `صورة ${idx + 1}`}
                        className="h-full w-full object-contain"
                      />
                      <span className="absolute right-2 top-2 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                        صورة {idx + 1} · {img.orientation === "landscape" ? "عرضي A4" : "طولي A4"}
                      </span>
                    </div>

                    <div className="space-y-2.5 p-3">
                      <Input
                        value={img.caption}
                        placeholder="وصف اختياري يظهر أسفل الصورة في الـ PDF..."
                        onChange={(e) => updatePhotoItem(img.id, { caption: e.target.value })}
                        className="h-9 text-xs"
                        disabled={!canManage}
                      />

                      {canManage && (
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                updatePhotoItem(img.id, {
                                  orientation:
                                    img.orientation === "landscape" ? "portrait" : "landscape",
                                  autoOriented: true,
                                })
                              }
                              className="h-8 gap-1 px-2.5 text-[11px]"
                              title="تبديل اتجاه صفحة A4 بين عرضي وطولي"
                            >
                              <RotateCw className="h-3.5 w-3.5" />
                              تبديل الاتجاه
                            </Button>

                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={idx === 0}
                              onClick={() => movePhoto(idx, -1)}
                              className="h-8 w-8"
                              title="نقل لأعلى"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </Button>

                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={idx === reportImages.length - 1}
                              onClick={() => movePhoto(idx, 1)}
                              className="h-8 w-8"
                              title="نقل لأسفل"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </Button>
                          </div>

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={() => deletePhoto(img.id)}
                            className="h-8 w-8 text-rose-400 hover:bg-rose-500/15 hover:text-rose-300"
                            title="حذف الصورة"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2) بيانات التقرير المعبأة تلقائيًا والقابلة للتعديل */}
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <h3 className="mb-3 text-sm font-extrabold text-foreground sm:text-base">
              بيانات ونقاط تقرير الورشة
            </h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <div className="mb-1 flex items-center justify-between gap-2">
                  <Label className="text-xs font-bold">اسم الورشة في التقرير</Label>
                  {source.sessionTitle !== source.activityTitle && (
                    <button
                      type="button"
                      onClick={() =>
                        setReportOverrides((p) => ({
                          ...p,
                          activityName:
                            resolvedRep.activityName === source.activityTitle
                              ? source.sessionTitle
                              : source.activityTitle,
                        }))
                      }
                      className="text-[11px] font-semibold text-cyan-400 hover:underline"
                    >
                      {resolvedRep.activityName === source.activityTitle
                        ? `استخدام اسم المحاضرة (${source.sessionTitle})`
                        : `العودة للاسم العام (${source.activityTitle})`}
                    </button>
                  )}
                </div>
                <Input
                  value={reportOverrides.activityName ?? resolvedRep.activityName}
                  onChange={(e) =>
                    setReportOverrides((p) => ({ ...p, activityName: e.target.value }))
                  }
                  disabled={!canManage}
                />
              </div>

              <div>
                <Label className="mb-1 block text-xs font-bold">اليوم</Label>
                <Input
                  value={reportOverrides.day ?? resolvedRep.day}
                  onChange={(e) => setReportOverrides((p) => ({ ...p, day: e.target.value }))}
                  disabled={!canManage}
                />
              </div>

              <div>
                <Label className="mb-1 block text-xs font-bold">التاريخ</Label>
                <Input
                  value={reportOverrides.date ?? resolvedRep.date}
                  onChange={(e) => setReportOverrides((p) => ({ ...p, date: e.target.value }))}
                  disabled={!canManage}
                />
              </div>

              <div>
                <Label className="mb-1 block text-xs font-bold">اسم المقدِّم / المحاضر</Label>
                <Input
                  placeholder="مثال: الطالب / أحمد محمد"
                  value={reportOverrides.presenterName ?? resolvedRep.presenterName}
                  onChange={(e) =>
                    setReportOverrides((p) => ({ ...p, presenterName: e.target.value }))
                  }
                  disabled={!canManage}
                />
              </div>

              <div>
                <Label className="mb-1 block text-xs font-bold">الشعبة / الصفة (اختياري)</Label>
                <Input
                  placeholder="مثال: شعبة نظم المعلومات"
                  value={reportOverrides.presenterDepartment ?? resolvedRep.presenterDepartment}
                  onChange={(e) =>
                    setReportOverrides((p) => ({ ...p, presenterDepartment: e.target.value }))
                  }
                  disabled={!canManage}
                />
              </div>
            </div>

            {/* عناصر ومحاور الورشة */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <Label className="text-xs font-bold">العناصر الرئيسية التي تناولتها الورشة</Label>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={addElementRow}
                    className="h-8 gap-1 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    إضافة نقطة
                  </Button>
                )}
              </div>

              <div className="space-y-2">
                {resolvedRep.elements.map((el, idx) => (
                  <div key={`rep-el-${idx}`} className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-500/15 text-xs font-extrabold text-amber-700 dark:text-amber-300">
                      {idx + 1}
                    </span>
                    <Input
                      value={el}
                      onChange={(e) => updateElementAt(idx, e.target.value)}
                      placeholder={`النقطة ${idx + 1}...`}
                      disabled={!canManage}
                    />
                    {canManage && resolvedRep.elements.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => removeElementRow(idx)}
                        className="h-9 w-9 shrink-0 text-rose-400 hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* خيارات متقدمة للتقرير (الترويسة + التوقيعات + تخصيص الفقرة) */}
            <div className="mt-4 overflow-hidden rounded-xl border border-border/80">
              <button
                type="button"
                onClick={() => setShowReportBranding((v) => !v)}
                className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-bold text-muted hover:bg-surface-hover hover:text-foreground"
              >
                <span className="flex items-center gap-2">
                  <Settings2 className="h-3.5 w-3.5 text-amber-400" />
                  خيارات متقدمة (الترويسة، التحية، نص الفقرة، التوقيعات)
                </span>
                {showReportBranding ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showReportBranding && (
                <div className="space-y-3 border-t border-border p-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <Label className="mb-1 block text-xs">عنوان المستند</Label>
                      <Input
                        value={reportOverrides.title ?? resolvedRep.title}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, title: e.target.value }))
                        }
                      />
                    </div>
                    <div>
                      <Label className="mb-1 block text-xs">التحية الافتتاحية</Label>
                      <Input
                        value={reportOverrides.greeting ?? resolvedRep.greeting}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, greeting: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div>
                    <Label className="mb-1 block text-xs">
                      نص الفقرة المخصص (اتركه فارغًا لاستخدام الصياغة التلقائية المنسّقة)
                    </Label>
                    <Textarea
                      rows={3}
                      placeholder="اختياري — اكتب نص الفقرة يدويًا فقط إذا أردت تجاوز الصياغة التلقائية..."
                      value={reportOverrides.customBodyHtml ?? ""}
                      onChange={(e) =>
                        setReportOverrides((p) => ({
                          ...p,
                          customBodyHtml: e.target.value.trim() ? e.target.value : undefined,
                        }))
                      }
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="space-y-2 rounded-xl border border-border/70 bg-background/40 p-3">
                      <Label className="block text-xs font-bold">التوقيع الأيمن</Label>
                      <Input
                        value={reportOverrides.rightRole ?? resolvedRep.rightRole}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, rightRole: e.target.value }))
                        }
                      />
                      <Input
                        value={reportOverrides.rightName ?? resolvedRep.rightName}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, rightName: e.target.value }))
                        }
                      />
                    </div>
                    <div className="space-y-2 rounded-xl border border-border/70 bg-background/40 p-3">
                      <Label className="block text-xs font-bold">التوقيع الأيسر</Label>
                      <Input
                        value={reportOverrides.leftRole ?? resolvedRep.leftRole}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, leftRole: e.target.value }))
                        }
                      />
                      <Input
                        value={reportOverrides.leftName ?? resolvedRep.leftName}
                        onChange={(e) =>
                          setReportOverrides((p) => ({ ...p, leftName: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3) شريط الإجراءات النهائية للتقرير (بارز وسهل اللمس على الموبايل) */}
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="flex flex-col gap-2.5">
              <Button
                type="button"
                onClick={handleExportReportPdfAndComplete}
                disabled={!!busyMessage || uploadingPhotos}
                className="h-12 w-full gap-2 rounded-xl bg-emerald-500 text-sm font-extrabold text-zinc-950 hover:bg-emerald-400 sm:text-base"
              >
                {busyMessage ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Download className="h-5 w-5" />
                )}
                تنزيل PDF التقرير واعتماده ✓ ({reportImages.length + 1}{" "}
                {reportImages.length === 0 ? "صفحة" : "صفحات"})
              </Button>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setPreviewState({
                      open: true,
                      title: `معاينة تقرير الورشة — ${resolvedRep.activityName}`,
                      blocks: reportBlocks,
                      onDownload: handleExportReportPdfAndComplete,
                      downloadLabel: "تنزيل PDF واعتماد",
                    })
                  }
                  className="h-11 gap-2 rounded-xl text-xs font-bold sm:text-sm"
                >
                  <Eye className="h-4 w-4" />
                  معاينة A4 كاملة
                </Button>

                {canManage && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleSaveReportDraft}
                    disabled={saving || uploadingPhotos}
                    className="h-11 gap-2 rounded-xl text-xs font-bold sm:text-sm"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    حفظ المسودة
                  </Button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة المعاينة الحية لورق A4 */}
      <A4PreviewModal
        open={previewState.open}
        onClose={() => setPreviewState((p) => ({ ...p, open: false }))}
        title={previewState.title}
        blocks={previewState.blocks}
        onDownload={previewState.onDownload}
        downloading={!!busyMessage}
        downloadLabel={previewState.downloadLabel}
      />
    </div>
  );
}
