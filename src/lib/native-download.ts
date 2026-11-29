"use client";

// ═══════════════════════════════════════════════════════════════
//  جسر حفظ ومشاركة الملفات الأصلي لأندرويد (Native Save As + Share)
//  • داخل تطبيق أندرويد (window.AndroidNative): يفتح مستعرض مسار ومجلد الحفظ
//    الأصلي ACTION_CREATE_DOCUMENT + خيار المشاركة الفورية (واتساب/تليجرام)
//  • في متصفح الويب العادي: يحمّل الملف مباشرة بالطريقة القياسية
// ═══════════════════════════════════════════════════════════════

interface AndroidNativeBridge {
  appMode?: string;
  saveFileBase64?: (filename: string, mimeType: string, base64Data: string) => void;
  shareFileBase64?: (filename: string, mimeType: string, base64Data: string, title?: string) => void;
  triggerNotificationCheck?: () => void;
}

declare global {
  interface Window {
    AndroidNative?: AndroidNativeBridge;
  }
}

export function isAndroidNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    window.AndroidNative ||
      (typeof navigator !== "undefined" && /EBAppMode\/(student|admin)/i.test(navigator.userAgent))
  );
}

export function getAndroidAppMode(): "student" | "admin" | null {
  if (typeof window === "undefined") return null;
  if (window.AndroidNative?.appMode === "student") return "student";
  if (window.AndroidNative?.appMode === "admin") return "admin";
  if (typeof navigator !== "undefined") {
    if (/EBAppMode\/student/i.test(navigator.userAgent)) return "student";
    if (/EBAppMode\/admin/i.test(navigator.userAgent)) return "admin";
  }
  return null;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error || new Error("تعذّر قراءة الملف"));
    reader.readAsDataURL(blob);
  });
}

/**
 * يحفظ أي ملف (PDF / ZIP / Excel / CSV) عبر:
 * 1) نافذة اختيار مسار ومجلد الحفظ الأصلية في أندرويد (Save As / Share) عند التشغيل داخل APK
 * 2) التنزيل القياسي في المتصفح عند التشغيل على الويب
 */
export async function saveOrDownloadBlob(
  blob: Blob,
  filename: string,
  mimeType?: string
): Promise<void> {
  const mime = mimeType || blob.type || "application/octet-stream";

  if (typeof window !== "undefined" && window.AndroidNative?.saveFileBase64) {
    const base64 = await blobToBase64(blob);
    window.AndroidNative.saveFileBase64(filename, mime, base64);
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
