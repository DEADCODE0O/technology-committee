"use client";

// ═══════════════════════════════════════════════════════════════
//  مدير الجلسات (المحاضرات/مواعيد الورش) — وحدة التسجيل في v4
//  كل جلسة: مقاعدها + نافذة تسجيلها + QR حضورها + موادها
// ═══════════════════════════════════════════════════════════════

import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Pencil, Trash2, QrCode, Link2, Printer, Users, ShieldCheck, Maximize2, Download, Eye, Image as ImageIcon, MessageCircle, Copy, Check, ExternalLink, RefreshCw, Unlink } from "lucide-react";
import { saveSession, deleteSession, toggleSessionRegistration, manageSessionExternalLink } from "@/actions/activities";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SESSION_STATUSES, ACTIVITY_TYPE_SESSION_WORD } from "@/lib/constants";
import { detectLinkType, resolveImageSrc } from "@/lib/links";
import { CLOSING_MODES } from "@/lib/activities";
import { toLocalInput, toUtcIso, formatCairoDate } from "@/lib/dates";
import { ImagePreviewModal } from "@/components/admin/image-preview-modal";

export type AdminSession = {
  id: string;
  order: number;
  title: string;
  description: string | null;
  image?: string | null;
  startsAt: string;
  endsAt: string | null;
  location: string | null;
  presenter: string | null;
  onlineUrl: string | null;
  onlineLabel: string | null;
  materialUrl: string | null;
  materialLabel: string | null;
  whatsappUrl?: string | null;
  telegramUrl?: string | null;
  status: string;
  qrToken: string;
  externalToken?: string | null;
  // التسجيل
  seats: number;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
  closingMode: string;
  registrationOpen: boolean;
  allowGuests: boolean;
  allowAdminOverride: boolean;
  registeredCount: number;
  presentCount: number;
  state: "UPCOMING" | "ONGOING" | "COMPLETED";
  reportStatus?: string;
};

type FormState = {
  title: string;
  description: string;
  image: string;
  startsAt: string;
  endsAt: string;
  location: string;
  presenter: string;
  onlineUrl: string;
  onlineLabel: string;
  materialUrl: string;
  materialLabel: string;
  whatsappUrl: string;
  telegramUrl: string;
  status: string;
  // التسجيل
  seats: string;
  registrationOpensAt: string;
  registrationClosesAt: string;
  closingMode: string;
  registrationOpen: boolean;
  allowGuests: boolean;
  allowAdminOverride: boolean;
  generateExternalLink: boolean;
};

