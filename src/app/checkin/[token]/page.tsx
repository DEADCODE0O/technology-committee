import Link from "next/link";
import Image from "next/image";
import { redirect } from "next/navigation";
import { CheckCircle2, QrCode, LogIn, Presentation } from "lucide-react";
import { getCurrentUser, getUnverifiedSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { QrCheckinButton } from "@/components/platform/qr-checkin-button";
import { GuestQrCheckinForm } from "@/components/platform/guest-qr-checkin-form";
import { getSessionState } from "@/lib/activities";

export const dynamic = "force-dynamic";

export default async function CheckinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  const unverified = await getUnverifiedSessionUser();
  if (unverified) {
    redirect(`/register/verify?email=${encodeURIComponent(unverified.email)}&notice=need_verification`);
  }

  const session = await db.session.findUnique({
    where: { qrToken: token },
    include: { activity: true },
  });

  if (!session) {
    return (
      <CheckinLayout>
        <div className="rounded-3xl border border-rose-500/30 bg-card p-8 text-center shadow-sm">
          <QrCode className="mx-auto h-10 w-10 text-rose-500" />
          <p className="mt-3 text-lg font-extrabold text-foreground">رابط حضور غير صحيح أو تم تجديده</p>
          <p className="mt-2 text-sm text-muted-foreground">امسح كود الـ QR الحالي المعروض داخل القاعة.</p>
        </div>
      </CheckinLayout>
    );
  }

  if (session.status === "CANCELLED" || (!session.checkinOpen && getSessionState(session) === "UPCOMING")) {
    return (
      <CheckinLayout>
        <div className="rounded-3xl border border-amber-500/35 bg-card p-8 text-center shadow-sm">
          <p className="text-lg font-extrabold text-foreground">
            {session.status === "CANCELLED" ? "هذه الجلسة ملغاة" : "التحضير لم يُفتح بعد"}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            كود الحضور يعمل فور فتح التحضير داخل القاعة أو وقت انعقاد الجلسة.
          </p>
        </div>
      </CheckinLayout>
    );
  }

  const user = await getCurrentUser();

  // زائر غير مسجل دخول → نعرض له الحضور السريع برقم الهاتف (للضيوف) أو الدخول بحسابه
  if (!user) {
    return (
      <CheckinLayout>
        <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-sm space-y-5">
          <div className="text-center">
            <span className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-gold/30 bg-gold/[0.1] text-gold">
              <Presentation className="h-7 w-7" />
            </span>
            <p className="text-xs font-bold text-gold-deep dark:text-gold-light">{session.activity.title}</p>
            <h1 className="mt-1 text-xl font-extrabold text-foreground">{session.title}</h1>
          </div>

          <GuestQrCheckinForm token={token} />

          <div className="border-t border-border pt-4 text-center space-y-2.5">
            <p className="text-xs text-muted-foreground">لديك حساب طالب على المنصة وتريد كسب نقاط الـ XP؟</p>
            <Link
              href={`/login?returnTo=/checkin/${token}`}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-gold/40 bg-gold/10 text-xs font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/20"
            >
              <LogIn className="h-4 w-4" />
              تسجيل الدخول بحساب الطالب
            </Link>
          </div>
        </div>
      </CheckinLayout>
    );
  }

  const reg = await db.registration.findUnique({
    where: { sessionId_userId: { sessionId: session.id, userId: user.id } },
    include: { attendance: true },
  });
  const already = reg?.attendance.some((a) => a.sessionId === session.id && a.present) === true;
  const notRegistered = !reg || reg.status !== "REGISTERED";

  return (
    <CheckinLayout>
      <div className="rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-sm">
        <div className="text-center">
          <span className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-gold/30 bg-gold/[0.1] text-gold">
            <Presentation className="h-8 w-8" />
          </span>
          <p className="text-xs font-bold text-gold-deep dark:text-gold-light">{session.activity.title}</p>
          <h1 className="mt-1 text-xl font-extrabold text-foreground sm:text-2xl">{session.title}</h1>
          {session.location && <p className="mt-2 text-sm text-muted-foreground">{session.location}</p>}
        </div>

        {already ? (
          <div className="mt-6 rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600 dark:text-emerald-400" />
            <p className="mt-3 text-lg font-extrabold text-emerald-800 dark:text-emerald-300">حضورك مسجل ✓</p>
            <p className="mt-1 text-sm text-muted-foreground">بالتوفيق في الورشة.</p>
          </div>
        ) : notRegistered ? (
          <div className="mt-6 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] p-6 text-center">
            <LogIn className="mx-auto h-10 w-10 text-rose-500" />
            <p className="mt-3 text-base font-extrabold text-rose-700 dark:text-rose-300">أنت غير مسجل في هذه الجلسة</p>
            <p className="mt-1.5 text-sm leading-7 text-muted-foreground">سجّل في الجلسة أولًا من صفحتها، أو اطلب من المنظم إضافتك.</p>
            <Link
              href={`/sessions/${session.id}`}
              className="mt-4 inline-flex h-11 items-center rounded-xl border border-gold/40 bg-gold/[0.1] px-6 text-sm font-extrabold text-gold-deep dark:text-gold-light"
            >
              صفحة الجلسة
            </Link>
          </div>
        ) : (
          <QrCheckinButton token={token} title={session.title} />
        )}
      </div>
    </CheckinLayout>
  );
}

function CheckinLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div className="noise-overlay" aria-hidden="true" />
      <div className="gold-glow-bg pointer-events-none absolute inset-x-0 top-0 h-64 opacity-70" aria-hidden="true" />
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-6 flex items-center justify-center gap-3">
          <Image src="/images/logo.png" alt="شعار النهاية والبداية" width={44} height={44} className="h-11 w-11" />
          <div className="flex flex-col leading-tight">
            <span className="text-sm font-extrabold text-foreground">تسجيل حضور</span>
            <span className="font-latin text-[8px] tracking-[0.25em] text-gold">THE END &amp; THE BEGINNING</span>
          </div>
        </div>
        {children}
      </div>
    </div>
  );
}
