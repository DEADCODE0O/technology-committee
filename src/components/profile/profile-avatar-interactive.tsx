"use client";

// ═══════════════════════════════════════════════════════════════
//  الصورة الشخصية التفاعلية — رفع صورة + اختيار شخصية جاهزة + خزانة الإطارات
//  • النقر على الكاميرا يفتح معرض/كاميرا الهاتف مباشرة (مع ضغط WebP ≤ 30KB)
//  • اختيار فوري من 12 شخصية طلابية جاهزة بنقرة واحدة
//  • فتح خزانة الإطارات المدمجة لمعاينة وتثبيت أي إطار مباشرة
// ═══════════════════════════════════════════════════════════════

import { useState, useRef, useTransition } from "react";
import { toast } from "sonner";
import { Camera, RotateCcw, Trash2, Loader2, Sparkles, Users, Check, X } from "lucide-react";
import { AvatarWithFrame } from "@/components/ui/avatar-with-frame";
import { FrameWardrobeInline } from "@/components/profile/frame-wardrobe-inline";
import { PRESET_AVATARS } from "@/lib/avatars";
import { restoreAccountAvatarAction, setAvatarUrlAction } from "@/actions/profile";

interface ProfileAvatarInteractiveProps {
  user: {
    fullName: string;
    avatarUrl?: string | null;
    accountAvatarUrl?: string | null;
    avatarFrameId?: string | null;
    level: number;
    points: number;
    provider: string;
  };
  framesVisible?: boolean;
}

