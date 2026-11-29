"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  Check,
  CheckCircle2,
  Copy,
  FileText,
  Lock,
  Loader2,
  Maximize2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  lockRegistrationForPdfAction,
  rotateSessionQrTokenAction,
  toggleSessionCheckinAction,
} from "@/actions/attendance";

export function SessionWorkflowBar({
  sessionId,
  sessionTitle,
  activityTitle,
  registrationOpen,
  registeredCount,
  presentCount,
  checkinOpen: initialCheckinOpen,
  qrToken: initialQrToken,
  externalToken,
  reportStatus,
  canManage,
  canAttendance,
}: {
  sessionId: string;
  sessionTitle: string;
  activityTitle: string;
  registrationOpen: boolean;
  registeredCount: number;
  presentCount: number;
  checkinOpen: boolean;
  qrToken: string;
  externalToken: string | null;
  reportStatus: "PENDING" | "DRAFT" | "COMPLETED";
  canManage: boolean;
  canAttendance: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [checkinOpen, setCheckinOpen] = useState(initialCheckinOpen);
  const [qrToken, setQrToken] = useState(initialQrToken);
  const [showQrModal, setShowQrModal] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [copiedExt, setCopiedExt] = useState(false);

  const extBase = (
    process.env.NEXT_PUBLIC_EXTERNAL_REG_URL || "https://k9m4x2v8q7.vercel.app"
  ).replace(/\/+$/, "");
  const externalUrl = externalToken ? `${extBase}/${externalToken}` : null;
  const origin = typeof window !== "undefined" ? window.location.origin : "https://end-and-beginning.vercel.app";
  const checkinUrl = `${origin}/checkin/${qrToken}`;

  useEffect(() => {
    setCheckinOpen(initialCheckinOpen);
  }, [initialCheckinOpen]);

  useEffect(() => {
    setQrToken(initialQrToken);
  }, [initialQrToken]);

  // تدوير اختياري لكود الـ QR كل 60 ثانية لمنع مشاركة لقطات الشاشة خارج القاعة
  useEffect(() => {
    if (!showQrModal || !autoRotate || !canAttendance) return;
    const t = setInterval(() => {
      rotateSessionQrTokenAction(sessionId).then((res) => {
        if (res.ok && res.qrToken) setQrToken(res.qrToken);
      });
    }, 60000);
    return () => clearInterval(t);
  }, [showQrModal, autoRotate, canAttendance, sessionId]);

  const stage1Done = registeredCount > 0;
  const stage2Done = !registrationOpen && registeredCount > 0;
  const stage3Done = presentCount > 0;
  const stage4Done = reportStatus === "COMPLETED";

  function handleLockAndPdf() {
    startTransition(async () => {
      if (registrationOpen) {
        const res = await lockRegistrationForPdfAction(sessionId);
        if (!res.ok) {
          toast.error(res.error || "تعذّر قفل التسجيل");
          return;
        }
        toast.success("تم قفل التسجيل — افتح الآن تصدير PDF الشُّعب");
      }
      router.push(`/admin/sessions/${sessionId}?tab=documents`);
      router.refresh();
    });
  }

  function handleToggleCheckin() {
    const next = !checkinOpen;
    startTransition(async () => {
      const res = await toggleSessionCheckinAction(sessionId, next);
      if (res.ok) {
        setCheckinOpen(next);
        toast.success(next ? "تم فتح التحضير بالـ QR داخل القاعة ✓" : "تم إغلاق التحضير بالـ QR");
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر تغيير حالة التحضير");
      }
    });
  }

  function handleRotateQr() {
    startTransition(async () => {
      const res = await rotateSessionQrTokenAction(sessionId);
      if (res.ok && res.qrToken) {
        setQrToken(res.qrToken);
        toast.success("تم تجديد كود الـ QR وإلغاء القديم");
      } else {
        toast.error(res.error || "تعذّر تجديد الكود");
      }
    });
  }

  return (
    <>
      <section className="rounded-3xl border border-border bg-card p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold text-foreground">
            مراحل تنفيذ الورشة (من الفورم حتى التقرير)
          </p>
          <span className="text-[11px] font-bold text-muted-foreground">
            المسجّلون: <strong className="text-foreground">{registeredCount}</strong> · الحضور:{" "}
            <strong className="text-emerald-700 dark:text-emerald-400">{presentCount}</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          {/* المرحلة 1: فتح التسجيل */}
          <div
            className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 ${
              registrationOpen
                ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                : stage1Done
                ? "border-border bg-muted/30"
                : "border-border bg-muted/20"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-foreground">1. الفورم والتسجيل</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-extrabold text-foreground">
                {registrationOpen ? "مفتوح 🟢" : "مغلق 🔒"}
              </span>
            </div>
            {externalUrl ? (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(externalUrl).catch(() => {});
                  setCopiedExt(true);
                  toast.success("تم نسخ رابط التسجيل المستقل");
                  setTimeout(() => setCopiedExt(false), 2000);
                }}
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-2.5 text-[11px] font-extrabold text-violet-700 dark:text-violet-200 hover:bg-violet-500/20 cursor-pointer"
              >
                {copiedExt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedExt ? "تم النسخ ✓" : "نسخ الرابط المستقل"}
              </button>
            ) : (
              <Link
                href={`/admin/sessions/${sessionId}?tab=participants`}
                className="inline-flex h-8 w-full items-center justify-center rounded-xl border border-border bg-background px-2.5 text-[11px] font-bold text-foreground hover:border-gold/40"
              >
                عرض المسجلين ({registeredCount})
              </Link>
            )}
          </div>

          {/* المرحلة 2: قفل الكشف و PDF الشُّعب */}
          <div
            className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 ${
              stage2Done
                ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                : "border-border bg-muted/25"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-foreground">2. كشف PDF الشُّعب</span>
              {stage2Done && <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />}
            </div>
            {canManage ? (
              <button
                type="button"
                disabled={pending}
                onClick={handleLockAndPdf}
                className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-2.5 text-[11px] font-extrabold text-amber-900 dark:text-amber-200 hover:bg-amber-500/25 disabled:opacity-50 cursor-pointer"
              >
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
                {registrationOpen ? "قفل الكشف وPDF الشُّعب" : "فتح PDF الشُّعب"}
              </button>
            ) : (
              <Link
                href={`/admin/sessions/${sessionId}?tab=documents`}
                className="inline-flex h-8 w-full items-center justify-center rounded-xl border border-border bg-background px-2.5 text-[11px] font-bold text-foreground"
              >
                عرض PDF الشُّعب
              </Link>
            )}
          </div>

          {/* المرحلة 3: التحضير داخل القاعة بـ QR */}
          <div
            className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 ${
              checkinOpen
                ? "border-emerald-500/45 bg-emerald-500/10"
                : stage3Done
                ? "border-emerald-500/30 bg-emerald-500/[0.04]"
                : "border-border bg-muted/25"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-foreground">3. تحضير القاعة QR</span>
              <span className="text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                {checkinOpen ? "مفتوح الآن ⚡" : `${presentCount}/${registeredCount}`}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {canAttendance && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleToggleCheckin}
                  className={`inline-flex h-8 items-center justify-center gap-1 rounded-xl px-2 text-[11px] font-extrabold cursor-pointer ${
                    checkinOpen
                      ? "bg-rose-600 text-white hover:bg-rose-700"
                      : "bg-emerald-600 text-white hover:bg-emerald-700"
                  }`}
                >
                  {checkinOpen ? "إغلاق" : "فتح التحضير"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="inline-flex h-8 items-center justify-center gap-1 rounded-xl border border-gold/40 bg-gold/10 px-2 text-[11px] font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/20 cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                شاشة QR
              </button>
            </div>
          </div>

          {/* المرحلة 4: تقرير الورشة والصور */}
          <div
            className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 ${
              stage4Done
                ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                : "border-border bg-muted/25"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-foreground">4. التقرير والصور</span>
              {stage4Done ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                  {reportStatus === "DRAFT" ? "مسودة" : "مطلوب"}
                </span>
              )}
            </div>
            <Link
              href={`/admin/sessions/${sessionId}?tab=documents&sub=report`}
              className={`inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl px-2.5 text-[11px] font-extrabold ${
                stage4Done
                  ? "border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "border border-gold/35 bg-gold/10 text-gold-deep dark:text-gold-light hover:bg-gold/20"
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              {stage4Done ? "مراجعة التقرير ✓" : "إعداد تقرير PDF"}
            </Link>
          </div>
        </div>
      </section>

      {/* ── نافذة عرض QR بحجم كبير للقاعة (مع خيار التجديد التلقائي كل 60 ثانية) ── */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={() => setShowQrModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card p-6 text-center shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-right">
                <QrCode className="h-5 w-5 text-gold" />
                <div>
                  <p className="text-sm font-black text-foreground">{sessionTitle}</p>
                  <p className="text-[11px] text-muted-foreground">{activityTitle}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted/50 text-foreground hover:bg-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!checkinOpen && canAttendance && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800 dark:text-amber-200">
                  التحضير مغلق حاليًا
                </span>
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleToggleCheckin}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                >
                  افتحه الآن
                </button>
              </div>
            )}

            <div className="mx-auto w-fit rounded-3xl border-4 border-emerald-500/30 bg-white p-4 shadow-lg">
              <img
                src={`/api/qr?data=${encodeURIComponent(checkinUrl)}&size=320`}
                alt={`QR — ${sessionTitle}`}
                width={280}
                height={280}
                className="h-64 w-64 sm:h-72 sm:w-72"
              />
            </div>

            <p className="text-xs font-bold text-muted-foreground">
              وجّه كاميرا «مسح QR» داخل صفحة الطالب نحو هذا الكود لتسجيل حضورك فورًا
            </p>

            {canAttendance && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/35 p-3">
                <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoRotate}
                    onChange={(e) => setAutoRotate(e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  تجديد تلقائي كل 60ث (منع الغش)
                </label>
                <button
                  type="button"
                  disabled={pending}
                  onClick={handleRotateQr}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-card px-2.5 text-[11px] font-bold text-foreground hover:border-gold/40 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${pending ? "animate-spin" : ""}`} />
                  تجديد الآن
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
