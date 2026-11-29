import { ShieldAlert, LogOut } from "lucide-react";
import { logoutAction } from "@/actions/auth";

export const dynamic = "force-dynamic";

export default function AdminOnlyRejectionPage() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background px-5 py-10">
      <div className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-card p-7 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-500">
          <ShieldAlert className="h-9 w-9" />
        </div>
        <h1 className="text-xl font-black text-foreground">
          تطبيق مخصص لإدارة اللجنة فقط
        </h1>
        <p className="mt-3 text-sm leading-7 text-muted-foreground">
          هذا الحساب مسجّل كحساب طالب، ولا يملك صلاحية الدخول إلى تطبيق{" "}
          <strong className="text-foreground">إدارة النهاية والبداية</strong>. يُرجى
          تسجيل الدخول بحساب إداري أو استخدام تطبيق الطلاب الرسمي.
        </p>
        <form action={logoutAction} className="mt-6">
          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-rose-600 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-rose-700 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            تسجيل الخروج والتبديل لحساب إداري
          </button>
        </form>
      </div>
    </div>
  );
}
