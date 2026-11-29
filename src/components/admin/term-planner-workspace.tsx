"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FastForward,
  Info,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Rocket,
  Settings2,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";
import {
  activateAcademicTermAction,
  closeTermAndArchiveAction,
  createAcademicTermAction,
  deleteTermPlanItemAction,
  launchPlanItemToWorkshopAction,
  saveTermPlanItemAction,
  shiftTermPlanWeeksAction,
  updateAcademicTermSettingsAction,
} from "@/actions/terms";
import {
  ARABIC_WEEKDAYS,
  computeDateFromWeekAndDay,
  computeWeekAndDayFromDate,
  formatArabicMonthKey,
  formatArabicShortDate,
  toIsoDateOnly,
  validatePlanItem,
  type BlockedDateRange,
  type PlanItemLike,
} from "@/lib/terms/planner-utils";
import { TermPlanPdfButton } from "@/components/admin/term-plan-pdf-button";
import { ACTIVITY_TYPE_ICONS, ACTIVITY_TYPE_LABELS } from "@/lib/constants";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export interface TermWithItems {
  id: string;
  name: string;
  academicYear: string;
  termNumber: number;
  startsAt: string;
  endsAt: string | null;
  weeksCount: number;
  excludedWeekdays: number[];
  blockedRanges: BlockedDateRange[];
  isActive: boolean;
  archivedAt: string | null;
  activitiesCount: number;
  items: Array<
    PlanItemLike & {
      id: string;
      reportCompleted?: boolean;
    }
  >;
}

