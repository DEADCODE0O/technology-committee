import Link from "next/link";
import Image from "next/image";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { getCurrentUser, getUnverifiedSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { LOGIN_ERROR_MESSAGES } from "@/lib/constants";
import { LoginForm } from "@/components/platform/login-form";
import { PublicSiteSideLink } from "@/components/platform/public-site-side-link";
import { isAdminRole } from "@/lib/permissions";
import { AuthThemeCorner } from "@/components/platform/auth-theme-corner";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ returnTo?: string; error?: string; notice?: string }> | { returnTo?: string; error?: string; notice?: string };
}) {
  // فحص الجلسة المعلقة بالتحقق OTP
  const unverified = await getUnverifiedSessionUser();
  if (unverified) {
    redirect(`/register/verify?email=${encodeURIComponent(unverified.email)}&notice=need_verification`);
  }

  const hdrs = await headers();
  const ua = hdrs.get("user-agent") || "";
  const isStudentApk = /EBAppMode\/student/i.test(ua);
  const isAdminApk = /EBAppMode\/admin/i.test(ua);

  // مسجل بالفعل؟ لوجهته مباشرة مع احترام عزل تطبيق الموبايل
  const user = await getCurrentUser();
  if (user) {
    if (isStudentApk) redirect("/panel");
    if (isAdminApk) redirect(isAdminRole(user.role) ? "/admin" : "/admin-only");
    redirect(isAdminRole(user.role) ? "/admin" : "/panel");
  }

  const sp = (searchParams ? await Promise.resolve(searchParams) : {}) || {};
  const returnTo = typeof sp.returnTo === "string" ? sp.returnTo : undefined;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const notice = typeof sp.notice === "string" ? sp.notice : undefined;

  // رسالة خطأ من رجوع Google (لو فشل الدخول)
  const initialError = error ? LOGIN_ERROR_MESSAGES[error] : undefined;
  // رسائل إشعار (تفعيل البريد / كلمة السر الجديدة)
  const NOTICES: Record<string, string> = {
    confirm_email: "تم إنشاء حسابك — افتح بريدك واضغط رابط التفعيل ثم سجّل الدخول",
    password_updated: "تم تغيير كلمة السر بنجاح — سجّل دخولك بالكلمة الجديدة",
  };
  const noticeMsg = notice ? NOTICES[notice] : undefined;

  return (
    <div className="relative flex min-h-svh items-center justify-center overflow-hidden bg-background px-4 py-10">
      <div className="noise-overlay" aria-hidden="true" />
      <AuthThemeCorner />
      <div className="gold-glow-bg pointer-events-none absolute inset-x-0 top-0 h-72 opacity-70" aria-hidden="true" />
      <PublicSiteSideLink />

      <div className="relative z-10 w-full max-w-md">
        {/* الشعار */}
        <Link href="/" className="mb-8 flex items-center justify-center gap-3" aria-label="النهاية والبداية">
          <Image src="/images/logo.png" alt="شعار النهاية والبداية" width={56} height={56} className="h-14 w-14" priority />
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-extrabold text-foreground">النهاية والبداية</span>
            <span className="font-latin text-[9px] font-medium tracking-[0.28em] text-gold-deep dark:text-gold/70">THE END &amp; THE BEGINNING</span>
          </span>
        </Link>

        <div className="rounded-3xl border border-border bg-card/95 p-6 shadow-xl backdrop-blur-xl sm:p-8">
          <div className="mb-6 text-center">
            <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-gold/30 bg-gold/[0.08] text-gold">
              <Sparkles className="h-6 w-6" />
            </span>
            <h1 className="text-2xl font-extrabold text-foreground">
              {isAdminApk ? "دخول إدارة النهاية والبداية" : "أهلاً بعودتك"}
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-muted-foreground">
              {isAdminApk
                ? "مخصص لمشرفي وإدارة اللجنة التكنولوجية فقط"
                : "سجّل دخولك وكمّل مشوارك معانا"}
            </p>
          </div>

          <LoginForm
            returnTo={isAdminApk ? "/admin" : returnTo}
            initialError={initialError}
            notice={noticeMsg}
            googleEnabled={!isAdminApk && isSupabaseConfigured()}
          />

          {!isAdminApk && (
            <p className="mt-6 text-center text-sm text-zinc-500">
              أول مرة معنا؟{" "}
              <Link
                href={
                  returnTo && !returnTo.startsWith("/admin")
                    ? `/register?returnTo=${encodeURIComponent(returnTo)}`
                    : "/register"
                }
                className="font-bold text-gold-deep dark:text-gold-light transition-colors hover:text-gold"
              >
                أنشئ حسابك الآن
                <ArrowLeft className="ms-1 inline h-4 w-4" />
              </Link>
            </p>
          )}
        </div>

        <div className="mt-6 flex items-center justify-center gap-4 text-xs text-zinc-500">
          <Link href="/privacy" className="hover:text-gold transition-colors">
            سياسة الخصوصية
          </Link>
          <span>•</span>
          <Link href="/terms" className="hover:text-gold transition-colors">
            شروط الاستخدام
          </Link>
          <span>•</span>
          <Link href="/data-deletion" className="hover:text-gold transition-colors">
            حذف البيانات
          </Link>
        </div>
      </div>
    </div>
  );
}
