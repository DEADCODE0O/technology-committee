"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, Phone } from "lucide-react";
import { guestQrCheckIn } from "@/actions/attendance";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function GuestQrCheckinForm({ token }: { token: string }) {
  const [phone, setPhone] = useState("");
  const [pending, startTransition] = useTransition();
  const [done, setDone] = useState<{ fullName?: string; sessionTitle?: string } | null>(null);

  if (done) {
    return (
      <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center space-y-2">
        <CheckCircle2 className="mx-auto h-9 w-9 text-emerald-600 dark:text-emerald-400" />
        <p className="text-base font-black text-emerald-800 dark:text-emerald-300">
          تم تسجيل حضورك بنجاح ✓
        </p>
        {done.fullName && (
          <p className="text-xs font-bold text-foreground">{done.fullName}</p>
        )}
      </div>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const res = await guestQrCheckIn(token, phone);
          if (res.ok) {
            setDone({ fullName: res.fullName, sessionTitle: res.sessionTitle });
            toast.success("تم تسجيل حضورك بنجاح ✓");
          } else {
            toast.error(res.error || "تعذّر تسجيل الحضور");
          }
        });
      }}
      className="space-y-3"
    >
      <div className="space-y-1.5 text-right">
        <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
          <Phone className="h-3.5 w-3.5 text-gold" />
          سجّلت من رابط خارجي بدون حساب؟ اكتب رقم هاتفك المسجّل:
        </label>
        <Input
          dir="ltr"
          type="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="01012345678"
          className="h-11 text-center text-sm font-bold"
          required
        />
      </div>
      <Button
        type="submit"
        disabled={pending || !phone.trim()}
        className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-extrabold text-white hover:bg-emerald-700 cursor-pointer"
      >
        {pending && <Loader2 className="ml-2 h-4 w-4 animate-spin" />}
        تأكيد الحضور برقم الهاتف
      </Button>
    </form>
  );
}
