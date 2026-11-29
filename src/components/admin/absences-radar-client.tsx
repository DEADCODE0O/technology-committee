"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Phone,
  Search,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserX,
} from "lucide-react";
import {
  createRegistrationBlockAction,
  excuseStudentAbsencesAction,
  removeRegistrationBlockAction,
} from "@/actions/blocks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export interface RadarEntry {
  key: string;
  userId: string | null;
  fullName: string;
  phone: string | null;
  grade: string | null;
  registeredCount: number;
  attendedCount: number;
  absentCount: number;
  unmarkedPastCount: number;
  commitmentPct: number;
  isBlocked: boolean;
  blockMode: "BLOCK" | "WAITLIST" | null;
  blockId: string | null;
}

export interface ActiveBlockRow {
  id: string;
  userId: string | null;
  phone: string | null;
  fullName: string | null;
  reason: string | null;
  mode: string;
  expiresAt: string | null;
  createdAt: string;
}

export function AbsencesRadarClient({
  entries,
  activeBlocks,
  canManage,
}: {
  entries: RadarEntry[];
  activeBlocks: ActiveBlockRow[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"ALL" | "NOSHOW" | "BLOCKED">("NOSHOW");

  // نموذج حظر يدوي سريع برقم الهاتف
  const [phoneInput, setPhoneInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [reasonInput, setReasonInput] = useState("تكرار التسجيل في الورش دون حضور");
  const [modeInput, setModeInput] = useState<"BLOCK" | "WAITLIST">("BLOCK");
  const [daysInput, setDaysInput] = useState<string>("30");

  const filtered = entries.filter((e) => {
    if (filter === "NOSHOW" && e.absentCount + e.unmarkedPastCount === 0) return false;
    if (filter === "BLOCKED" && !e.isBlocked) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        e.fullName.toLowerCase().includes(q) ||
        (e.phone && e.phone.includes(q))
      );
    }
    return true;
  });

  function handleQuickBlock(entry: RadarEntry, mode: "BLOCK" | "WAITLIST") {
    startTransition(async () => {
      const res = await createRegistrationBlockAction({
        userId: entry.userId,
        phone: entry.phone,
        fullName: entry.fullName,
        mode,
        durationDays: 30,
        reason:
          mode === "BLOCK"
            ? `حظر مؤقت (30 يومًا) بسبب التغيب (${entry.absentCount + entry.unmarkedPastCount} مرات)`
            : "تحويل تلقائي لقائمة الانتظار لإعطاء الأولوية للملتزمين",
      });
      if (res.ok) {
        toast.success(
          mode === "BLOCK"
            ? `تم حظر ${entry.fullName} من التسجيل (بالحساب والهاتف)`
            : `تم تحويل ${entry.fullName} لقائمة الانتظار`
        );
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر تطبيق التقييد");
      }
    });
  }

  function handleUnblock(blockId: string) {
    startTransition(async () => {
      const res = await removeRegistrationBlockAction(blockId);
      if (res.ok) {
        toast.success("تم فك الحظر بنجاح ✓");
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر فك الحظر");
      }
    });
  }

  function handleExcuse(entry: RadarEntry) {
    startTransition(async () => {
      const res = await excuseStudentAbsencesAction({
        userId: entry.userId,
        phone: entry.phone,
        reason: "عذر مقبول من الإدارة",
      });
      if (res.ok) {
        toast.success(`تم قبول العذر ورفع الغياب عن ${entry.fullName}`);
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر قبول العذر");
      }
    });
  }

  function handleManualBlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const days = Number(daysInput);
      const res = await createRegistrationBlockAction({
        phone: phoneInput,
        fullName: nameInput || undefined,
        reason: reasonInput,
        mode: modeInput,
        durationDays: Number.isFinite(days) && days > 0 ? days : null,
      });
      if (res.ok) {
        toast.success("تم تفعيل التقييد على هذا الرقم فورًا ✓");
        setPhoneInput("");
        setNameInput("");
        router.refresh();
      } else {
        toast.error(res.error || "تعذّر إضافة الحظر");
      }
    });
  }

  return (
    <div className="space-y-6">
      {/* ── نموذج حظر سريع برقم الهاتف (يعمل على المنصة والرابط المستقل معًا) ── */}
      {canManage && (
        <form
          onSubmit={handleManualBlockSubmit}
          className="rounded-3xl border border-rose-500/25 bg-card p-5 shadow-xs space-y-4"
        >
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-600 dark:text-rose-400" />
            <div>
              <h2 className="text-sm font-extrabold text-foreground">
                حظر أو تقييد سريع برقم الهاتف
              </h2>
              <p className="text-[11px] text-muted-foreground">
                يمنع التسجيل سواء بحساب المنصة أو كضيف من الرابط المستقل (`k9m4x2v8q7.vercel.app`)
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              dir="ltr"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="رقم الهاتف (01xxxxxxxxx)"
              className="h-10 text-xs"
              required
            />
            <Input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="الاسم (اختياري)"
              className="h-10 text-xs"
            />
            <select
              value={modeInput}
              onChange={(e) => setModeInput(e.target.value as "BLOCK" | "WAITLIST")}
              className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
            >
              <option value="BLOCK">🚫 حظر كامل من التسجيل</option>
              <option value="WAITLIST">⏳ تحويل تلقائي لقائمة الانتظار</option>
            </select>
            <select
              value={daysInput}
              onChange={(e) => setDaysInput(e.target.value)}
              className="h-10 rounded-xl border border-border bg-background px-3 text-xs font-bold text-foreground"
            >
              <option value="14">لمدة 14 يومًا</option>
              <option value="30">لمدة 30 يومًا</option>
              <option value="90">حتى نهاية الترم (90 يومًا)</option>
              <option value="0">دائم (حتى فكّه يدويًا)</option>
            </select>
            <Button
              type="submit"
              disabled={pending || !phoneInput.trim()}
              className="h-10 rounded-xl bg-rose-600 text-xs font-extrabold text-white hover:bg-rose-700 cursor-pointer"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="ml-1.5 h-3.5 w-3.5" />}
              تفعيل التقييد
            </Button>
          </div>
          <Input
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder="السبب الذي يظهر للطالب عند محاولة التسجيل..."
            className="h-9 text-xs"
          />
        </form>
      )}

      {/* ── قائمة المحظورين والمقيّدين حاليًا ── */}
      {activeBlocks.length > 0 && (
        <section className="rounded-3xl border border-border bg-card p-5 shadow-xs space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
            <Ban className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            المحظورون والمقيّدون حاليًا ({activeBlocks.length})
          </h2>
          <div className="space-y-2">
            {activeBlocks.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-500/20 bg-rose-500/[0.04] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-foreground">
                      {b.fullName || "مشارك بدون اسم"}
                    </span>
                    {b.phone && (
                      <span dir="ltr" className="inline-flex items-center gap-1 rounded-lg bg-muted px-2 py-0.5 font-mono text-[11px] font-bold text-foreground">
                        <Phone className="h-3 w-3 text-muted-foreground" />
                        {b.phone}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                        b.mode === "BLOCK"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      }`}
                    >
                      {b.mode === "BLOCK" ? "حظر كامل" : "قائمة انتظار"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {b.reason || "بدون سبب"}
                    {b.expiresAt ? ` · ينتهي ${new Date(b.expiresAt).toLocaleDateString("ar-EG")}` : " · دائم"}
                  </p>
                </div>
                {canManage && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => handleUnblock(b.id)}
                    className="h-8 rounded-xl border-emerald-500/35 bg-emerald-500/10 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                  >
                    <Unlock className="ml-1 h-3.5 w-3.5" />
                    فك الحظر
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── رادار الالتزام والمتغيبين ── */}
      <section className="rounded-3xl border border-border bg-card p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-foreground">
            <UserX className="h-4 w-4 text-amber-600 dark:text-amber-400" />
            رادار الالتزام والمتغيبين ({filtered.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { k: "NOSHOW", label: "المتغيبون فقط" },
                { k: "BLOCKED", label: "المحظورون" },
                { k: "ALL", label: "الكل" },
              ] as const
            ).map((t) => (
              <button
                key={t.k}
                type="button"
                onClick={() => setFilter(t.k)}
                className={`h-8 rounded-xl px-3 text-xs font-extrabold transition cursor-pointer ${
                  filter === t.k
                    ? "border border-gold/40 bg-gold/15 text-gold-deep dark:text-gold-light"
                    : "border border-border bg-muted/35 text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث بالاسم أو رقم الهاتف..."
            className="h-10 ps-9 text-xs"
          />
        </div>

        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border bg-muted/25 py-10 text-center text-xs font-bold text-muted-foreground">
            لا توجد سجلات مطابقة لهذا التصنيف حاليًا 🎉
          </p>
        ) : (
          <div className="space-y-2.5">
            {filtered.slice(0, 80).map((e) => {
              const totalMisses = e.absentCount + e.unmarkedPastCount;
              return (
                <div
                  key={e.key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background/60 p-3.5"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-extrabold text-foreground">{e.fullName}</p>
                      {e.phone && (
                        <span dir="ltr" className="rounded-md bg-muted px-2 py-0.5 font-mono text-[10px] font-bold text-muted-foreground">
                          {e.phone}
                        </span>
                      )}
                      {!e.userId && (
                        <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-bold text-muted-foreground">
                          ضيف رابط خارجي
                        </span>
                      )}
                      {e.isBlocked && (
                        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-extrabold text-rose-700 dark:text-rose-300">
                          {e.blockMode === "BLOCK" ? "🚫 محظور" : "⏳ قائمة انتظار"}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold">
                      <span className="text-muted-foreground">سجّل: {e.registeredCount}</span>
                      <span className="text-emerald-700 dark:text-emerald-400">حضر: {e.attendedCount}</span>
                      <span className={totalMisses > 0 ? "text-rose-700 dark:text-rose-400" : "text-muted-foreground"}>
                        لم يحضر: {totalMisses}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                          e.commitmentPct >= 75
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : e.commitmentPct >= 40
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                            : "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                        }`}
                      >
                        التزام {e.commitmentPct}%
                      </span>
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {e.isBlocked && e.blockId ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleUnblock(e.blockId!)}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                        >
                          <Unlock className="h-3.5 w-3.5" />
                          فك الحظر
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handleQuickBlock(e, "BLOCK")}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-extrabold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            حظر
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handleQuickBlock(e, "WAITLIST")}
                            className="inline-flex h-8 items-center gap-1 rounded-xl border border-amber-500/35 bg-amber-500/10 px-2.5 text-[11px] font-extrabold text-amber-800 dark:text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                          >
                            <Clock className="h-3.5 w-3.5" />
                            انتظار
                          </button>
                        </>
                      )}
                      {totalMisses > 0 && (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => handleExcuse(e)}
                          title="قبول عذر وتصفير الغياب"
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-foreground hover:border-emerald-500/40 cursor-pointer"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          عذر مقبول
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
