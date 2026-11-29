"use client";

import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  Menu,
  X,
  ShieldCheck,
  GraduationCap,
  LogOut,
  ExternalLink,
  LayoutDashboard,
  FolderKanban,
  Users,
  MessagesSquare,
  Plus,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import {
  ADMIN_NAV_ICONS,
  isAdminNavItemActive,
  type AdminNavItem,
} from "./admin-nav-data";

interface AdminMobileNavProps {
  items: AdminNavItem[];
  userEmail: string;
  userRoleLabel: string;
}

export function AdminMobileNav({ items, userEmail, userRoleLabel }: AdminMobileNavProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const orig = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = orig;
    };
  }, [isOpen]);

  const currentItem = items.find((i) => isAdminNavItemActive(i, pathname));

  // شريط سفلي عملي للموبايل: الرئيسية · الورش · الطلاب · المجتمع · المزيد
  const bottomShortcuts = [
    {
      key: "dashboard",
      label: "الرئيسية",
      href: "/admin",
      icon: LayoutDashboard,
      isActive: pathname === "/admin",
    },
    {
      key: "activities",
      label: "الورش",
      href: "/admin/activities",
      icon: FolderKanban,
      isActive:
        pathname.startsWith("/admin/activities") ||
        pathname.startsWith("/admin/sessions") ||
        pathname.startsWith("/admin/programs") ||
        pathname.startsWith("/admin/tasks"),
    },
    {
      key: "students",
      label: "الطلاب",
      href: "/admin/students",
      icon: Users,
      isActive:
        pathname.startsWith("/admin/students") || pathname.startsWith("/admin/talents"),
    },
    {
      key: "community",
      label: "المجتمع",
      href: "/admin/community",
      icon: MessagesSquare,
      isActive:
        pathname.startsWith("/admin/community") ||
        pathname.startsWith("/admin/surveys") ||
        pathname.startsWith("/admin/notifications"),
    },
  ];

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-2.5 text-xs font-black text-gold-deep dark:text-gold hover:bg-gold hover:text-night transition active:scale-95 cursor-pointer shrink-0"
          aria-label="فتح القائمة"
        >
          <Menu className="h-4 w-4" />
          <span>القائمة</span>
        </button>

        {currentItem && (
          <span className="max-w-[140px] sm:max-w-[200px] truncate text-xs font-black text-foreground">
            {currentItem.label}
          </span>
        )}
      </div>

      {mounted &&
        createPortal(
          <>
            <div
              className={`fixed inset-0 z-[9998] bg-black/70 backdrop-blur-xs transition-opacity duration-200 ${
                isOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
              }`}
              onClick={() => setIsOpen(false)}
              aria-hidden="true"
            />

            <aside
              className={`fixed top-0 bottom-0 right-0 z-[9999] flex h-full w-[82vw] max-w-[300px] flex-col bg-card border-s border-border shadow-2xl transition-transform duration-250 ease-out ${
                isOpen ? "translate-x-0" : "translate-x-full"
              }`}
              aria-label="قائمة لوحة التحكم للهاتف"
            >
              {/* هيدر الدرج */}
              <div className="flex items-center justify-between border-b border-border p-3.5 bg-muted/20 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-gold/30 bg-gold/15 shrink-0">
                    <Image src="/images/logo.png" alt="" width={22} height={22} className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-black text-foreground flex items-center gap-1.5 truncate">
                      <ShieldCheck className="h-4 w-4 text-gold shrink-0" />
                      مركز التحكم
                    </h3>
                    <p className="text-[10px] font-bold text-gold-deep dark:text-gold truncate">
                      {userRoleLabel}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground hover:text-foreground cursor-pointer"
                  aria-label="إغلاق القائمة"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* إجراء سريع: إنشاء ورشة */}
              <div className="p-3 border-b border-border/70 shrink-0">
                <Link
                  href="/admin/activities/new"
                  onClick={() => setIsOpen(false)}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-gold-light to-gold text-xs font-black text-night shadow-xs active:scale-98"
                >
                  <Plus className="h-4 w-4" />
                  إنشاء ورشة / نشاط جديد
                </Link>
              </div>

              {/* 7 أقسام فقط — واضحة وكبيرة اللمس */}
              <nav className="flex-1 overflow-y-auto p-3 space-y-1.5" aria-label="أقسام الإدارة">
                {items.map((item) => {
                  const Icon = ADMIN_NAV_ICONS[item.iconKey] || LayoutDashboard;
                  const active = isAdminNavItemActive(item, pathname);
                  return (
                    <Link
                      key={item.key}
                      href={item.href}
                      onClick={() => setIsOpen(false)}
                      className={`flex min-h-[46px] items-center justify-between rounded-xl px-3 text-sm font-bold transition active:scale-98 ${
                        active
                          ? "bg-gold text-night font-black shadow-sm"
                          : "text-foreground/85 hover:bg-muted"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                            active ? "bg-night/15 text-night" : "bg-muted text-gold-deep dark:text-gold"
                          }`}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </div>
                    </Link>
                  );
                })}
              </nav>

              {/* فوتر الدرج */}
              <div className="border-t border-border p-3 bg-muted/20 space-y-2.5 pb-8 sm:pb-5 shrink-0">
                <Link
                  href="/panel"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center justify-between rounded-xl border border-gold/40 bg-gold/10 px-3.5 py-2.5 text-xs font-black text-gold-deep dark:text-gold"
                >
                  <span className="flex items-center gap-2">
                    <GraduationCap className="h-4 w-4 text-gold" />
                    منصة الطالب (حسابي)
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>

                <div className="flex items-center justify-between px-1">
                  <p className="truncate text-xs font-bold text-muted-foreground pe-2" dir="ltr">
                    {userEmail}
                  </p>
                  <form action={logoutAction} className="shrink-0">
                    <button
                      type="submit"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500 hover:text-white transition cursor-pointer"
                      title="تسجيل الخروج"
                    >
                      <LogOut className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>
            </aside>

            {/* الشريط السفلي المطور للأدمن على الموبايل */}
            <nav
              className="fixed bottom-0 inset-x-0 z-[9990] flex h-16 items-center justify-around border-t border-border bg-card/95 backdrop-blur-xl lg:hidden px-1.5 shadow-2xl"
              style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
              aria-label="شريط التنقل السريع للوحة الإدارة"
            >
              {bottomShortcuts.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.key}
                    href={item.href}
                    className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1 text-[11px] font-bold transition active:scale-95 ${
                      item.isActive
                        ? "text-gold-deep dark:text-gold font-black"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-11 items-center justify-center rounded-xl transition-colors ${
                        item.isActive ? "bg-gold/20 text-gold-deep dark:text-gold" : "bg-transparent"
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </div>
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}

              <button
                type="button"
                onClick={() => setIsOpen(true)}
                className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1 text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                  isOpen
                    ? "text-gold-deep dark:text-gold font-black"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                aria-label="المزيد"
              >
                <div
                  className={`flex h-8 w-11 items-center justify-center rounded-xl transition-colors ${
                    isOpen ? "bg-gold text-night" : "bg-gold/15 text-gold-deep dark:text-gold"
                  }`}
                >
                  <Menu className="h-4.5 w-4.5" />
                </div>
                <span className="truncate">المزيد</span>
              </button>
            </nav>
          </>,
          document.body
        )}
    </>
  );
}