export function TermPlannerWorkspace({
  terms,
  canManage,
}: {
  terms: TermWithItems[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const defaultTerm = terms.find((t) => t.isActive) ?? terms[0] ?? null;
  const [selectedTermId, setSelectedTermId] = useState<string>(defaultTerm?.id ?? "");
  const [tab, setTab] = useState<"builder" | "view">("view");

  // نافذة إنشاء ترم جديد
  const [showNewTerm, setShowNewTerm] = useState(terms.length === 0);
  const [newTermName, setNewTermName] = useState("2026/2027 — الترم الثاني");
  const [newTermYear, setNewTermYear] = useState("2026-2027");
  const [newTermNum, setNewTermNum] = useState(2);
  const [newTermStart, setNewTermStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toIsoDateOnly(d);
  });
  const [newTermWeeks, setNewTermWeeks] = useState(12);

  // نافذة إغلاق الترم
  const [showCloseTerm, setShowCloseTerm] = useState(false);
  const [archiveActivities, setArchiveActivities] = useState(true);
  const [promoteGrades, setPromoteGrades] = useState(false);

  // إعدادات الترم (أيام الإجازة + فترات الميدتيرم)
  const [showTermSettings, setShowTermSettings] = useState(false);
  const [rangeLabel, setRangeLabel] = useState("أسبوع الميدتيرم");
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");

  const term = terms.find((t) => t.id === selectedTermId) ?? defaultTerm;

  // نموذج إضافة/تعديل بند في الخطة
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemTitle, setItemTitle] = useState("");
  const [itemType, setItemType] = useState<"WORKSHOP" | "COURSE" | "EVENT">("WORKSHOP");
  const [itemWeek, setItemWeek] = useState(1);
  const [itemDow, setItemDow] = useState(2); // الثلاثاء
  const [itemDate, setItemDate] = useState(() =>
    term ? computeDateFromWeekAndDay(term.startsAt, 1, 2) : toIsoDateOnly(new Date())
  );
  const [itemTime, setItemTime] = useState("12:00");
  const [itemLocation, setItemLocation] = useState("");
  const [itemPresenter, setItemPresenter] = useState("");
  const [itemSeats, setItemSeats] = useState(0);
  const [itemNotes, setItemNotes] = useState("");

  // نافذة إطلاق الورشة السريع من بند الخطة
  const [launchItem, setLaunchItem] = useState<(PlanItemLike & { id: string }) | null>(null);
  const [launchImage, setLaunchImage] = useState("");
  const [launchUploading, setLaunchUploading] = useState(false);
  const [launchPublish, setLaunchPublish] = useState<"PUBLISHED" | "UNLISTED">("PUBLISHED");
  const [launchSeats, setLaunchSeats] = useState(0);
  const [launchTime, setLaunchTime] = useState("12:00");
  const [launchedResult, setLaunchedResult] = useState<{
    sessionId: string;
    externalUrl: string | null;
    title: string;
  } | null>(null);
  const [copiedLaunch, setCopiedLaunch] = useState(false);

  // Sync itemDate when switching selected term
  const handleSelectTerm = (id: string) => {
    setSelectedTermId(id);
    const next = terms.find((t) => t.id === id);
    if (next) {
      setItemWeek(1);
      setItemDow(2);
      setItemDate(computeDateFromWeekAndDay(next.startsAt, 1, 2));
      setEditingId(null);
    }
  };

  // تحديث التاريخ تلقائيًا عند تغيير الأسبوع أو اليوم
  const handleWeekChange = (w: number) => {
    const safeW = Math.max(1, Math.min(30, w || 1));
    setItemWeek(safeW);
    if (term) setItemDate(computeDateFromWeekAndDay(term.startsAt, safeW, itemDow));
  };

  const handleDowChange = (dow: number) => {
    setItemDow(dow);
    if (term) setItemDate(computeDateFromWeekAndDay(term.startsAt, itemWeek, dow));
  };

  // والعكس: تحديث الأسبوع واليوم تلقائيًا عند اختيار التاريخ من التقويم
  const handleDateChange = (ymd: string) => {
    setItemDate(ymd);
    if (term && ymd.length === 10) {
      const { weekNumber, dayOfWeek } = computeWeekAndDayFromDate(term.startsAt, ymd);
      setItemWeek(weekNumber);
      setItemDow(dayOfWeek);
    }
  };

  // الـ Smart Validation الحي أثناء الكتابة
  const liveIssues = useMemo(() => {
    if (!term || !itemDate) return [];
    return validatePlanItem(
      {
        id: editingId ?? undefined,
        plannedDate: itemDate,
        weekNumber: itemWeek,
        dayOfWeek: itemDow,
        location: itemLocation,
      },
      term,
      term.items
    );
  }, [term, itemDate, itemWeek, itemDow, itemLocation, editingId]);

  // تجميع بنود الترم الحالي حسب الشهور
  const monthGroups = useMemo(() => {
    if (!term) return [];
    const sorted = [...term.items].sort((a, b) => a.plannedDate.localeCompare(b.plannedDate));
    const map = new Map<string, { key: string; label: string; rows: typeof sorted }>();
    for (const it of sorted) {
      const { key, label } = formatArabicMonthKey(it.plannedDate);
      if (!map.has(key)) map.set(key, { key, label, rows: [] });
      map.get(key)!.rows.push(it);
    }
    return Array.from(map.values());
  }, [term]);

  const progressStats = useMemo(() => {
    if (!term) return { total: 0, launched: 0, completed: 0, pct: 0 };
    const active = term.items.filter((i) => i.status !== "CANCELLED");
    const launched = active.filter((i) => i.status === "LAUNCHED" || i.status === "COMPLETED").length;
    const completed = active.filter((i) => i.status === "COMPLETED" || i.reportCompleted).length;
    return {
      total: active.length,
      launched,
      completed,
      pct: active.length > 0 ? Math.round((launched / active.length) * 100) : 0,
    };
  }, [term]);

  function handleCreateTerm(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createAcademicTermAction({
        name: newTermName,
        academicYear: newTermYear,
        termNumber: newTermNum,
        startsAt: newTermStart,
        weeksCount: newTermWeeks,
        excludedWeekdays: [5],
        setActive: true,
      });
      if (res.ok && res.id) {
        toast.success("تم إنشاء وتفعيل الفصل الدراسي بنجاح ✓");
        setShowNewTerm(false);
        setSelectedTermId(res.id);
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر إنشاء الفصل الدراسي");
      }
    });
  }

  function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    if (!term) return;
    startTransition(async () => {
      const res = await saveTermPlanItemAction({
        id: editingId ?? undefined,
        termId: term.id,
        title: itemTitle,
        type: itemType,
        weekNumber: itemWeek,
        dayOfWeek: itemDow,
        plannedDate: itemDate,
        startTime: itemTime,
        location: itemLocation,
        presenter: itemPresenter,
        seats: itemSeats,
        notes: itemNotes,
      });
      if (res.ok) {
        toast.success(editingId ? "تم تحديث البند في الخطة ✓" : "تمت إضافة النشاط للخطة ✓");
        setEditingId(null);
        setItemTitle("");
        setItemNotes("");
        // ننتقل تلقائيًا للأسبوع التالي لتسريع إدخال الخطة!
        handleWeekChange(itemWeek + 1);
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر الحفظ");
      }
    });
  }

  function openEditItem(it: PlanItemLike & { id: string }) {
    setEditingId(it.id);
    setItemTitle(it.title);
    setItemType(it.type === "COURSE" || it.type === "EVENT" ? it.type : "WORKSHOP");
    setItemWeek(it.weekNumber);
    setItemDow(it.dayOfWeek);
    setItemDate(it.plannedDate.slice(0, 10));
    setItemTime(it.startTime || "12:00");
    setItemLocation(it.location || "");
    setItemPresenter(it.presenter || "");
    setItemSeats(it.seats || 0);
    setItemNotes(it.notes || "");
    setTab("builder");
  }

  async function uploadPosterForLaunch(file: File) {
    if (file.size > 4 * 1024 * 1024) {
      toast.error("حجم الصورة يجب ألا يتجاوز 4MB");
      return;
    }
    setLaunchUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) throw new Error(json.error || "تعذّر رفع الصورة");
      setLaunchImage(json.url);
      toast.success("تم رفع البوستر ✓");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "تعذّر رفع الصورة");
    } finally {
      setLaunchUploading(false);
    }
  }

  function handleConfirmLaunch() {
    if (!launchItem) return;
    startTransition(async () => {
      const res = await launchPlanItemToWorkshopAction({
        itemId: launchItem.id,
        imageUrl: launchImage || null,
        startTime: launchTime,
        seats: launchSeats,
        publish: launchPublish,
        generateExternalLink: true,
      });
      if (res.ok && res.sessionId) {
        if (res.externalRegistrationUrl) {
          navigator.clipboard?.writeText(res.externalRegistrationUrl).catch(() => {});
        }
        setLaunchedResult({
          sessionId: res.sessionId,
          externalUrl: res.externalRegistrationUrl ?? null,
          title: launchItem.title,
        });
        setLaunchItem(null);
        toast.success("تم إطلاق الورشة ونسخ رابط التسجيل المستقل ✓");
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر إطلاق الورشة");
      }
    });
  }

  function toggleExcludedWeekday(dow: number) {
    if (!term) return;
    const exists = term.excludedWeekdays.includes(dow);
    const next = exists
      ? term.excludedWeekdays.filter((d) => d !== dow)
      : [...term.excludedWeekdays, dow];
    startTransition(async () => {
      const res = await updateAcademicTermSettingsAction({
        termId: term.id,
        excludedWeekdays: next,
      });
      if (res.ok) {
        toast.success("تم تحديث أيام الإجازة للترم");
        router.refresh();
      }
    });
  }

  function handleAddBlockedRange() {
    if (!term || !rangeLabel.trim() || !rangeStart || !rangeEnd) {
      toast.error("أدخل اسم الفترة وتاريخ البداية والنهاية");
      return;
    }
    const nextRanges = [
      ...term.blockedRanges,
      { label: rangeLabel.trim(), start: rangeStart, end: rangeEnd },
    ];
    startTransition(async () => {
      const res = await updateAcademicTermSettingsAction({
        termId: term.id,
        blockedRanges: nextRanges,
      });
      if (res.ok) {
        toast.success(`تمت إضافة فترة «${rangeLabel}» لفحص الخطة`);
        setRangeStart("");
        setRangeEnd("");
        router.refresh();
      }
    });
  }

  function handleRemoveBlockedRange(idx: number) {
    if (!term) return;
    const nextRanges = term.blockedRanges.filter((_, i) => i !== idx);
    startTransition(async () => {
      const res = await updateAcademicTermSettingsAction({
        termId: term.id,
        blockedRanges: nextRanges,
      });
      if (res.ok) router.refresh();
    });
  }

  return (
    <div className="space-y-5">
      {/* ── شريط اختيار الترم + إنشاء / إغلاق ترم ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-border bg-card p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {terms.length > 0 ? (
            <select
              value={term?.id ?? ""}
              onChange={(e) => handleSelectTerm(e.target.value)}
              className="h-10 rounded-xl border border-gold/40 bg-background px-3.5 text-xs sm:text-sm font-extrabold text-foreground"
            >
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.isActive ? "🟢 " : t.archivedAt ? "📦 " : ""}
                  {t.name} ({t.items.length} بنود)
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-bold text-muted-foreground">
              لم يُنشأ فصل دراسي بعد — ابدأ بإنشاء الترم الحالي
            </span>
          )}

          {term && !term.isActive && canManage && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                startTransition(async () => {
                  const res = await activateAcademicTermAction(term.id);
                  if (res.ok) {
                    toast.success(`تم تفعيل «${term.name}»`);
                    router.refresh();
                  }
                });
              }}
              className="h-9 rounded-xl border-emerald-500/35 bg-emerald-500/10 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 cursor-pointer"
            >
              تفعيل كترم حالي
            </Button>
          )}
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => setShowNewTerm((v) => !v)}
              className="h-9 rounded-xl bg-gradient-to-l from-gold to-gold-light px-3.5 text-xs font-extrabold text-night cursor-pointer"
            >
              <CalendarPlus className="ml-1.5 h-4 w-4" />
              ترم جديد
            </Button>
            {term && term.isActive && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowCloseTerm(true)}
                className="h-9 rounded-xl border-amber-500/35 bg-amber-500/10 text-xs font-extrabold text-amber-800 dark:text-amber-200 cursor-pointer"
              >
                <Archive className="ml-1.5 h-4 w-4" />
                إغلاق وأرشفة الترم
              </Button>
            )}
          </div>
        )}
      </div>

      {/* ── نموذج إنشاء ترم جديد ── */}
      {showNewTerm && canManage && (
        <form
          onSubmit={handleCreateTerm}
          className="rounded-3xl border border-gold/35 bg-card p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-foreground">إنشاء فصل دراسي جديد</h2>
            {terms.length > 0 && (
              <button type="button" onClick={() => setShowNewTerm(false)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="space-y-1 lg:col-span-2">
              <label className="text-[11px] font-bold text-muted-foreground">اسم الترم</label>
              <Input value={newTermName} onChange={(e) => setNewTermName(e.target.value)} required className="h-10 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-muted-foreground">العام الدراسي</label>
              <Input dir="ltr" value={newTermYear} onChange={(e) => setNewTermYear(e.target.value)} required className="h-10 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-muted-foreground">بداية أنشطة الترم</label>
              <Input type="date" value={newTermStart} onChange={(e) => setNewTermStart(e.target.value)} required className="h-10 text-xs" />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-muted-foreground">عدد الأسابيع</label>
              <Input type="number" min={4} max={30} value={newTermWeeks} onChange={(e) => setNewTermWeeks(Number(e.target.value))} className="h-10 text-xs" />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
              {[
                { n: 1, l: "الترم الأول" },
                { n: 2, l: "الترم الثاني" },
                { n: 3, l: "النشاط الصيفي" },
              ].map((opt) => (
                <button
                  key={opt.n}
                  type="button"
                  onClick={() => {
                    setNewTermNum(opt.n);
                    setNewTermName(`${newTermYear.replace("-", "/")} — ${opt.l}`);
                  }}
                  className={`rounded-lg px-2.5 py-1 border cursor-pointer ${
                    newTermNum === opt.n ? "border-gold/50 bg-gold/15 text-foreground" : "border-border bg-muted/30"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>
            <Button type="submit" disabled={pending} className="h-10 rounded-xl bg-emerald-600 px-5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer">
              {pending && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
              حفظ وتفعيل الترم
            </Button>
          </div>
        </form>
      )}

      {/* ── رسالة نجاح إطلاق ورشة من الخطة ── */}
      {launchedResult && (
        <div className="rounded-3xl border border-emerald-500/40 bg-emerald-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-black text-emerald-800 dark:text-emerald-200">
              🚀 تم إطلاق «{launchedResult.title}» بنجاح وربطها بخطة الترم!
            </p>
            <button type="button" onClick={() => setLaunchedResult(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
          {launchedResult.externalUrl && (
            <div className="flex flex-wrap items-center gap-2">
              <code dir="ltr" className="flex-1 truncate rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs font-bold text-foreground">
                {launchedResult.externalUrl}
              </code>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(launchedResult.externalUrl!).catch(() => {});
                  setCopiedLaunch(true);
                  setTimeout(() => setCopiedLaunch(false), 2000);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
              >
                {copiedLaunch ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLaunch ? "تم النسخ ✓" : "نسخ الرابط"}
              </button>
              <Link
                href={`/admin/sessions/${launchedResult.sessionId}`}
                className="inline-flex h-9 items-center gap-1 rounded-xl border border-border bg-card px-3.5 text-xs font-extrabold text-foreground hover:border-gold/40"
              >
                إدارة الجلسة ↗
              </Link>
            </div>
          )}
        </div>
      )}

      {/* ── محتوى الترم المختار (تبويبان واضحان) ── */}
      {term && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTab("view")}
                className={`h-10 rounded-xl px-4 text-xs font-extrabold transition cursor-pointer ${
                  tab === "view"
                    ? "border border-gold/45 bg-gold/15 text-gold-deep dark:text-gold-light"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                📅 عرض الخطة وPDF والإطلاق ({term.items.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("builder")}
                className={`h-10 rounded-xl px-4 text-xs font-extrabold transition cursor-pointer ${
                  tab === "builder"
                    ? "border border-gold/45 bg-gold/15 text-gold-deep dark:text-gold-light"
                    : "border border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                ✏️ بناء وتعديل الخطة
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <TermPlanPdfButton
                termName={term.name}
                academicYear={term.academicYear}
                items={term.items}
              />
              {canManage && (
                <button
                  type="button"
                  onClick={() => setShowTermSettings((v) => !v)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-bold text-foreground hover:border-gold/40 cursor-pointer"
                >
                  <Settings2 className="h-4 w-4 text-gold" />
                  إعدادات الإجازات والميدتيرم
                </button>
              )}
            </div>
          </div>

          {/* ── إعدادات الإجازات والميدتيرم وترحيل الأسابيع ── */}
          {showTermSettings && canManage && (
            <div className="rounded-3xl border border-border bg-card p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                <div>
                  <p className="text-sm font-extrabold text-foreground">
                    إعدادات التحقق الذكي لـ «{term.name}»
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    بداية الأنشطة: {term.startsAt.slice(0, 10)} · مدة الترم: {term.weeksCount} أسبوعًا
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => {
                    if (!confirm("ترحيل جميع البنود المخططة أسبوعًا واحدًا للأمام؟")) return;
                    startTransition(async () => {
                      const res = await shiftTermPlanWeeksAction(term.id, 1);
                      if (res.ok) {
                        toast.success(`تم ترحيل ${res.count ?? 0} بندًا أسبوعًا للأمام ✓`);
                        router.refresh();
                      }
                    });
                  }}
                  className="h-9 rounded-xl border-gold/40 bg-gold/10 text-xs font-extrabold text-gold-deep dark:text-gold-light cursor-pointer"
                >
                  <FastForward className="ml-1.5 h-3.5 w-3.5" />
                  ترحيل الخطة +1 أسبوع
                </Button>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-extrabold text-foreground">أيام الإجازة الأسبوعية (يظهر تنبيه عند اختيارها):</p>
                <div className="flex flex-wrap gap-1.5">
                  {ARABIC_WEEKDAYS.map((d) => {
                    const active = term.excludedWeekdays.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        disabled={pending}
                        onClick={() => toggleExcludedWeekday(d.value)}
                        className={`h-8 rounded-xl px-3 text-xs font-bold border cursor-pointer ${
                          active
                            ? "border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                            : "border-border bg-muted/30 text-muted-foreground"
                        }`}
                      >
                        {d.label} {active ? "⚠️" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-extrabold text-foreground">فترات الامتحانات / الإجازات الرسمية:</p>
                {term.blockedRanges.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {term.blockedRanges.map((r, idx) => (
                      <span
                        key={`${r.label}-${idx}`}
                        className="inline-flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-900 dark:text-amber-200"
                      >
                        {r.label} ({r.start} → {r.end})
                        <button type="button" onClick={() => handleRemoveBlockedRange(idx)} className="hover:text-rose-600 cursor-pointer">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                  <Input value={rangeLabel} onChange={(e) => setRangeLabel(e.target.value)} placeholder="مثال: أسبوع الميدتيرم" className="h-9 text-xs" />
                  <Input type="date" value={rangeStart} onChange={(e) => setRangeStart(e.target.value)} className="h-9 text-xs" />
                  <Input type="date" value={rangeEnd} onChange={(e) => setRangeEnd(e.target.value)} className="h-9 text-xs" />
                  <Button type="button" size="sm" disabled={pending} onClick={handleAddBlockedRange} className="h-9 rounded-xl text-xs font-extrabold cursor-pointer">
                    + إضافة فترة
                  </Button>
                </div>
              </div>
            </div>
          )}

          {/* ── التبويب 1: بناء وتعديل الخطة ── */}
          {tab === "builder" && canManage && (
            <form
              onSubmit={handleSaveItem}
              className="rounded-3xl border border-gold/30 bg-card p-5 shadow-xs space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-foreground">
                  {editingId ? "تعديل بند في خطة الترم" : "إضافة نشاط / ورشة جديدة للخطة"}
                </h2>
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setItemTitle("");
                    }}
                    className="text-xs font-bold text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-[11px] font-bold text-muted-foreground">اسم الورشة / النشاط *</label>
                  <Input
                    value={itemTitle}
                    onChange={(e) => setItemTitle(e.target.value)}
                    placeholder="مثال: ورشة الرسم والتصميم الإبداعي"
                    required
                    className="h-10 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground">النوع</label>
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as "WORKSHOP" | "COURSE" | "EVENT")}
                    className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                  >
                    <option value="WORKSHOP">🛠️ ورشة عمل</option>
                    <option value="COURSE">🎓 كورس</option>
                    <option value="EVENT">🎪 فعالية</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-muted-foreground">الساعة</label>
                  <Input type="time" value={itemTime} onChange={(e) => setItemTime(e.target.value)} className="h-10 text-xs" />
                </div>
              </div>

              {/* الصف الذكي: الأسبوع + اليوم ↔ التاريخ التلقائي */}
              <div className="rounded-2xl border border-gold/25 bg-gold/[0.04] p-3.5 space-y-3">
                <p className="text-[11px] font-extrabold text-gold-deep dark:text-gold-light">
                  ⚡ الجدولة التلقائية: اختر الأسبوع واليوم ← يُحسب التاريخ والشهر تلقائيًا (أو اختر التاريخ مباشرة)
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-muted-foreground">الأسبوع</label>
                    <select
                      value={itemWeek}
                      onChange={(e) => handleWeekChange(Number(e.target.value))}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                    >
                      {Array.from({ length: term.weeksCount }, (_, i) => i + 1).map((w) => (
                        <option key={w} value={w}>
                          الأسبوع {w}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-muted-foreground">اليوم</label>
                    <select
                      value={itemDow}
                      onChange={(e) => handleDowChange(Number(e.target.value))}
                      className="h-10 w-full rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
                    >
                      {ARABIC_WEEKDAYS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}{term.excludedWeekdays.includes(d.value) ? " (إجازة)" : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-muted-foreground">التاريخ المحسوب تلقائيًا</label>
                    <Input
                      type="date"
                      value={itemDate}
                      onChange={(e) => handleDateChange(e.target.value)}
                      required
                      className="h-10 text-xs font-bold"
                    />
                  </div>
                </div>

                {itemDate && (
                  <p className="text-xs font-bold text-foreground">
                    📅 الموعد الدقيق: <span className="text-emerald-700 dark:text-emerald-300">{formatArabicShortDate(itemDate)}</span>{" "}
                    (شهر {formatArabicMonthKey(itemDate).label})
                  </p>
                )}

                {/* تنبيهات Smart Validation الحية */}
                {liveIssues.length > 0 && (
                  <div className="space-y-1.5">
                    {liveIssues.map((iss, i) => (
                      <div
                        key={`${iss.code}-${i}`}
                        className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                          iss.severity === "warning"
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                            : "border-sky-500/35 bg-sky-500/10 text-sky-900 dark:text-sky-200"
                        }`}
                      >
                        {iss.severity === "warning" ? (
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                        ) : (
                          <Info className="mt-0.5 h-4 w-4 shrink-0" />
                        )}
                        <span>{iss.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Input value={itemLocation} onChange={(e) => setItemLocation(e.target.value)} placeholder="المكان / القاعة (اختياري)" className="h-10 text-xs" />
                <Input value={itemPresenter} onChange={(e) => setItemPresenter(e.target.value)} placeholder="اسم المقدم (اختياري)" className="h-10 text-xs" />
                <Input type="number" min={0} value={itemSeats} onChange={(e) => setItemSeats(Number(e.target.value))} placeholder="المقاعد (0 = مفتوح)" className="h-10 text-xs" />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Input value={itemNotes} onChange={(e) => setItemNotes(e.target.value)} placeholder="ملاحظات أو وصف مختصر للنشاط (اختياري)..." className="h-10 flex-1 min-w-[200px] text-xs" />
                <Button type="submit" disabled={pending} className="h-10 rounded-xl bg-emerald-600 px-5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer">
                  {pending ? <Loader2 className="ml-1.5 h-4 w-4 animate-spin" /> : <Plus className="ml-1.5 h-4 w-4" />}
                  {editingId ? "حفظ التعديل" : liveIssues.some((x) => x.severity === "warning") ? "اعتماد وإضافة رغم التنبيه" : "إضافة للخطة"}
                </Button>
              </div>
            </form>
          )}

          {/* ── شريط إنجاز الخطة + العرض الشهري المنظم ── */}
          <div className="rounded-3xl border border-border bg-card p-5 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
              <div>
                <h2 className="text-base font-extrabold text-foreground">
                  جدول أنشطة «{term.name}»
                </h2>
                <p className="text-xs text-muted-foreground">
                  إجمالي المخطط: {progressStats.total} · أُطلق منها: {progressStats.launched} · اكتمل تقريرها: {progressStats.completed}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-black text-emerald-700 dark:text-emerald-300">
                  الإنجاز {progressStats.pct}%
                </span>
                {tab === "view" && canManage && (
                  <Button type="button" size="sm" variant="outline" onClick={() => setTab("builder")} className="h-8 rounded-xl text-xs font-extrabold cursor-pointer">
                    + إضافة بند
                  </Button>
                )}
              </div>
            </div>

            {monthGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-muted/25 py-12 text-center space-y-3">
                <p className="text-sm font-extrabold text-foreground">لا توجد أنشطة في خطة هذا الترم بعد</p>
                <p className="text-xs text-muted-foreground">الخطة اختيارية — يمكنك إضافة أنشطة الترم هنا أو إنشاء الورش مباشرة من صفحة الأنشطة.</p>
                {canManage && (
                  <Button type="button" size="sm" onClick={() => setTab("builder")} className="rounded-xl bg-gold text-xs font-extrabold text-night cursor-pointer">
                    + ابدأ ببناء خطة الترم
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-6">
                {monthGroups.map((g) => (
                  <div key={g.key} className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="inline-flex items-center gap-1.5 rounded-xl bg-muted/60 px-3 py-1.5 text-xs font-black text-foreground">
                        <CalendarDays className="h-3.5 w-3.5 text-gold" />
                        شهر {g.label} ({g.rows.length})
                      </h3>
                    </div>

                    <div className="space-y-2.5">
                      {g.rows.map((it) => {
                        const isLaunched = Boolean(it.sessionId);
                        const isDone = it.reportCompleted || it.status === "COMPLETED";
                        return (
                          <div
                            key={it.id}
                            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                              isDone
                                ? "border-emerald-500/35 bg-emerald-500/[0.05]"
                                : isLaunched
                                ? "border-gold/35 bg-gold/[0.04]"
                                : "border-border bg-background/60"
                            }`}
                          >
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-gold/30 bg-gold/10 text-xs font-black text-gold-deep dark:text-gold-light">
                                أ{it.weekNumber}
                              </span>
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-extrabold text-foreground">
                                    {ACTIVITY_TYPE_ICONS[it.type]} {it.title}
                                  </span>
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                      isDone
                                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                        : isLaunched
                                        ? "bg-gold/15 text-gold-deep dark:text-gold-light"
                                        : "bg-muted text-muted-foreground"
                                    }`}
                                  >
                                    {isDone ? "مكتملة ومسلَّمة ✅" : isLaunched ? "مُطلقة 🟢" : "مخطط لها"}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-muted-foreground">
                                  <span>{formatArabicShortDate(it.plannedDate)}</span>
                                  <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" /> {it.startTime}</span>
                                  {it.location && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {it.location}</span>}
                                  {it.presenter && <span className="inline-flex items-center gap-1"><User className="h-3 w-3" /> {it.presenter}</span>}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {isLaunched && it.sessionId ? (
                                <Link
                                  href={`/admin/sessions/${it.sessionId}`}
                                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-gold/40 bg-gold/10 px-3 text-xs font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/20"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" />
                                  إدارة الورشة
                                </Link>
                              ) : (
                                canManage && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setLaunchItem(it);
                                      setLaunchImage("");
                                      setLaunchSeats(it.seats || 0);
                                      setLaunchTime(it.startTime || "12:00");
                                      setLaunchPublish("PUBLISHED");
                                    }}
                                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
                                  >
                                    <Rocket className="h-3.5 w-3.5" />
                                    بدء وإطلاق الفورم
                                  </button>
                                )
                              )}

                              {canManage && !isLaunched && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditItem(it)}
                                    title="تعديل"
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted/40 text-muted-foreground hover:text-foreground cursor-pointer"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={pending}
                                    onClick={() => {
                                      if (!confirm(`حذف «${it.title}» من الخطة؟`)) return;
                                      startTransition(async () => {
                                        const res = await deleteTermPlanItemAction(it.id);
                                        if (res.ok) {
                                          toast.success("تم حذف البند");
                                          router.refresh();
                                        }
                                      });
                                    }}
                                    title="حذف"
                                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* ── نافذة إطلاق ورشة من بند الخطة (ترفع الصورة فقط وتضغط إطلاق!) ── */}
      {launchItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setLaunchItem(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-black text-foreground">
                <Rocket className="h-5 w-5 text-emerald-600" />
                إطلاق الورشة من الخطة
              </h3>
              <button type="button" onClick={() => setLaunchItem(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-border bg-muted/35 p-3.5 text-xs space-y-1">
              <p className="font-black text-foreground">{launchItem.title}</p>
              <p className="text-muted-foreground">
                {formatArabicShortDate(launchItem.plannedDate)}
                {launchItem.location ? ` · ${launchItem.location}` : ""}
                {launchItem.presenter ? ` · ${launchItem.presenter}` : ""}
              </p>
            </div>

            {/* رفع البوستر فقط (اختياري) */}
            <div className="space-y-1.5">
              <label className="text-xs font-extrabold text-foreground">
                صورة / بوستر الورشة (اختياري)
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-gold/40 bg-gold/[0.04] p-4 text-xs font-bold text-foreground hover:bg-gold/[0.08]">
                {launchUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin text-gold" />
                ) : launchImage ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                ) : (
                  <Upload className="h-4 w-4 text-gold" />
                )}
                <span>{launchUploading ? "جارٍ رفع الصورة..." : launchImage ? "تم رفع البوستر ✓ (اضغط للتغيير)" : "اضغط لرفع بوستر الورشة"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void uploadPosterForLaunch(f);
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground">وقت البداية</label>
                <Input type="time" value={launchTime} onChange={(e) => setLaunchTime(e.target.value)} className="h-10 text-xs" />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-muted-foreground">المقاعد (0 = مفتوح)</label>
                <Input type="number" min={0} value={launchSeats} onChange={(e) => setLaunchSeats(Number(e.target.value))} className="h-10 text-xs" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { v: "PUBLISHED", l: "منشورة + رابط مستقل" },
                  { v: "UNLISTED", l: "بالرابط المستقل فقط" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => setLaunchPublish(opt.v)}
                  className={`h-9 rounded-xl border text-[11px] font-extrabold cursor-pointer ${
                    launchPublish === opt.v
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                      : "border-border bg-muted/30 text-muted-foreground"
                  }`}
                >
                  {opt.l}
                </button>
              ))}
            </div>

            <Button
              type="button"
              disabled={pending || launchUploading}
              onClick={handleConfirmLaunch}
              className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-black text-white hover:bg-emerald-700 cursor-pointer"
            >
              {pending && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
              إطلاق الورشة وإنشاء الفورم الآن
            </Button>
          </div>
        </div>
      )}

      {/* ── نافذة إغلاق وأرشفة الترم ── */}
      {showCloseTerm && term && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowCloseTerm(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black text-foreground">
              إغلاق وأرشفة «{term.name}»
            </h3>
            <p className="text-xs leading-6 text-muted-foreground">
              يُنهي هذا الإجراء الترم الحالي استعدادًا للترم القادم دون حذف أي بيانات تاريخية.
            </p>
            <label className="flex items-start gap-2.5 rounded-2xl border border-border bg-muted/35 p-3 text-xs font-bold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={archiveActivities}
                onChange={(e) => setArchiveActivities(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-600"
              />
              <span>أرشفة جميع الأنشطة المنشورة في هذا الترم (نقلها للأرشيف لتبدأ الصفحة نظيفة للترم القادم)</span>
            </label>
            <label className="flex items-start gap-2.5 rounded-2xl border border-border bg-muted/35 p-3 text-xs font-bold text-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={promoteGrades}
                onChange={(e) => setPromoteGrades(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-amber-600"
              />
              <span>ترقية فرق الطلاب لعام دراسي جديد (أولى ← ثانية ← ثالثة ← رابعة) — فعّلها في نهاية العام الدراسي فقط</span>
            </label>
            <div className="grid grid-cols-2 gap-2 pt-2">
              <Button
                type="button"
                disabled={pending}
                onClick={() => {
                  startTransition(async () => {
                    const res = await closeTermAndArchiveAction({
                      termId: term.id,
                      archiveActivities,
                      promoteGrades,
                    });
                    if (res.ok) {
                      toast.success(
                        `تم إغلاق الترم (أرشفة ${res.archivedCount ?? 0} نشاط${res.promotedCount ? ` · ترقية ${res.promotedCount} طالب` : ""})`
                      );
                      setShowCloseTerm(false);
                      router.refresh();
                    } else {
                      toast.error(res.error || "تعذّر إغلاق الترم");
                    }
                  });
                }}
                className="h-10 rounded-xl bg-amber-600 text-xs font-extrabold text-white hover:bg-amber-700 cursor-pointer"
              >
                {pending && <Loader2 className="ml-1.5 h-4 w-4 animate-spin" />}
                تأكيد إغلاق الترم
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowCloseTerm(false)} className="h-10 rounded-xl text-xs font-bold cursor-pointer">
                إلغاء
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
