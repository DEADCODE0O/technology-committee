"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { BellRing, Loader2, Share, Smartphone, X } from "lucide-react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

const DISMISS_KEY = "eb_push_banner_dismissed_at";

export function PwaPushBanner() {
  const [mode, setMode] = useState<"hidden" | "ios_install" | "enable_push">("hidden");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // احترام الإغلاق المؤقت (لمدة 3 أيام)
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
      if (dismissedAt && Date.now() - dismissedAt < 3 * 86400 * 1000) return;
    } catch {}

    const ua = navigator.userAgent || "";
    // إخفاء بنر المتصفح داخل تطبيق أندرويد الأصلي لأن الإشعارات مدمجة أصليًا عبر WorkManager
    if (/EBAppMode\/(student|admin)/i.test(ua) || (window as unknown as { AndroidNative?: unknown }).AndroidNative) {
      return;
    }
    const isIos = /iPhone|iPad|iPod/i.test(ua);
    const isStandalone =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isIos && !isStandalone) {
      setMode("ios_install");
      return;
    }

    if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) {
      if (Notification.permission === "granted") {
        // تجديد صامت للاشتراك لضمان ربطه بالحساب الحالي
        navigator.serviceWorker
          .register("/sw.js")
          .then((reg) => reg.pushManager.getSubscription())
          .then((sub) => {
            if (sub) {
              fetch("/api/push/subscribe", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(sub.toJSON()),
              }).catch(() => {});
            }
          })
          .catch(() => {});
        return;
      }
      if (Notification.permission === "default") {
        setMode("enable_push");
      }
    }
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setMode("hidden");
  }

  async function enablePush() {
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast.info("يمكنك تفعيل الإشعارات لاحقًا من إعدادات المتصفح");
        dismiss();
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const keyRes = await fetch("/api/push/vapid-key");
      const keyJson = (await keyRes.json()) as { ok?: boolean; publicKey?: string };
      if (!keyJson.ok || !keyJson.publicKey) {
        throw new Error("تعذّر جلب مفتاح الإشعارات");
      }

      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyJson.publicKey),
      });

      const saveRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sub.toJSON()),
      });
      if (!saveRes.ok) throw new Error("تعذّر حفظ اشتراك الإشعارات");

      toast.success("تم تفعيل إشعارات الورش الجديدة بنجاح 🔔");
      setMode("hidden");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر تفعيل الإشعارات");
    } finally {
      setBusy(false);
    }
  }

  if (mode === "hidden") return null;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-gold/30 bg-gold/[0.08] px-3.5 py-2.5 text-xs">
      {mode === "ios_install" ? (
        <div className="flex items-center gap-2 text-foreground font-bold flex-1 min-w-[200px]">
          <Smartphone className="h-4 w-4 shrink-0 text-gold-deep dark:text-gold-light" />
          <span>
            ثبّت المنصة كتطبيق على الآيفون لتصلك إشعارات الورش: اضغط{" "}
            <Share className="inline h-3.5 w-3.5 text-gold" /> <strong>مشاركة</strong> ثم{" "}
            <strong>إضافة إلى الشاشة الرئيسية</strong>
          </span>
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 text-foreground font-bold flex-1 min-w-[200px]">
            <BellRing className="h-4 w-4 shrink-0 text-gold-deep dark:text-gold-light" />
            <span>فعّل الإشعارات لتصلك تنبيهات الورش الجديدة وتذكير المواعيد فورًا</span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={enablePush}
            className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-gradient-to-l from-gold to-gold-light px-3 text-[11px] font-extrabold text-night hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <BellRing className="h-3.5 w-3.5" />}
            تفعيل الإشعارات
          </button>
        </>
      )}

      <button
        type="button"
        onClick={dismiss}
        aria-label="إغلاق"
        className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60 hover:text-foreground cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
