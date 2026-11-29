"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  LayoutDashboard,
  LogOut,
  Compass,
  ClipboardList,
  User,
  Bell,
  Trophy,
  ShieldCheck,
  QrCode,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { AvatarWithFrame } from "@/components/ui/avatar-with-frame";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { PwaPushBanner } from "@/components/student/pwa-push-banner";

// ═══════════════════════════════════════════════════════════════
//  غلاف بوابة الطالب (v3 — شريط سفلي ثابت وسلس بـ 5 أزرار أساسية)
//  الرئيسية · الورش · مهامي · المتصدرون · حسابي
// ═══════════════════════════════════════════════════════════════

const NAV = [
  { key: "dashboard", label: "الرئيسية", href: "/panel", icon: LayoutDashboard },
  { key: "activities", label: "الورش", href: "/activities", icon: Compass },
  { key: "tasks", label: "مهامي", href: "/tasks", icon: ClipboardList },
  { key: "leaderboard", label: "المتصدرون", href: "/leaderboard", icon: Trophy },
  { key: "profile", label: "حسابي", href: "/profile", icon: User },
];

export function StudentShell({
  user,
  active,
  children,
  unreadCount = 0,
  openTaskCount = 0,
  hideBottomNav = false,
  chatMode = false,
}: {
  user: {
    name: string;
    email: string;
    avatarUrl?: string | null;
    avatarFrameId?: string | null;
    level?: number;
    role?: string;
  };
  active: string;
  children: React.ReactNode;
  pendingCount?: number;
  unreadCount?: number;
  openTaskCount?: number;
  unreadMessagesCount?: number;
  hideBottomNav?: boolean;
  chatMode?: boolean;
}) {
  const [isStudentApk, setIsStudentApk] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && /EBAppMode\/student/i.test(navigator.userAgent)) {
      setIsStudentApk(true);
    } else if (
      typeof window !== "undefined" &&
      (window as unknown as { AndroidNative?: { appMode?: string } }).AndroidNative?.appMode === "student"
    ) {
      setIsStudentApk(true);
    }
  }, []);

  const isNavActive = (key: string) =>
    active === key ||
    (key === "dashboard" && active === "panel") ||
    (key === "profile" && active === "settings");

  return (
    <div className="relative flex min-h-svh flex-col bg-background">
      <div className="noise-overlay" aria-hidden="true" />

      {/* ── الشريط العلوي ── */}
      <header
        className={`sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-xl ${
          chatMode ? "hidden sm:block" : ""
        }`}
      >
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link href="/panel" className="flex items-center gap-2.5" aria-label="لوحة الطالب">
            <Image src="/images/logo.png" alt="شعار النهاية والبداية" width={38} height={38} className="h-9 w-9" />
            <span className="flex flex-col leading-tight">
              <span className="text-sm font-extrabold text-foreground">النهاية والبداية</span>
              <span className="font-latin text-[8px] tracking-[0.25em] text-gold">THE END &amp; THE BEGINNING</span>
            </span>
          </Link>

          <nav className="flex items-center gap-1.5" aria-label="قائمة الطالب">
            {NAV.map((n) => {
              const isCurrentActive = isNavActive(n.key);
              return (
                <Link
                  key={n.key}
                  href={n.href}
                  className={`relative hidden h-10 items-center gap-2 rounded-xl px-3.5 text-xs lg:text-sm font-bold transition-colors lg:inline-flex ${
                    isCurrentActive
                      ? "border border-gold/40 bg-gold/[0.12] text-gold-deep dark:text-gold-light"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  <n.icon className="h-4 w-4" />
                  {n.label}
                  {n.key === "tasks" && openTaskCount > 0 && (
                    <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-extrabold text-white">
                      {openTaskCount > 9 ? "9+" : openTaskCount}
                    </span>
                  )}
                </Link>
              );
            })}

            {!isStudentApk && user.role && user.role !== "STUDENT" && (
              <Link
                href="/admin"
                className="hidden sm:inline-flex h-10 items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 text-xs font-bold text-gold-deep dark:text-gold-light transition hover:bg-gold/20"
                title="الانتقال إلى لوحة الإدارة"
              >
                <ShieldCheck className="h-4 w-4 text-gold" />
                <span>الإدارة</span>
              </Link>
            )}

            <Link
              href="/checkin/scan"
              aria-label="مسح QR الحضور"
              title="مسح كود حضور الورشة (QR)"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-2.5 sm:px-3 text-xs font-extrabold text-emerald-700 dark:text-emerald-300 transition hover:bg-emerald-500/20"
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">مسح QR</span>
            </Link>

            <Link
              href="/notifications"
              aria-label={`الإشعارات${unreadCount > 0 ? ` (${unreadCount})` : ""}`}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card/40 text-muted-foreground transition hover:border-gold/30 hover:text-gold"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[9px] font-extrabold text-night">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </Link>

            <div className="flex items-center ms-0.5">
              <ThemeToggle />
            </div>

            <Link
              href="/profile"
              aria-label="الملف الشخصي"
              title={`${user.name} — حسابي`}
              className="ms-0.5 hidden sm:flex items-center justify-center transition-transform hover:scale-105"
            >
              <AvatarWithFrame
                avatarUrl={user.avatarUrl}
                name={user.name}
                frameId={user.avatarFrameId}
                size="sm"
                level={user.level}
                showLevel={false}
              />
            </Link>

            <form action={logoutAction}>
              <button
                type="submit"
                aria-label="تسجيل الخروج"
                title="تسجيل الخروج"
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card/60 text-muted-foreground transition hover:border-red-400/40 hover:text-red-500 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </nav>
        </div>
      </header>

      {/* شريط وضع الطالب للمشرفين */}
      {user.role && user.role !== "STUDENT" && (
        <div className="border-b border-gold/25 bg-gold/10 px-4 py-2 text-xs font-medium text-foreground">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-gold-deep dark:text-gold-light font-bold">
              <ShieldCheck className="h-4 w-4 shrink-0 text-gold" />
              <span>أنت تتصفح كطالب — لديك صلاحية إدارية</span>
            </span>
            <Link
              href="/admin"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-gold/40 bg-gold/20 px-3 py-1 text-xs font-extrabold text-gold-deep dark:text-gold-light hover:bg-gold/30"
            >
              لوحة الإدارة ⚡
            </Link>
          </div>
        </div>
      )}

      <main
        className={
          chatMode
            ? "mx-auto w-full max-w-5xl flex-1 px-0 sm:px-4 lg:px-6 flex flex-col"
            : "mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-5 sm:px-6 sm:py-7 lg:px-8 lg:pb-8"
        }
      >
        <PwaPushBanner />
        {children}
      </main>

      {/* ── شريط التنقل السفلي الثابت للموبايل (5 أزرار متناغمة وسلسة) ── */}
      {!(hideBottomNav || chatMode) && (
        <nav
          aria-label="تنقل الطالب السفلي"
          className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 backdrop-blur-2xl lg:hidden shadow-[0_-4px_25px_-5px_rgba(24,24,27,0.08)]"
          style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
        >
          <ul className="grid grid-cols-5 items-center px-1">
            {NAV.map((n) => {
              const isActive = isNavActive(n.key);
              return (
                <li key={n.key} className="relative">
                  <Link
                    href={n.href}
                    aria-current={isActive ? "page" : undefined}
                    className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-all active:scale-95 ${
                      isActive
                        ? "text-gold-deep dark:text-gold-light font-black"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <span
                      className={`relative flex h-8 w-11 items-center justify-center rounded-2xl transition-all ${
                        isActive ? "bg-gold/20 text-gold-deep dark:text-gold-light" : ""
                      }`}
                    >
                      <n.icon className={`h-5 w-5 transition-transform ${isActive ? "scale-105" : ""}`} />
                      {n.key === "tasks" && openTaskCount > 0 && (
                        <span className="absolute -top-1 -end-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-1 text-[8px] font-black text-white">
                          {openTaskCount > 9 ? "9+" : openTaskCount}
                        </span>
                      )}
                    </span>
                    <span className="truncate max-w-[66px]">{n.label}</span>
                    {isActive && (
                      <span className="absolute top-0 inset-x-2.5 h-0.5 rounded-full bg-gold" />
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
