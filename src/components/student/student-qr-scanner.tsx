"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import jsQR from "jsqr";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  KeyRound,
  Loader2,
  ScanLine,
  Sparkles,
} from "lucide-react";
import { qrCheckIn } from "@/actions/attendance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function StudentQrScanner() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastScanMsRef = useRef<number>(0);
  const busyScanRef = useRef<boolean>(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{
    activityTitle?: string;
    sessionTitle?: string;
    sessionId?: string;
    pointsEarned?: number;
    alreadyCheckedIn?: boolean;
  } | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const handleToken = useCallback(
    (rawValue: string) => {
      if (busyScanRef.current) return;
      busyScanRef.current = true;
      stopCamera();
      startTransition(async () => {
        try {
          const res = await qrCheckIn(rawValue);
          if (res.ok) {
            setResult({
              activityTitle: res.activityTitle,
              sessionTitle: res.sessionTitle,
              sessionId: res.sessionId,
              pointsEarned: res.pointsEarned,
              alreadyCheckedIn: res.alreadyCheckedIn,
            });
            if (typeof navigator !== "undefined" && "vibrate" in navigator) {
              try {
                navigator.vibrate(120);
              } catch {}
            }
            toast.success(
              res.alreadyCheckedIn
                ? "حضورك مسجل مسبقًا في هذه الجلسة ✓"
                : `تم تسجيل حضورك في «${res.sessionTitle}» ✓`
            );
            router.refresh();
          } else {
            toast.error(res.error || "تعذّر تسجيل الحضور");
            busyScanRef.current = false;
          }
        } catch {
          toast.error("حدث خطأ أثناء تسجيل الحضور");
          busyScanRef.current = false;
        }
      });
    },
    [router, stopCamera]
  );

  const startCamera = async () => {
    setCameraError(null);
    setResult(null);
    busyScanRef.current = false;

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("المتصفح الحالي لا يدعم تشغيل الكاميرا — يمكنك إدخال رمز الحضور يدويًا بالأسفل.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);

      requestAnimationFrame(async () => {
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute("playsinline", "true");
        try {
          await video.play();
        } catch {}

        const scanLoop = (ts: number) => {
          if (!streamRef.current || busyScanRef.current) return;
          if (ts - lastScanMsRef.current >= 140) {
            lastScanMsRef.current = ts;
            const v = videoRef.current;
            const canvas = canvasRef.current;
            if (v && canvas && v.readyState === v.HAVE_ENOUGH_DATA && v.videoWidth > 0) {
              canvas.width = v.videoWidth;
              canvas.height = v.videoHeight;
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(imgData.data, imgData.width, imgData.height, {
                  inversionAttempts: "dontInvert",
                });
                if (decoded?.data) {
                  handleToken(decoded.data);
                  return;
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanLoop);
        };
        rafRef.current = requestAnimationFrame(scanLoop);
      });
    } catch {
      setCameraError("لم يتم السماح للكاميرا — فعّل إذن الكاميرا للمتصفح أو أدخل الرمز يدويًا بالأسفل.");
      stopCamera();
    }
  };

  if (result) {
    return (
      <div className="rounded-3xl border border-emerald-500/35 bg-card p-6 sm:p-8 text-center shadow-sm space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="h-9 w-9" />
        </div>
        <div>
          <p className="text-xl font-black text-emerald-700 dark:text-emerald-300">
            {result.alreadyCheckedIn ? "حضورك مسجل بالفعل ✓" : "تم تسجيل حضورك بنجاح ✓"}
          </p>
          {result.activityTitle && (
            <p className="mt-1.5 text-sm font-bold text-foreground">
              {result.activityTitle} — {result.sessionTitle}
            </p>
          )}
          {result.pointsEarned && result.pointsEarned > 0 ? (
            <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-3.5 py-1 text-xs font-black text-gold-deep dark:text-gold-light">
              <Sparkles className="h-3.5 w-3.5" />
              +{result.pointsEarned} نقطة التزام
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/panel"
            className="inline-flex h-11 items-center justify-center rounded-xl bg-gradient-to-l from-gold to-gold-light px-5 text-xs font-extrabold text-night"
          >
            العودة للرئيسية
          </Link>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResult(null);
              busyScanRef.current = false;
            }}
            className="h-11 rounded-xl text-xs font-bold"
          >
            مسح كود آخر
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* صندوق الكاميرا */}
      <div className="overflow-hidden rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-sm space-y-4">
        <div className="relative mx-auto aspect-square max-w-sm overflow-hidden rounded-2xl border border-border bg-muted/50">
          {cameraActive ? (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                className="h-full w-full object-cover"
              />
              {/* إطار توجيه المسح */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="relative h-56 w-56 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
                  <span className="absolute inset-x-3 top-1/2 h-0.5 bg-emerald-400/80 animate-pulse" />
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10 text-gold-deep dark:text-gold-light">
                <ScanLine className="h-8 w-8" />
              </div>
              <p className="text-sm font-extrabold text-foreground">
                وجّه الكاميرا نحو كود الحضور داخل القاعة
              </p>
              <p className="text-xs leading-5 text-muted-foreground">
                تعمل الكاميرا فقط عند ضغطك على الزر بالأسفل وتُغلق تلقائيًا فور تسجيل حضورك.
              </p>
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {cameraError && (
          <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-200 text-center">
            {cameraError}
          </p>
        )}

        <div className="flex justify-center">
          {!cameraActive ? (
            <Button
              type="button"
              disabled={pending}
              onClick={startCamera}
              className="h-12 w-full max-w-sm rounded-2xl bg-gradient-to-l from-emerald-600 to-emerald-500 text-sm font-black text-white shadow-md hover:brightness-105 cursor-pointer"
            >
              {pending ? (
                <Loader2 className="ml-2 h-5 w-5 animate-spin" />
              ) : (
                <Camera className="ml-2 h-5 w-5" />
              )}
              {pending ? "جارٍ تسجيل حضورك..." : "تشغيل الكاميرا لمسح الـ QR"}
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={stopCamera}
              className="h-11 w-full max-w-sm rounded-xl border-rose-500/30 bg-rose-500/10 text-xs font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
            >
              <CameraOff className="ml-2 h-4 w-4" />
              إيقاف الكاميرا
            </Button>
          )}
        </div>
      </div>

      {/* بديل الإدخال اليدوي */}
      <div className="rounded-3xl border border-border bg-card p-4 sm:p-5 shadow-sm space-y-3">
        <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground">
          <KeyRound className="h-4 w-4 text-gold" />
          أو أدخل رابط / رمز الحضور يدويًا
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            handleToken(manualCode);
          }}
          className="flex gap-2"
        >
          <Input
            dir="ltr"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="الصق رابط أو رمز الحضور هنا..."
            className="h-10 text-xs"
          />
          <Button
            type="submit"
            disabled={pending || !manualCode.trim()}
            className="h-10 shrink-0 rounded-xl bg-gold px-4 text-xs font-extrabold text-night hover:brightness-105 cursor-pointer"
          >
            تأكيد
          </Button>
        </form>
      </div>
    </div>
  );
}
