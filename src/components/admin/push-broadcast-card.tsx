"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { BellRing, Loader2, Send, Smartphone, Users } from "lucide-react";
import { sendAdminPushBroadcastAction } from "@/actions/push";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

const PRESETS = [
  {
    label: "🔥 ورشة جديدة",
    title: "🔥 ورشة جديدة مفتوحة للتسجيل الآن!",
    body: "افتح تطبيق Spark واحجز مقعدك الآن قبل اكتمال العدد.",
    url: "/activities",
  },
  {
    label: "👋 تذكير بالتطبيق",
    title: "👋 تفقد أحدث الورش والمهام على Spark",
    body: "هناك أنشطة ومهام جديدة بانتظارك — شارك واجمع نقاط XP لصدارة الترتيب!",
    url: "/panel",
  },
  {
    label: "⏰ تذكير موعد",
    title: "⏰ تذكير: موعد الورشة غدًا",
    body: "لا تنسَ حضورك في الموعد ومسح كود الـ QR داخل القاعة لتوثيق حضورك.",
    url: "/panel",
  },
];

export function PushBroadcastCard({
  subscribersCount,
  studentsCount = 0,
}: {
  subscribersCount: number;
  studentsCount?: number;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [url, setUrl] = useState("/activities");
  const [pending, startTransition] = useTransition();

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (title.trim().length < 2 || body.trim().length < 2) {
      toast.error("أدخل عنوانًا ونصًا مناسبين للإشعار");
      return;
    }
    startTransition(async () => {
      try {
        const res = await sendAdminPushBroadcastAction({ title, body, url });
        if (res.ok) {
          const studentPart = res.reached ? `${res.reached} طالب (تطبيق Spark والمنصة)` : "جميع الطلاب";
          const webPart = res.sent ? ` + ${res.sent} متصفح` : "";
          toast.success(`تم إرسال الإشعار بنجاح إلى ${studentPart}${webPart} ✓`);
          setTitle("");
          setBody("");
          router.refresh();
        } else {
          toast.error(res.error || "تعذّر الإرسال");
        }
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "حدث خطأ أثناء إرسال الإشعار");
      }
    });
  }

  return (
    <form
      onSubmit={handleSend}
      className="rounded-3xl border border-emerald-500/30 bg-card p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
            <BellRing className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-foreground">
              إرسال إشعار فوري سريع لكل الطلاب (تطبيق Spark + المنصة + المتصفح)
            </h2>
            <p className="text-[11px] text-muted-foreground">
              يُحفظ في سجل الإشعارات ويصل مباشرة لشاشة قفل هواتف طلاب Spark ومركز إشعارات المنصة
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-xs font-extrabold text-emerald-700 dark:text-emerald-300">
            <Users className="h-3.5 w-3.5" />
            {studentsCount} طالب نشط
          </span>
          {subscribersCount > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-3 py-1 text-xs font-extrabold text-sky-700 dark:text-sky-300">
              <Smartphone className="h-3.5 w-3.5" />
              {subscribersCount} متصفح مشترك
            </span>
          )}
        </div>
      </div>

      {/* قوالب سريعة */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-muted-foreground">قوالب سريعة:</span>
        {PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              setTitle(p.title);
              setBody(p.body);
              setUrl(p.url);
            }}
            className="h-7 rounded-lg border border-border bg-muted/40 px-2.5 text-[11px] font-bold text-foreground hover:border-gold/40 cursor-pointer"
          >
            {p.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="عنوان الإشعار..."
          required
          className="h-10 text-xs sm:col-span-2"
        />
        <Input
          dir="ltr"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="/activities"
          className="h-10 text-xs"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="نص الإشعار الذي يظهر على شاشة موبايل الطالب..."
          required
          className="h-10 flex-1 min-w-[220px] text-xs"
        />
        <Button
          type="submit"
          disabled={pending}
          className="h-10 rounded-xl bg-emerald-600 px-5 text-xs font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
        >
          {pending ? <Loader2 className="ml-1.5 h-4 w-4 animate-spin" /> : <Send className="ml-1.5 h-3.5 w-3.5" />}
          إرسال للهواتف الآن
        </Button>
      </div>
    </form>
  );
}
