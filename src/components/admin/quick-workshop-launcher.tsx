"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Zap,
  ChevronDown,
  ChevronUp,
  Loader2,
  Copy,
  Check,
  FileText,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { quickLaunchWorkshopAction } from "@/actions/activities";

export function QuickWorkshopLauncher() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const tomorrowDefault = () => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    d.setHours(12, 0, 0, 0);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState(tomorrowDefault);
  const [location, setLocation] = useState("");
  const [seats, setSeats] = useState("0");
  const [presenter, setPresenter] = useState("");
  const [unlisted, setUnlisted] = useState(false);

  const [createdResult, setCreatedResult] = useState<{
    sessionId: string;
    title: string;
    externalUrl: string | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCopy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("تم نسخ رابط التسجيل المستقل ✓");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("تعذر النسخ التلقائي");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) {
      toast.error("اكتب اسم الورشة أولاً");
      return;
    }
    startTransition(async () => {
      const res = await quickLaunchWorkshopAction({
        title: title.trim(),
        startsAt: new Date(startsAt).toISOString(),
        location: location.trim() || undefined,
        seats: Number(seats) || 0,
        presenter: presenter.trim() || undefined,
        publish: unlisted ? "UNLISTED" : "PUBLISHED",
      });
      if (!res.ok || !res.data) {
        toast.error(res.error || "تعذر إنشاء الورشة السريعة");
        return;
      }
      setCreatedResult({
        sessionId: res.data.sessionId,
        title: res.data.title,
        externalUrl: res.data.externalRegistrationUrl,
      });
      if (res.data.externalRegistrationUrl) {
        navigator.clipboard.writeText(res.data.externalRegistrationUrl).catch(() => {});
      }
      toast.success("تم إنشاء الورشة والرابط المستقل ونسخه للحافظة فورًا ⚡");
      setTitle("");
      setLocation("");
      setPresenter("");
      router.refresh();
    });
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-gold/35 bg-gradient-to-l from-gold/[0.08] via-card to-card shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-right transition hover:bg-gold/[0.06] cursor-pointer sm:px-5"
      >
        <div className="flex items-center gap-3 min-w-0">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gold/20 text-gold-deep dark:text-gold">
            <Zap className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-black text-foreground flex items-center gap-1.5">
              إطلاق ورشة سريعة في خطوة واحدة
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-3 w-3" /> رابط مستقل تلقائي
              </span>
            </p>
            <p className="truncate text-xs text-muted-foreground">
              اكتب الاسم والموعد فقط ← تنشئ الورشة + الجلسة + رابط التسجيل المستقل فورًا
            </p>
          </div>
        </div>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
          {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </button>

      {open && (
        <div className="border-t border-border p-4 sm:p-5 space-y-4">
          {createdResult && (
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300">
                  ✓ جاهزة للنشر: {createdResult.title}
                </p>
                <button
                  type="button"
                  onClick={() => setCreatedResult(null)}
                  className="text-xs font-bold text-muted-foreground hover:text-foreground"
                >
                  إنشاء أخرى
                </button>
              </div>
              {createdResult.externalUrl && (
                <p
                  dir="ltr"
                  className="truncate rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-foreground select-all"
                >
                  {createdResult.externalUrl}
                </p>
              )}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {createdResult.externalUrl && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleCopy(createdResult.externalUrl!)}
                    className="h-10 gap-1.5 rounded-xl font-bold"
                  >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? "تم النسخ" : "نسخ رابط التسجيل"}
                  </Button>
                )}
                <Link
                  href={`/admin/sessions/${createdResult.sessionId}?tab=documents`}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-extrabold text-foreground hover:border-gold/40"
                >
                  <FileText className="h-4 w-4 text-gold" />
                  كشوف PDF والتقرير
                </Link>
                <Link
                  href={`/admin/sessions/${createdResult.sessionId}`}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-card px-3 text-xs font-extrabold text-foreground hover:border-gold/40"
                >
                  <ExternalLink className="h-4 w-4 text-gold" />
                  إدارة الجلسة
                </Link>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs font-bold">اسم الورشة *</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثال: أساسيات الذكاء الاصطناعي التوليدي"
                required
                className="h-11 rounded-xl"
              />
            </div>

            <div>
              <Label className="mb-1 block text-xs font-bold">تاريخ ووقت البداية *</Label>
              <Input
                type="datetime-local"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
                dir="ltr"
                className="h-11 rounded-xl text-start"
              />
            </div>

            <div>
              <Label className="mb-1 block text-xs font-bold">المكان / القاعة (اختياري)</Label>
              <Input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="مثال: مدرج 3 أو أونلاين"
                className="h-11 rounded-xl"
              />
            </div>

            <div>
              <Label className="mb-1 block text-xs font-bold">اسم المحاضر (اختياري)</Label>
              <Input
                value={presenter}
                onChange={(e) => setPresenter(e.target.value)}
                placeholder="مثال: م / أحمد علي"
                className="h-11 rounded-xl"
              />
            </div>

            <div>
              <Label className="mb-1 block text-xs font-bold">عدد المقاعد (0 = مفتوح)</Label>
              <Input
                type="number"
                min={0}
                value={seats}
                onChange={(e) => setSeats(e.target.value)}
                dir="ltr"
                className="h-11 rounded-xl text-start"
              />
            </div>

            <label className="sm:col-span-2 flex items-center gap-2.5 rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs font-bold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={unlisted}
                onChange={(e) => setUnlisted(e.target.checked)}
                className="h-4 w-4 accent-gold"
              />
              <span>مخفية عن المنصة (التسجيل عبر الرابط المستقل فقط دون ظهورها في صفحة الورش)</span>
            </label>

            <div className="sm:col-span-2">
              <Button
                type="submit"
                disabled={pending}
                className="h-12 w-full gap-2 rounded-xl bg-gradient-to-b from-gold-light to-gold text-sm font-black text-night shadow-sm hover:brightness-105"
              >
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
                إنشاء الورشة وتوليد رابط التسجيل فورًا
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
