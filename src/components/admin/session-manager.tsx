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

      <ul className="space-y-2.5">
        {sessions.map((s) => (
          <li key={s.id} className={`rounded-2xl border p-4 ${s.status === "CANCELLED" ? "border-red-400/20 bg-red-500/[0.03]" : s.state === "COMPLETED" ? "border-border bg-muted/35" : "border-gold/20 bg-gold/[0.04]"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                {s.image && (
                  <button
                    type="button"
                    onClick={() => setPreviewImg({ src: s.image!, title: `${sessionWord}: ${s.title}` })}
                    className="group relative shrink-0 w-24 aspect-video overflow-hidden rounded-xl border border-border hover:border-gold/40 transition-colors cursor-pointer bg-black/40"
                    title="فحص وتكبير وتحميل صورة الجلسة"
                  >
                    <img src={resolveImageSrc(s.image) || s.image} alt={s.title} className="h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105" />
                    <span className="absolute inset-0 flex items-center justify-center bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="h-4 w-4 text-gold-light" />
                    </span>
                  </button>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={`text-sm font-extrabold ${s.status === "CANCELLED" ? "text-muted-foreground line-through" : "text-foreground"}`}>
                      {isCourse && `${s.order}. `}{s.title}
                    </p>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    s.state === "ONGOING" ? "border border-gold/40 bg-gold/[0.12] text-gold-light"
                    : s.state === "UPCOMING" ? "border border-border bg-muted/35 text-muted-foreground"
                    : "border border-border bg-muted/35 text-muted-foreground"
                  }`}>
                    {s.state === "ONGOING" ? "جارية" : s.state === "UPCOMING" ? "قادمة" : "منتهية"}
                  </span>
                  {s.state === "COMPLETED" && s.status !== "CANCELLED" && (
                    s.reportStatus === "COMPLETED" ? (
                      <a
                        href={`/admin/sessions/${s.id}?tab=documents&sub=report`}
                        className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        ✓ تم التقرير
                      </a>
                    ) : (
                      <a
                        href={`/admin/sessions/${s.id}?tab=documents&sub=report`}
                        className="rounded-full border border-amber-400/45 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-200 hover:bg-amber-500/25"
                      >
                        ⚠️ مطلوب التقرير
                      </a>
                    )
                  )}
                  {!s.registrationOpen && (
                    <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-[10px] font-bold text-red-300">التسجيل مغلق يدويًا</span>
                  )}
                </div>
                <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                  <span>{formatCairoDate(s.startsAt, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}</span>
                  {s.location && <span>📍 {s.location}</span>}
                  <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> {s.registeredCount}/{s.seats}</span>
                  {s.presentCount > 0 && <span className="text-gold/80">✓ {s.presentCount} حاضروا</span>}
                </p>
                {/* نافذة التسجيل */}
                <p className="mt-1 text-[10px] leading-5 text-zinc-600">
                  التسجيل: {s.registrationOpensAt ? `يُفتح ${formatCairoDate(s.registrationOpensAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}` : "دائمًا متاح"}
                  {s.registrationClosesAt ? ` · يقفل ${formatCairoDate(s.registrationClosesAt, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })}` : ""}
                  {" · "}{CLOSING_MODES.find((m) => m.value === s.closingMode)?.label ?? s.closingMode}
                </p>
                {(s.materialUrl || s.onlineUrl || s.whatsappUrl || s.telegramUrl) && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {s.whatsappUrl && (
                      <a href={s.whatsappUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-400 hover:bg-emerald-500/20">
                        <MessageCircle className="h-3 w-3" /> جروب واتساب
                      </a>
                    )}
                    {s.telegramUrl && (
                      <a href={s.telegramUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[10px] font-bold text-sky-400 hover:bg-sky-500/20">
                        ✈️ تليجرام
                      </a>
                    )}
                    {s.materialUrl && (
                      <a href={s.materialUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/35 px-2.5 py-1 text-[10px] font-bold text-foreground/80 hover:border-gold/30">
                        📁 {s.materialLabel || "المواد"} {detectLinkType(s.materialUrl) === "DRIVE" ? "(درايف)" : ""}
                      </a>
                    )}
                    {s.onlineUrl && (
                      <a href={s.onlineUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-muted/35 px-2.5 py-1 text-[10px] font-bold text-foreground/80 hover:border-gold/30">
                        🔗 {s.onlineLabel || "أونلاين"}
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <Link2Quick href={`/admin/sessions/${s.id}?tab=documents`} label="PDF الشُّعب" />
                <Link2Quick href={`/admin/sessions/${s.id}`} label="إدارة" />
                {canManage && (
                  <>
                    <button onClick={() => setQrFor(qrFor === s.id ? null : s.id)} title="كود QR للجلسة"
                      className={`rounded-lg border p-2 transition-colors ${qrFor === s.id ? "border-gold/40 bg-gold/[0.15] text-gold-light" : "border-border bg-muted/35 text-muted-foreground hover:text-gold-light"}`}>
                      <QrCode className="h-4 w-4" />
                    </button>
                    <button onClick={() => openEdit(s)} title="تعديل" className="rounded-lg border border-border bg-muted/35 p-2 text-muted-foreground transition-colors hover:text-gold-light">
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button onClick={() => remove(s)} title="حذف" className="rounded-lg border border-border bg-muted/35 p-2 text-muted-foreground transition-colors hover:text-red-300">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* رابط التسجيل المستقل (معزول عن المنصة) */}
            {(s.externalToken || canManage) && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-violet-400/20 bg-violet-500/[0.05] px-3 py-2.5">
                {s.externalToken ? (
                  <>
                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-violet-200">
                        <Link2 className="h-3.5 w-3.5 text-violet-300 shrink-0" />
                        <span>رابط تسجيل مستقل (بدون دخول أو ظهور للمنصة)</span>
                      </p>
                      <p
                        dir="ltr"
                        className="truncate rounded-lg border border-border bg-black/30 px-2.5 py-1 font-mono text-[11px] text-foreground/80 select-all"
                      >
                        {sessionExternalUrl(s.externalToken)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => copyExternalUrl(s.id, s.externalToken!)}
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 text-[11px] font-extrabold text-violet-100 hover:bg-violet-500/25"
                      >
                        {copiedExtId === s.id ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedExtId === s.id ? "تم النسخ" : "نسخ الرابط"}
                      </button>
                      <a
                        href={sessionExternalUrl(s.externalToken)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-white/[0.04] px-2.5 text-[11px] font-bold text-foreground/90 hover:border-violet-400/35 hover:text-violet-200"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        معاينة
                      </a>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            disabled={pending || extBusyId === s.id}
                            onClick={() => handleExternalLink(s, "regenerate")}
                            title="تغيير الرابط وإيقاف القديم"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-border bg-muted/35 px-2.5 text-[11px] font-bold text-foreground/80 hover:border-amber-400/35 hover:text-amber-200 disabled:opacity-50"
                          >
                            {extBusyId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                            تجديد
                          </button>
                          <button
                            type="button"
                            disabled={pending || extBusyId === s.id}
                            onClick={() => handleExternalLink(s, "revoke")}
                            title="إلغاء وإيقاف الرابط المستقل"
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-red-400/20 bg-red-500/[0.06] px-2.5 text-[11px] font-bold text-red-300 hover:bg-red-500/15 disabled:opacity-50"
                          >
                            <Unlink className="h-3.5 w-3.5" />
                            إلغاء
                          </button>
                        </>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-foreground/80">
                        رابط تسجيل مستقل (خارج المنصة):{" "}
                        <span className="text-muted-foreground">غير مفعّل</span>
                      </p>
                      <p className="text-[10px] text-muted-foreground">
                        أنشئ رابطًا مباشرًا يرسل للمشاركين للتسجيل بدون تسجيل دخول أو أي إشارة للمنصة.
                      </p>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        disabled={pending || extBusyId === s.id}
                        onClick={() => handleExternalLink(s, "generate")}
                        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-violet-400/35 bg-violet-500/15 px-3 text-[11px] font-extrabold text-violet-100 hover:bg-violet-500/25 disabled:opacity-50"
                      >
                        {extBusyId === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                        إنشاء رابط تسجيل مستقل
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            {/* QR الجلسة */}
            {qrFor === s.id && sessionQrUrl(s.qrToken) && (
              <div className="mt-3 flex flex-wrap items-center gap-4 rounded-2xl border border-gold/20 bg-night/60 p-4">
                <div className="rounded-xl bg-white p-2">
                  <img src={`/api/qr?data=${encodeURIComponent(sessionQrUrl(s.qrToken)!)}&size=180`} alt={`QR — ${s.title}`} width={180} height={180} className="h-auto w-[160px]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-gold-light">كود حضور هذه الجلسة</p>
                  <p className="mt-1 break-all rounded-lg bg-muted/35 px-2 py-1.5 text-[10px] text-muted-foreground" dir="ltr">{sessionQrUrl(s.qrToken)}</p>
                  <Button variant="outline" size="sm" onClick={() => window.print()} className="mt-2 rounded-lg border-white/15 text-xs text-foreground/80">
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
          <h3 className="text-sm font-extrabold text-gold-light">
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
                  className="h-8 gap-1.5 rounded-lg border-gold/30 bg-gold/[0.1] text-xs font-bold text-gold-light hover:bg-gold/20"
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
            <p className="text-xs font-extrabold text-gold-light">التسجيل في هذه الجلسة — مستقل عن موعد الإقامة</p>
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
                      className="rounded border-white/20 bg-white/5 text-gold"
                    />
                    <span>مفتوح بدون حد أقصى ∞</span>
                  </label>
                </div>
                {form.seats === "0" ? (
                  <div className="flex h-10 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 px-3 text-xs font-bold text-gold-light">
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
                  <p className="flex items-center gap-1.5 text-xs font-bold text-violet-200">
                    <Link2 className="h-3.5 w-3.5 text-violet-300" />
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
              <p className="rounded-xl border border-violet-400/20 bg-violet-500/[0.05] px-3 py-2 text-[11px] font-bold text-violet-200">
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
            <Button variant="outline" onClick={() => { setAdding(false); setEditing(null); }} className="h-11 rounded-xl border-white/15 text-sm text-foreground/80">
              إلغاء
            </Button>
          </div>
        </div>
      ) : (
        canManage && (
          <Button onClick={openAdd} variant="outline" className="h-11 w-full rounded-xl border-gold/30 bg-gold/[0.06] text-sm font-extrabold text-gold-light hover:bg-gold/[0.12]">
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
    <a href={href} className="inline-flex h-9 items-center rounded-xl border border-gold/30 bg-gold/[0.08] px-3.5 text-[11px] font-extrabold text-gold-light transition-colors hover:bg-gold/[0.16]">
      {label}
    </a>
  );
}
