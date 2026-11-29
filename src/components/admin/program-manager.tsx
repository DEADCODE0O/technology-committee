"use client";

// ═══════════════════════════════════════════════════════════════
//  مدير البرامج — إنشاء/تعديل/حذف (المستوى الأعلى — اختياري)
// ═══════════════════════════════════════════════════════════════

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Pencil, Trash2, X, Save } from "lucide-react";
import { saveProgram, deleteProgram } from "@/actions/activities";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export type AdminProgram = {
  id: string;
  name: string;
  description: string | null;
  icon: string;
  status: string;
  order: number;
  activitiesCount: number;
};

const ICONS = ["💻", "🎨", "🔬", "🚀", "🎉", "📚", "⚽", "🎭", "🧠", "✨", "🏆", "🌍"];

export function ProgramManager({ programs, canManage }: { programs: AdminProgram[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [editing, setEditing] = useState<AdminProgram | null>(null);
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", icon: "✨", order: "0", status: "ACTIVE" });

  const openAdd = () => { setEditing(null); setAdding(true); setForm({ name: "", description: "", icon: "✨", order: String(programs.length + 1), status: "ACTIVE" }); };
  const openEdit = (p: AdminProgram) => {
    setEditing(p); setAdding(true);
    setForm({ name: p.name, description: p.description ?? "", icon: p.icon, order: String(p.order), status: p.status });
  };

  const submit = () => {
    if (form.name.trim().length < 2) return toast.error("اسم البرنامج قصير جدًا");
    startTransition(async () => {
      const res = await saveProgram({
        id: editing?.id,
        name: form.name,
        description: form.description || undefined,
        icon: form.icon,
        order: Number(form.order) || 0,
        status: form.status,
      });
      if (res.ok) {
        toast.success(editing ? "تم الحفظ" : "تم إنشاء البرنامج");
        setAdding(false); setEditing(null);
        router.refresh();
      } else toast.error(res.error || "تعذر الحفظ");
    });
  };

  const remove = (p: AdminProgram) => {
    if (!confirm(`حذف برنامج «${p.name}»؟ (لا يمكن حذف برنامج يضم أنشطة)`)) return;
    startTransition(async () => {
      const res = await deleteProgram(p.id);
      if (res.ok) { toast.success("تم الحذف"); router.refresh(); }
      else toast.error(res.error || "تعذر الحذف");
    });
  };

  return (
    <div className="space-y-4">
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {programs.map((p) => (
          <li key={p.id} className={`rounded-2xl border p-4 ${p.status === "ACTIVE" ? "border-border bg-surface" : "border-border bg-white/[0.015] opacity-60"}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-gold/20 bg-gold/[0.07] text-xl">{p.icon}</span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-extrabold text-foreground">{p.name}</p>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">{p.activitiesCount} نشاطًا · ترتيب {p.order}</p>
                  {p.description && <p className="mt-1 line-clamp-2 text-[11px] leading-5 text-zinc-600">{p.description}</p>}
                </div>
              </div>
              {canManage && (
                <div className="flex shrink-0 gap-1.5">
                  <button onClick={() => openEdit(p)} title="تعديل" className="rounded-lg border border-border bg-muted/40 p-2 text-muted-foreground hover:text-gold-light">
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button onClick={() => remove(p)} title="حذف" className="rounded-lg border border-border bg-muted/40 p-2 text-muted-foreground hover:text-red-300">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {adding ? (
        <div className="space-y-4 rounded-3xl border border-gold/25 bg-surface p-5">
          <h3 className="text-sm font-extrabold text-gold-deep dark:text-gold-light">{editing ? "تعديل البرنامج" : "برنامج جديد"}</h3>
          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">اسم البرنامج <span className="text-gold">*</span></Label>
            <Input value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} placeholder="مثال: الفنون والمواهب" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">الأيقونة</Label>
            <div className="flex flex-wrap gap-1.5">
              {ICONS.map((ic) => (
                <button key={ic} type="button" onClick={() => setForm((p) => ({ ...p, icon: ic }))}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl border text-lg transition-colors ${
                    form.icon === ic ? "border-gold/40 bg-gold/[0.12]" : "border-border bg-muted/40 hover:border-gold/25"
                  }`}>
                  {ic}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <Label className="text-sm font-bold text-foreground/90">الوصف (اختياري)</Label>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">الترتيب</Label>
              <Input type="number" dir="ltr" value={form.order} onChange={(e) => setForm((p) => ({ ...p, order: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label className="text-sm font-bold text-foreground/90">الحالة</Label>
              <select value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                className="h-10 w-full rounded-xl border border-border bg-muted/40 px-3 text-sm text-foreground/90">
                <option value="ACTIVE">نشط</option>
                <option value="ARCHIVED">مؤرشف</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={submit} disabled={pending} className="h-11 flex-1 rounded-xl bg-gradient-to-b from-gold-light to-gold text-sm font-extrabold text-night">
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} حفظ
            </Button>
            <Button variant="outline" onClick={() => { setAdding(false); setEditing(null); }} className="h-11 rounded-xl border-border text-sm text-foreground/80">
              <X className="h-4 w-4" /> إلغاء
            </Button>
          </div>
        </div>
      ) : (
        canManage && (
          <Button onClick={openAdd} variant="outline" className="h-11 w-full rounded-xl border-gold/30 bg-gold/[0.06] text-sm font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/[0.12]">
            <Plus className="h-4 w-4" /> برنامج جديد
          </Button>
        )
      )}
    </div>
  );
}
