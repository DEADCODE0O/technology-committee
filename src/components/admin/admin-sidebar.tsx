"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { ShieldCheck, GraduationCap, Globe, LayoutDashboard, Plus } from "lucide-react";
import {
  ADMIN_NAV_ICONS,
  isAdminNavItemActive,
  type AdminNavItem,
} from "./admin-nav-data";

interface AdminSidebarProps {
  items: AdminNavItem[];
  userRoleLabel: string;
}

export function AdminSidebar({ items, userRoleLabel }: AdminSidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col border-e border-border bg-card/95 backdrop-blur-md lg:flex">
      {/* هيدر بسيط وواضح */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-gold/30 bg-gold/10">
          <Image src="/images/logo.png" alt="شعار المنصة" width={26} height={26} className="h-6 w-6" priority />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-gold shrink-0" />
            <h2 className="text-sm font-black text-foreground truncate">مركز التحكم</h2>
          </div>
          <p className="mt-0.5 truncate text-[10px] font-bold text-gold-deep dark:text-gold">
            {userRoleLabel}
          </p>
        </div>
      </div>

      {/* زر إنشاء نشاط سريع */}
      <div className="p-3 border-b border-border/70">
        <Link
          href="/admin/activities/new"
          className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-gold-light to-gold px-3 text-xs font-black text-night shadow-xs transition hover:brightness-105"
        >
          <Plus className="h-4 w-4" />
          <span>ورشة / نشاط جديد</span>
        </Link>
      </div>

      {/* 7 أقسام فقط — نظيفة بدون تشتت */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-3" aria-label="قائمة لوحة التحكم">
        {items.map((item) => {
          const Icon = ADMIN_NAV_ICONS[item.iconKey] || LayoutDashboard;
          const active = isAdminNavItemActive(item, pathname);

          return (
            <Link
              key={item.key}
              href={item.href}
              prefetch={false}
              className={`group flex h-11 items-center justify-between rounded-xl px-3 text-sm font-bold transition-all ${
                active
                  ? "bg-gold/15 text-gold-deep dark:text-gold-light border-s-3 border-gold font-black shadow-2xs"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors ${
                    active
                      ? "bg-gold/25 text-gold-deep dark:text-gold"
                      : "bg-muted/60 text-muted-foreground group-hover:text-gold"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{item.label}</span>
              </div>

              {item.badge && (
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[9px] font-bold text-muted-foreground">
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* فوتر */}
      <div className="border-t border-border p-3 space-y-1.5 bg-muted/10">
        <Link
          href="/panel"
          prefetch={false}
          className="flex h-10 items-center justify-between rounded-xl border border-gold/35 bg-gold/10 px-3 text-xs font-black text-gold-deep dark:text-gold transition hover:bg-gold/20"
        >
          <span className="flex items-center gap-2">
            <GraduationCap className="h-4 w-4 text-gold shrink-0" />
            منصة الطالب
          </span>
          <span className="text-[10px] opacity-80">↗</span>
        </Link>
        <Link
          href="/activities"
          prefetch={false}
          className="flex h-9 items-center gap-2.5 rounded-xl px-3 text-xs font-bold text-muted-foreground transition hover:bg-muted hover:text-foreground"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>عرض الأنشطة العامة</span>
        </Link>
      </div>
    </aside>
  );
}