export function ProfileAvatarInteractive({
  user,
  framesVisible = true,
}: ProfileAvatarInteractiveProps) {
  const [currentAvatarUrl, setCurrentAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [currentFrameId, setCurrentFrameId] = useState<string | null>(user.avatarFrameId ?? null);
  const [isUploading, setIsUploading] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [openDrawer, setOpenDrawer] = useState<"none" | "presets" | "frames">("none");

  const fileInputRef = useRef<HTMLInputElement>(null);

  const hasPhoto = Boolean(currentAvatarUrl && currentAvatarUrl !== "INITIALS");
  const hasAccountPhoto = Boolean(user.accountAvatarUrl || user.provider === "GOOGLE");

  const compressImage = (file: File): Promise<File> => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new window.Image();
        img.onload = () => {
          try {
            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(file);

            const maxSize = 512;
            canvas.width = maxSize;
            canvas.height = maxSize;

            const minDim = Math.min(img.naturalWidth, img.naturalHeight);
            const sx = (img.naturalWidth - minDim) / 2;
            const sy = (img.naturalHeight - minDim) / 2;

            ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, maxSize, maxSize);

            canvas.toBlob(
              (blob) => {
                if (blob) {
                  resolve(
                    new File([blob], "avatar.webp", {
                      type: "image/webp",
                      lastModified: Date.now(),
                    })
                  );
                } else {
                  resolve(file);
                }
              },
              "image/webp",
              0.82
            );
          } catch {
            resolve(file);
          }
        };
        img.src = reader.result as string;
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      toast.error("حجم الصورة يجب ألا يتجاوز 20 ميجابايت");
      return;
    }

    setIsUploading(true);
    try {
      const compressed = await compressImage(file);
      const formData = new FormData();
      formData.append("file", compressed);

      const res = await fetch("/api/profile/upload-avatar", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || "تعذر رفع الصورة");
      }

      setCurrentAvatarUrl(data.url);
      toast.success("تم تحديث صورتك الشخصية بنجاح! 📸");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "فشل رفع الصورة");
    } finally {
      setIsUploading(false);
      if (e.target) e.target.value = "";
    }
  };

  const handlePickPreset = (src: string, name: string) => {
    startTransition(async () => {
      const res = await setAvatarUrlAction(src);
      if (res.ok) {
        setCurrentAvatarUrl(src);
        toast.success(`تم اختيار شخصية «${name}» بنجاح ✨`);
      } else {
        toast.error(res.error || "تعذر تحديث الصورة الرمزية");
      }
    });
  };

  const handleRestoreAccountAvatar = () => {
    startTransition(async () => {
      const res = await restoreAccountAvatarAction();
      if (res.ok && res.avatarUrl) {
        setCurrentAvatarUrl(res.avatarUrl);
        toast.success("تمت استعادة صورتك الأصلية من Google بنجاح! 📸");
      } else {
        toast.error(res.error || "تعذر استعادة صورة الحساب");
      }
    });
  };

  const handleDeleteAvatar = () => {
    startTransition(async () => {
      const res = await setAvatarUrlAction("INITIALS");
      if (res.ok) {
        setCurrentAvatarUrl(null);
        toast.success("تمت إزالة صورتك الشخصية والعودة للشعار البسيط");
      } else {
        toast.error(res.error || "تعذر إزالة الصورة");
      }
    });
  };

  return (
    <div className="flex flex-col items-center sm:items-start gap-3 w-full">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* ── 1. الصورة الشخصية مع الإطار وأيقونة الكاميرا ── */}
      <div className="relative inline-block p-2">
        <button
          type="button"
          disabled={isUploading || isPending}
          onClick={() => fileInputRef.current?.click()}
          className="relative group focus:outline-none rounded-full cursor-pointer transition-all hover:ring-4 hover:ring-gold/35 hover:scale-[1.03] disabled:opacity-50"
          title="انقر لتغيير صورتك الشخصية مباشرة من جهازك"
          aria-label="تغيير الصورة الشخصية"
        >
          <AvatarWithFrame
            avatarUrl={currentAvatarUrl}
            name={user.fullName}
            frameId={currentFrameId}
            framesVisible={framesVisible}
            size="2xl"
            level={user.level}
            showLevel
          />

          <span
            className="absolute bottom-1 end-1 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-[#121b22] text-gold border-2 border-gold/70 shadow-2xl transition-all group-hover:scale-110 group-hover:bg-gold group-hover:text-night"
            title="اختر صورة جديدة من جهازك"
          >
            {isUploading || isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-gold" />
            ) : (
              <Camera className="h-4 w-4" />
            )}
          </span>
        </button>
      </div>

      {/* ── 2. أزرار التخصيص السريعة والواضحة ── */}
      <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
        <button
          type="button"
          disabled={isUploading || isPending}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/85 hover:bg-muted px-3 py-1.5 text-[11px] font-bold text-foreground transition-all shadow-sm active:scale-95 cursor-pointer"
        >
          <Camera className="h-3.5 w-3.5 text-gold" />
          <span>رفع صورة</span>
        </button>

        <button
          type="button"
          disabled={isPending}
          onClick={() => setOpenDrawer(openDrawer === "presets" ? "none" : "presets")}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition-all shadow-sm active:scale-95 cursor-pointer ${
            openDrawer === "presets"
              ? "border-gold bg-gold/15 text-gold-deep dark:text-gold-light"
              : "border-border bg-card/85 hover:bg-muted text-foreground"
          }`}
        >
          <Users className="h-3.5 w-3.5 text-gold" />
          <span>شخصيات جاهزة</span>
        </button>

        {framesVisible && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => setOpenDrawer(openDrawer === "frames" ? "none" : "frames")}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-extrabold transition-all shadow-sm active:scale-95 cursor-pointer ${
              openDrawer === "frames"
                ? "border-gold bg-gold text-night"
                : "border-gold/45 bg-gold/10 hover:bg-gold/20 text-gold-deep dark:text-gold-light"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>الإطارات</span>
          </button>
        )}

        {hasAccountPhoto && (
          <button
            type="button"
            disabled={isUploading || isPending}
            onClick={handleRestoreAccountAvatar}
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card/80 hover:bg-muted px-2.5 py-1.5 text-[10px] font-bold text-muted-foreground hover:text-gold transition-all cursor-pointer"
          >
            <RotateCcw className="h-3 w-3 text-gold" />
            <span>صورة Google</span>
          </button>
        )}

        {hasPhoto && (
          <button
            type="button"
            disabled={isUploading || isPending}
            onClick={handleDeleteAvatar}
            className="inline-flex items-center gap-1 rounded-full border border-red-500/20 bg-red-500/10 hover:bg-red-500/20 px-2.5 py-1.5 text-[10px] font-bold text-red-500 transition-all cursor-pointer"
          >
            <Trash2 className="h-3 w-3" />
            <span>إزالة</span>
          </button>
        )}
      </div>

      {/* ── 3. درج الشخصيات الجاهزة (12 شخصية) ── */}
      {openDrawer === "presets" && (
        <div className="mt-2 w-full rounded-2xl border border-gold/30 bg-card/95 p-4 shadow-xl">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-extrabold text-foreground">
              اختر شخصية جاهزة لصورتك الرمزية
            </span>
            <button
              type="button"
              onClick={() => setOpenDrawer("none")}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2.5">
            {PRESET_AVATARS.map((av) => {
              const selected = currentAvatarUrl === av.src;
              return (
                <button
                  key={av.id}
                  type="button"
                  disabled={isPending}
                  onClick={() => handlePickPreset(av.src, av.name)}
                  className={`relative flex flex-col items-center gap-1 rounded-2xl border p-2 transition-all cursor-pointer ${
                    selected
                      ? "border-gold bg-gold/15 ring-2 ring-gold/40"
                      : "border-border bg-muted/30 hover:border-gold/50"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={av.src}
                    alt={av.name}
                    className="h-12 w-12 rounded-full object-cover bg-background"
                  />
                  <span className="text-[10px] font-bold text-foreground truncate w-full text-center">
                    {av.name}
                  </span>
                  {selected && (
                    <span className="absolute top-1 end-1 flex h-4 w-4 items-center justify-center rounded-full bg-gold text-night">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ── 4. خزانة الإطارات المدمجة مباشرة في الملف الشخصي ── */}
      {openDrawer === "frames" && framesVisible && (
        <div className="mt-2 w-full rounded-2xl border border-gold/30 bg-card/95 p-3 sm:p-4 shadow-xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-extrabold text-gold-deep dark:text-gold-light flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" />
              خزانة إطارات التميز (اختر إطارًا لمعاينته وتثبيته)
            </span>
            <button
              type="button"
              onClick={() => setOpenDrawer("none")}
              className="rounded-lg p-1 text-muted-foreground hover:bg-muted cursor-pointer"
              aria-label="إغلاق"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <FrameWardrobeInline
            user={{
              fullName: user.fullName,
              avatarUrl: currentAvatarUrl,
              avatarFrameId: currentFrameId,
              level: user.level,
              points: user.points,
            }}
            onFrameChanged={(nextId) => setCurrentFrameId(nextId)}
          />
        </div>
      )}
    </div>
  );
}