export function SessionManager({
  activityId,
  activityType,
  activityTitle,
  activityPublish,
  sessions,
  canManage,
  defaultLocation,
}: {
  activityId: string;
  activityType: string;
  activityTitle: string;
  activityPublish?: string;
  sessions: AdminSession[];
  canManage: boolean;
  defaultLocation: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminSession | null>(null);
  const [adding, setAdding] = useState(false);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);
  const [copiedExtId, setCopiedExtId] = useState<string | null>(null);
  const [extBusyId, setExtBusyId] = useState<string | null>(null);

  const sessionWord = ACTIVITY_TYPE_SESSION_WORD[activityType] ?? "جلسة";
  const isCourse = activityType === "COURSE";

  const publicOrigin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => null
  );

  const emptyForm = (): FormState => {
    const next = new Date(Date.now() + 24 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return {
      title: isCourse ? `المحاضرة ${sessions.length + 1}: ` : "",
      description: "",
      image: "",
      startsAt: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T17:00`,
      endsAt: "",
      location: defaultLocation,
      presenter: "",
      onlineUrl: "", onlineLabel: "",
      materialUrl: "", materialLabel: "",
      whatsappUrl: "",
      telegramUrl: "",
      status: "SCHEDULED",
      seats: "50",
      registrationOpensAt: "",
      registrationClosesAt: "",
      closingMode: "EITHER",
      registrationOpen: true,
      allowGuests: true,
      allowAdminOverride: true,
      generateExternalLink: activityPublish === "UNLISTED",
    };
  };

  const [form, setForm] = useState<FormState>(emptyForm);

  const openAdd = () => {
    setEditing(null);
    setAdding(true);
    setForm(emptyForm());
  };

  const openEdit = (s: AdminSession) => {
    setEditing(s);
    setAdding(true);
    setForm({
      title: s.title,
      description: s.description ?? "",
      image: s.image ?? "",
      startsAt: toLocalInput(s.startsAt),
      endsAt: toLocalInput(s.endsAt),
      location: s.location ?? defaultLocation,
      presenter: s.presenter ?? "",
      onlineUrl: s.onlineUrl ?? "",
      onlineLabel: s.onlineLabel ?? "",
      materialUrl: s.materialUrl ?? "",
      materialLabel: s.materialLabel ?? "",
      whatsappUrl: s.whatsappUrl ?? "",
      telegramUrl: s.telegramUrl ?? "",
      status: s.status,
      seats: String(s.seats),
      registrationOpensAt: toLocalInput(s.registrationOpensAt),
      registrationClosesAt: toLocalInput(s.registrationClosesAt),
      closingMode: s.closingMode,
      registrationOpen: s.registrationOpen,
      allowGuests: s.allowGuests,
      allowAdminOverride: s.allowAdminOverride,
      generateExternalLink: Boolean(s.externalToken),
    });
  };

  const submit = () => {
    if (form.title.trim().length < 3 && isCourse) return toast.error("عنوان المحاضرة قصير جدًا");
    if (!form.startsAt) return toast.error("حدد موعد الجلسة");
    startTransition(async () => {
      const res = await saveSession({
        id: editing?.id,
        activityId,
        title: form.title,
        description: form.description || undefined,
        image: form.image || undefined,
        startsAt: toUtcIso(form.startsAt) || form.startsAt,
        endsAt: toUtcIso(form.endsAt) || undefined,
        location: form.location || undefined,
        presenter: form.presenter || undefined,
        onlineUrl: form.onlineUrl || undefined,
        onlineLabel: form.onlineLabel || undefined,
        materialUrl: form.materialUrl || undefined,
        materialLabel: form.materialLabel || undefined,
        whatsappUrl: form.whatsappUrl || undefined,
        telegramUrl: form.telegramUrl || undefined,
        status: form.status,
        seats: form.seats === "0" ? 0 : Number(form.seats) || 50,
        registrationOpensAt: toUtcIso(form.registrationOpensAt) || undefined,
        registrationClosesAt: toUtcIso(form.registrationClosesAt) || undefined,
        closingMode: form.closingMode,
        registrationOpen: form.registrationOpen,
        allowGuests: form.allowGuests,
        allowAdminOverride: form.allowAdminOverride,
        generateExternalLink: form.generateExternalLink,
      });
      if (res.ok) {
        toast.success(editing ? "تم حفظ الجلسة" : isCourse ? "تمت إضافة المحاضرة" : "تم تحديد موعد الورشة");
        setAdding(false);
        setEditing(null);
        router.refresh();
      } else toast.error(res.error || "تعذر الحفظ");
    });
  };

  const remove = (s: AdminSession) => {
    if (!confirm(`حذف «${s.title}»؟ (إن كان عليها حضور استخدم «ملغاة» بدلًا من الحذف)`)) return;
    startTransition(async () => {
      const res = await deleteSession(s.id);
      if (res.ok) { toast.success("تم الحذف"); router.refresh(); }
      else toast.error(res.error || "تعذر الحذف");
    });
  };

  const externalOrigin = (
    process.env.NEXT_PUBLIC_EXTERNAL_REG_URL || "https://k9m4x2v8q7.vercel.app"
  ).replace(/\/+$/, "");

  const sessionQrUrl = (token: string) => (publicOrigin ? `${publicOrigin}/checkin/${token}` : null);
  const sessionExternalUrl = (token: string) => `${externalOrigin}/${token}`;

  const copyExternalUrl = async (sessionId: string, token: string) => {
    const url = `${externalOrigin}/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedExtId(sessionId);
      toast.success("تم نسخ رابط التسجيل المستقل");
      setTimeout(() => setCopiedExtId((curr) => (curr === sessionId ? null : curr)), 2000);
    } catch {
      toast.error("تعذر النسخ تلقائيًا، انسخ الرابط يدويًا");
    }
  };

  const handleExternalLink = (s: AdminSession, mode: "generate" | "regenerate" | "revoke") => {
    if (
      mode === "regenerate" &&
      !confirm("تجديد الرابط المستقل؟ سيتوقف الرابط القديم عن العمل فورًا ولن يفتح لأي شخص.")
    ) {
      return;
    }
    if (
      mode === "revoke" &&
      !confirm("إلغاء الرابط المستقل لهذه الجلسة؟ سيتوقف الرابط عن العمل تمامًا.")
    ) {
      return;
    }
    setExtBusyId(s.id);
    startTransition(async () => {
      try {
        const res = await manageSessionExternalLink(s.id, mode);
        if (res.ok) {
          toast.success(
            mode === "generate"
              ? "تم إنشاء رابط التسجيل المستقل"
              : mode === "regenerate"
                ? "تم تجديد رابط التسجيل المستقل"
                : "تم إلغاء رابط التسجيل المستقل"
          );
          router.refresh();
        } else {
          toast.error(res.error || "تعذر تحديث الرابط المستقل");
        }
      } finally {
        setExtBusyId((curr) => (curr === s.id ? null : curr));
      }
    });
  };

  return (
    <div className="space-y-4">
      {/* قائمة الجلسات */}
      {sessions.length === 0 && !adding && (
        <div className="rounded-2xl border border-dashed border-gold/15 bg-muted/35 px-4 py-10 text-center">
          <p className="text-sm font-bold text-foreground/80">
            {isCourse ? "لا توجد محاضرات بعد" : "لم يُحدد موعد الورشة بعد"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isCourse
              ? "أضف محاضرات الكورس — لكل محاضرة مقاعدها ونافذة تسجيلها وعدّها التنازلي"
              : "حدد موعد الورشة ومقاعدها ونافذة تسجيلها — الطلاب يشوفون عدًّا تنازليًا"}
          </p>
        </div>
      )}

      <ul className="space-y-3.5">
        {sessions.map((s) => (
          <li
            key={s.id}
            className={`rounded-3xl border p-4 sm:p-5 space-y-3.5 shadow-2xs ${
              s.status === "CANCELLED"
                ? "border-red-500/25 bg-red-500/[0.04]"
                : s.state === "COMPLETED"
                  ? "border-border bg-card"
                  : "border-gold/30 bg-card"
            }`}
          >
            {/* الصف العلوي: الصورة المصغرة + العنوان + الشارات */}
            <div className="flex items-start gap-3">
              {s.image && (
                <button
                  type="button"
                  onClick={() => setPreviewImg({ src: s.image!, title: `${sessionWord}: ${s.title}` })}
                  className="group relative shrink-0 w-20 sm:w-24 aspect-video overflow-hidden rounded-xl border border-border hover:border-gold/40 transition-colors cursor-pointer bg-muted"
                  title="تكبير صورة الجلسة"
                >
                  <img
                    src={resolveImageSrc(s.image) || s.image}
                    alt={s.title}
                    className="h-full w-full object-cover object-center"
                  />
                </button>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p
                    className={`text-sm sm:text-base font-extrabold ${
                      s.status === "CANCELLED" ? "text-muted-foreground line-through" : "text-foreground"
                    }`}
                  >
                    {isCourse && `${s.order}. `}
                    {s.title}
                  </p>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      s.state === "ONGOING"
                        ? "border border-gold/40 bg-gold/15 text-gold-deep dark:text-gold-light"
                        : "border border-border bg-muted/60 text-muted-foreground"
                    }`}
                  >
                    {s.state === "ONGOING" ? "جارية الآن" : s.state === "UPCOMING" ? "قادمة" : "منتهية"}
                  </span>
                  {s.state === "COMPLETED" && s.status !== "CANCELLED" && (
                    s.reportStatus === "COMPLETED" ? (
                      <a
                        href={`/admin/sessions/${s.id}?tab=documents&sub=report`}
                        className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300"
                      >
                        ✓ تم التقرير
                      </a>
                    ) : (
                      <a
                        href={`/admin/sessions/${s.id}?tab=documents&sub=report`}
                        className="rounded-full border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-200"
                      >
                        ⚠️ مطلوب التقرير
                      </a>
                    )
                  )}
                  {!s.registrationOpen && (
                    <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                      مغلق يدويًا
                    </span>
                  )}
                </div>

                {/* المعلومات الأساسية بوضوح على الموبايل */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground/80">
                    {formatCairoDate(s.startsAt, {
                      weekday: "short",
                      day: "numeric",
                      month: "short",
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: true,
                    })}
                  </span>
                  {s.location && <span>📍 {s.location}</span>}
                  <span className="inline-flex items-center gap-1 font-bold text-foreground/80">
                    <Users className="h-3.5 w-3.5 text-gold" />
                    {s.registeredCount}/{s.seats === 0 ? "∞" : s.seats}
                  </span>
                  {s.presentCount > 0 && (
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      ✓ {s.presentCount} حاضر
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* شبكة الإجراءات الرئيسية 2×2 — كبيرة ومريحة للموبايل */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {s.externalToken ? (
                <button
                  type="button"
                  onClick={() => copyExternalUrl(s.id, s.externalToken!)}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 text-xs font-extrabold text-violet-700 dark:text-violet-200 transition active:scale-95 hover:bg-violet-500/20 cursor-pointer"
                >
                  {copiedExtId === s.id ? (
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-300" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span className="truncate">{copiedExtId === s.id ? "تم النسخ ✓" : "نسخ الرابط"}</span>
                </button>
              ) : canManage ? (
                <button
                  type="button"
                  disabled={pending || extBusyId === s.id}
                  onClick={() => handleExternalLink(s, "generate")}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-violet-500/35 bg-violet-500/10 px-3 text-xs font-extrabold text-violet-700 dark:text-violet-200 transition active:scale-95 hover:bg-violet-500/20 cursor-pointer disabled:opacity-50"
                >
                  {extBusyId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                  <span className="truncate">إنشاء رابط</span>
                </button>
              ) : (
                <div />
              )}

              <a
                href={`/admin/sessions/${s.id}?tab=documents`}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 text-xs font-extrabold text-amber-700 dark:text-amber-200 transition active:scale-95 hover:bg-amber-500/20"
              >
                <span className="truncate">PDF الشُّعب والتقرير</span>
              </a>

              <a
                href={`/admin/sessions/${s.id}?tab=attendance`}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/50 px-3 text-xs font-bold text-foreground transition active:scale-95 hover:border-gold/40"
              >
                <QrCode className="h-3.5 w-3.5 text-gold" />
                <span className="truncate">الحضور وQR</span>
              </a>

              <a
                href={`/admin/sessions/${s.id}`}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-gold/35 bg-gold/15 px-3 text-xs font-extrabold text-gold-deep dark:text-gold-light transition active:scale-95 hover:bg-gold/25"
              >
                <span className="truncate">إدارة الجلسة</span>
              </a>
            </div>

            {/* أدوات ثانوية مرتبة بدون تزاحم */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {s.externalToken && (
                  <>
                    <a
                      href={sessionExternalUrl(s.externalToken)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      معاينة الرابط
                    </a>
                    {canManage && (
                      <>
                        <button
                          type="button"
                          disabled={pending || extBusyId === s.id}
                          onClick={() => handleExternalLink(s, "regenerate")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="h-3 w-3" />
                          تجديد
                        </button>
                        <button
                          type="button"
                          disabled={pending || extBusyId === s.id}
                          onClick={() => handleExternalLink(s, "revoke")}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/5 px-2.5 text-[11px] font-bold text-red-700 dark:text-red-300 disabled:opacity-50 cursor-pointer"
                        >
                          <Unlink className="h-3 w-3" />
                          إيقاف الرابط
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>

              {canManage && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrFor(qrFor === s.id ? null : s.id)}
                    title="كود QR"
                    className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition cursor-pointer ${
                      qrFor === s.id
                        ? "border-gold/40 bg-gold/15 text-gold-deep dark:text-gold-light"
                        : "border-border bg-muted/40 text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    QR
                  </button>
                  <button
                    type="button"
                    onClick={() => openEdit(s)}
                    title="تعديل"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    تعديل
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(s)}
                    title="حذف"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-500/20 bg-red-500/5 text-red-700 dark:text-red-300 hover:bg-red-500/15 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* QR الجلسة */}
            {qrFor === s.id && sessionQrUrl(s.qrToken) && (
              <div className="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-gold/25 bg-muted/40 p-4">
                <div className="rounded-xl bg-white p-2">
                  <img src={`/api/qr?data=${encodeURIComponent(sessionQrUrl(s.qrToken)!)}&size=180`} alt={`QR — ${s.title}`} width={180} height={180} className="h-auto w-[160px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-gold-deep dark:text-gold-light">كود حضور هذه الجلسة</p>
                  <p className="mt-1 break-all rounded-lg bg-muted/35 px-2 py-1.5 text-[10px] text-muted-foreground" dir="ltr">{sessionQrUrl(s.qrToken)}</p>
                  <Button variant="outline" size="sm" onClick={() => window.print()} className="mt-2 rounded-lg border-border text-xs text-foreground/80">
                    <Printer className="h-3.5 w-3.5" /> طباعة
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>

      {/* نموذج الإضافة/التعديل */}
      {adding ? (
        <div className="space-y-4 rounded-3xl border border-gold/25 bg-surface p-5">
          <h3 className="text-sm font-extrabold text-gold-deep dark:text-gold-light">
            {editing ? "تعديل الجلسة" : isCourse ? "محاضرة جديدة" : `تحديد ${sessionWord}`}
          </h3>
          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">
              {isCourse ? "عنوان المحاضرة" : "عنوان الجلسة (اختياري)"} {isCourse && <span className="text-gold">*</span>}
            </Label>
            <Input value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
              placeholder={isCourse ? "مثال: المدخل إلى الذكاء الاصطناعي" : activityTitle} />
          </div>
          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">
              صورة مخصصة للمحاضرة / الجلسة (اختياري)
            </Label>
            <Input
              value={form.image}
              onChange={(e) => setForm((p) => ({ ...p, image: e.target.value }))}
              placeholder="رابط صورة مباشر أو رابط Google Drive (إن تُركت فارغة تُعرض صورة الورشة الرئيسية)"
              dir="ltr"
            />
            {form.image && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/25 bg-gold/[0.04] p-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={resolveImageSrc(form.image) || form.image}
                    alt="معاينة"
                    className="w-20 aspect-video rounded-lg border border-border object-cover object-center shrink-0 bg-black/40"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-foreground/90">معاينة صورة الجلسة (16:9)</p>
                    <p className="truncate text-[10px] text-muted-foreground max-w-[240px]" dir="ltr">{form.image}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewImg({ src: form.image, title: form.title || "صورة الجلسة" })}
                  className="h-8 gap-1.5 rounded-lg border-gold/30 bg-gold/[0.1] text-xs font-bold text-gold-deep dark:text-gold-light hover:bg-gold/20"
                >
                  <Maximize2 className="h-3.5 w-3.5" /> فحص وتكبير وتحميل
                </Button>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">موعد الجلسة <span className="text-gold">*</span></Label>
              <Input type="datetime-local" dir="ltr" value={form.startsAt} onChange={(e) => setForm((p) => ({ ...p, startsAt: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">النهاية (اختياري)</Label>
              <Input type="datetime-local" dir="ltr" value={form.endsAt} onChange={(e) => setForm((p) => ({ ...p, endsAt: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">المكان</Label>
              <Input value={form.location} onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))} placeholder="مثال: قاعة النشاط بالنادي" />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">المحاضر (اختياري)</Label>
              <Input value={form.presenter} onChange={(e) => setForm((p) => ({ ...p, presenter: e.target.value }))} />
            </div>
          </div>

          {/* ── التسجيل: كل جلسة معاملة الورشة ── */}
          <div className="space-y-4 rounded-2xl border border-gold/25 bg-gold/[0.03] p-4">
            <p className="text-xs font-extrabold text-gold-deep dark:text-gold-light">التسجيل في هذه الجلسة — مستقل عن موعد الإقامة</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground/80">فتح التسجيل (اختياري)</Label>
                  {form.registrationOpensAt && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, registrationOpensAt: "" }))}
                      className="text-[10px] text-muted-foreground hover:text-gold"
                    >
                      إلغاء الموعد
                    </button>
                  )}
                </div>
                <Input type="datetime-local" dir="ltr" value={form.registrationOpensAt} onChange={(e) => setForm((p) => ({ ...p, registrationOpensAt: e.target.value }))} />
                <p className="text-[10px] text-muted-foreground">قبلها يظهر للطالب «التسجيل يُفتح بعد» مع عد تنازلي</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground/80">إغلاق التسجيل (اختياري)</Label>
                  {form.registrationClosesAt && (
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, registrationClosesAt: "" }))}
                      className="text-[10px] text-muted-foreground hover:text-gold"
                    >
                      مفتوح زمنياً (بدون إغلاق)
                    </button>
                  )}
                </div>
                <Input type="datetime-local" dir="ltr" value={form.registrationClosesAt} onChange={(e) => setForm((p) => ({ ...p, registrationClosesAt: e.target.value }))} />
                <p className="text-[10px] text-muted-foreground">اتركه فارغاً إذا كانت الورشة غير ملزمة بوقت إغلاق</p>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold text-foreground/80">عدد المقاعد</Label>
                  <label className="flex items-center gap-1.5 text-[10px] text-muted-foreground cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.seats === "0"}
                      onChange={(e) => setForm((p) => ({ ...p, seats: e.target.checked ? "0" : "50" }))}
                      className="rounded border-white/20 bg-muted/40 text-gold"
                    />
                    <span>مفتوح بدون حد أقصى ∞</span>
                  </label>
                </div>
                {form.seats === "0" ? (
                  <div className="flex h-10 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 px-3 text-xs font-bold text-gold-deep dark:text-gold-light">
                    مقاعد مفتوحة للجميع (بدون حد أقصى)
                  </div>
                ) : (
                  <Input type="number" min={1} max={1000} dir="ltr" value={form.seats} onChange={(e) => setForm((p) => ({ ...p, seats: e.target.value }))} />
                )}
                <p className="text-[10px] text-muted-foreground">
                  {form.seats === "0" ? "لا يوجد سقف لعدد الطلاب المسجلين" : "يُغلق أو يحوّل لقائمة الانتظار عند الوصول لهذا العدد"}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-foreground/80">وضع إغلاق التسجيل والقيود</Label>
              <Select value={form.closingMode} onValueChange={(val) => setForm((p) => ({ ...p, closingMode: val }))}>
                <SelectTrigger dir="rtl" className="h-11 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {CLOSING_MODES.map((m) => (
                    <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] leading-5 text-muted-foreground">{CLOSING_MODES.find((m) => m.value === form.closingMode)?.hint}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
                <p className="text-xs font-bold text-foreground/90">التسجيل مفتوح</p>
                <Switch checked={form.registrationOpen} onCheckedChange={(chk) => setForm((p) => ({ ...p, registrationOpen: chk }))} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
                <p className="text-xs font-bold text-foreground/90">السماح بالضيوف</p>
                <Switch checked={form.allowGuests} onCheckedChange={(chk) => setForm((p) => ({ ...p, allowGuests: chk }))} />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/35 px-3 py-2.5">
                <p className="flex items-center gap-1 text-xs font-bold text-foreground/90"><ShieldCheck className="h-3.5 w-3.5 text-gold" /> تجاوز الإدارة</p>
                <Switch checked={form.allowAdminOverride} onCheckedChange={(chk) => setForm((p) => ({ ...p, allowAdminOverride: chk }))} />
              </div>
            </div>
            {(!editing || !editing.externalToken) ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-violet-400/20 bg-violet-500/[0.05] px-3 py-2.5">
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-200">
                    <Link2 className="h-3.5 w-3.5 text-violet-700 dark:text-violet-300" />
                    إنشاء رابط تسجيل مستقل (بدون دخول للمنصة)
                  </p>
                  <p className="mt-0.5 text-[10px] leading-5 text-muted-foreground">
                    يفتح استمارة تسجيل معزولة تمامًا بدون تسجيل دخول أو إنشاء حساب أو شعار للمنصة.
                  </p>
                </div>
                <Switch
                  checked={form.generateExternalLink}
                  onCheckedChange={(chk) => setForm((p) => ({ ...p, generateExternalLink: chk }))}
                />
              </div>
            ) : (
              <p className="rounded-xl border border-violet-400/20 bg-violet-500/[0.05] px-3 py-2 text-[11px] font-bold text-violet-700 dark:text-violet-200">
                ✓ الرابط المستقل مفعّل لهذه الجلسة — يمكنك نسخه أو تجديده أو إلغاؤه مباشرة من بطاقة الجلسة.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">الوصف (اختياري — يظهر بدل وصف النشاط)</Label>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </div>

          {/* مواد الجلسة — رابط درايف */}
          <div className="space-y-3 rounded-2xl border border-border bg-muted/35 p-4">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-foreground/80">
              <Link2 className="h-3.5 w-3.5 text-gold" /> مواد ومواقع الجلسة (اختياري)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">رابط المواد (جوجل درايف أو غيره)</Label>
                <Input dir="ltr" value={form.materialUrl} onChange={(e) => setForm((p) => ({ ...p, materialUrl: e.target.value }))} placeholder="https://drive.google.com/file/d/..." className="text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">اسم الزر للطلاب</Label>
                <Input value={form.materialLabel} onChange={(e) => setForm((p) => ({ ...p, materialLabel: e.target.value }))} placeholder="شرائح المحاضرة" className="text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">رابط البث (إن وجد)</Label>
                <Input dir="ltr" value={form.onlineUrl} onChange={(e) => setForm((p) => ({ ...p, onlineUrl: e.target.value }))} placeholder="https://meet.google.com/..." className="text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">اسم زر البث</Label>
                <Input value={form.onlineLabel} onChange={(e) => setForm((p) => ({ ...p, onlineLabel: e.target.value }))} placeholder="انضم أونلاين" className="text-xs" />
              </div>
            </div>
          </div>

          {/* ── جروبات وتواصل الجلسة (واتساب وتليجرام) ── */}
          <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.03] p-4">
            <p className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-400">
              <MessageCircle className="h-3.5 w-3.5 text-emerald-400" /> مجموعة التواصل الخاصة بهذه الجلسة (تظهر للمقبولين فقط)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-foreground/80">رابط مجموعة WhatsApp (اختياري)</Label>
                <Input dir="ltr" value={form.whatsappUrl} onChange={(e) => setForm((p) => ({ ...p, whatsappUrl: e.target.value }))} placeholder="https://chat.whatsapp.com/..." className="text-xs" />
                <p className="text-[10px] text-muted-foreground">تواصل مباشر لطلاب هذه الجلسة أو المحاضرة</p>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-foreground/80">رابط قناة/مجموعة Telegram (اختياري)</Label>
                <Input dir="ltr" value={form.telegramUrl} onChange={(e) => setForm((p) => ({ ...p, telegramUrl: e.target.value }))} placeholder="https://t.me/..." className="text-xs" />
                <p className="text-[10px] text-muted-foreground">قناة التنبيهات أو المناقشات للجلسة</p>
              </div>
            </div>
          </div>

          {editing && (
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">حالة الجلسة</Label>
              <Select value={form.status} onValueChange={(val) => setForm((p) => ({ ...p, status: val }))}>
                <SelectTrigger dir="rtl" className="h-11 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SESSION_STATUSES.map((st) => (
                    <SelectItem key={st.value} value={st.value}>{st.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="flex gap-2">
            <Button onClick={submit} disabled={pending} className="h-11 flex-1 rounded-xl bg-gradient-to-b from-gold-light to-gold text-sm font-extrabold text-night">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : editing ? "حفظ" : isCourse ? "إضافة المحاضرة" : "حفظ الموعد"}
            </Button>
            <Button variant="outline" onClick={() => { setAdding(false); setEditing(null); }} className="h-11 rounded-xl border-border text-sm text-foreground/80">
              إلغاء
            </Button>
          </div>
        </div>
      ) : (
        canManage && (
          <Button onClick={openAdd} variant="outline" className="h-11 w-full rounded-xl border-gold/30 bg-gold/[0.06] text-sm font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/[0.12]">
            <Plus className="h-4 w-4" />
            {isCourse ? "إضافة محاضرة" : `تحديد ${sessionWord}`}
          </Button>
        )
      )}

      {/* نافذة فحص وتكبير وتحميل الصور */}
      <ImagePreviewModal
        isOpen={!!previewImg}
        src={previewImg?.src ?? null}
        title={previewImg?.title}
        onClose={() => setPreviewImg(null)}
      />
    </div>
  );
}

function Link2Quick({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} className="inline-flex h-9 items-center rounded-xl border border-gold/30 bg-gold/[0.08] px-3.5 text-[11px] font-extrabold text-gold-deep dark:text-gold-light transition-colors hover:bg-gold/[0.16]">
      {label}
    </a>
  );
}
