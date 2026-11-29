"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, XCircle } from "lucide-react";
import { cancelRegistration } from "@/actions/registrations";

export function QuickCancelRegistrationButton({
  registrationId,
}: {
  registrationId: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            startTransition(async () => {
              const res = await cancelRegistration(registrationId);
              if (res.ok) {
                toast.success("تم إلغاء التسجيل بنجاح");
                setConfirming(false);
                router.refresh();
              } else {
                toast.error(res.error || "تعذر إلغاء التسجيل");
              }
            });
          }}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-[11px] font-extrabold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
        >
          {pending && <Loader2 className="h-3 w-3 animate-spin" />}
          تأكيد الإلغاء
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="inline-flex h-8 items-center rounded-lg border border-border bg-card px-2.5 text-[11px] font-bold text-muted-foreground hover:text-foreground cursor-pointer"
        >
          تراجع
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setConfirming(true)}
      className="inline-flex h-8 items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/[0.08] px-3 text-[11px] font-extrabold text-rose-700 dark:text-rose-300 transition-colors hover:bg-rose-500/15 cursor-pointer"
    >
      <XCircle className="h-3.5 w-3.5" />
      إلغاء التسجيل
    </button>
  );
}
