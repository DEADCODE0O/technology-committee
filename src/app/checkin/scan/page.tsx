import Link from "next/link";
import { ArrowRight, QrCode } from "lucide-react";
import { requireStudent } from "@/lib/auth";
import { getStudentProgress } from "@/lib/progress";
import { getStudentBadges } from "@/lib/student-badges";
import { StudentShell } from "@/components/student/student-shell";
import { StudentQrScanner } from "@/components/student/student-qr-scanner";

export const dynamic = "force-dynamic";

export default async function StudentScanQrPage() {
  const user = await requireStudent();
  const [progress, badges] = await Promise.all([
    getStudentProgress(user.id).catch(() => ({ level: 1 })),
    getStudentBadges(user),
  ]);

  return (
    <StudentShell
      user={{
        name: user.profile?.fullName ?? user.displayName ?? user.email,
        email: user.email,
        role: user.role,
        avatarUrl: user.avatarUrl,
        avatarFrameId: user.avatarFrameId,
        level: progress.level,
      }}
      active="dashboard"
      unreadCount={badges.unreadCount}
      openTaskCount={badges.openTaskCount}
      unreadMessagesCount={badges.unreadMessagesCount}
      pendingCount={badges.pendingCount}
    >
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-xl sm:text-2xl font-extrabold text-foreground">
              <QrCode className="h-6 w-6 text-gold" />
              مسح كود حضور الورشة (QR)
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-muted-foreground">
              امسح كود الجلسة المعروض في القاعة لتوثيق حضورك وكسب نقاطك فورًا.
            </p>
          </div>
          <Link
            href="/panel"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-border bg-card px-3 text-xs font-bold text-muted-foreground hover:text-foreground"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            رجوع
          </Link>
        </div>

        <StudentQrScanner />
      </div>
    </StudentShell>
  );
}
