import {
  LayoutDashboard,
  FolderKanban,
  Users,
  MessagesSquare,
  Zap,
  TrendingUp,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { MODULES, type Module } from "@/lib/permissions";

export interface AdminNavItem {
  key: string;
  label: string;
  shortLabel: string;
  href: string;
  iconKey: string;
  module: Module;
  /** مسارات فرعية تابعة لنفس القسم لتمييزه كـ نشط */
  matchPrefixes?: string[];
  badge?: string;
}

export const ADMIN_NAV_ICONS: Record<string, LucideIcon> = {
  dashboard: LayoutDashboard,
  activities: FolderKanban,
  students: Users,
  community: MessagesSquare,
  points: Zap,
  analytics: TrendingUp,
  settings: Settings,
};

/** 7 أقسام رئيسية مركّزة ومنظمة بدل 20 صفحة متناثرة */
export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    key: "dashboard",
    label: "الرئيسية",
    shortLabel: "الرئيسية",
    href: "/admin",
    iconKey: "dashboard",
    module: MODULES.DASHBOARD,
  },
  {
    key: "activities",
    label: "الأنشطة والورش",
    shortLabel: "الورش",
    href: "/admin/activities",
    iconKey: "activities",
    module: MODULES.WORKSHOPS,
    matchPrefixes: ["/admin/activities", "/admin/sessions", "/admin/programs", "/admin/tasks"],
  },
  {
    key: "students",
    label: "الطلاب والمواهب",
    shortLabel: "الطلاب",
    href: "/admin/students",
    iconKey: "students",
    module: MODULES.STUDENTS,
    matchPrefixes: ["/admin/students", "/admin/talents"],
  },
  {
    key: "community",
    label: "المجتمع والتواصل",
    shortLabel: "المجتمع",
    href: "/admin/community",
    iconKey: "community",
    module: MODULES.COMMUNITY,
    matchPrefixes: ["/admin/community", "/admin/surveys", "/admin/notifications"],
  },
  {
    key: "points",
    label: "التحفيز والنقاط",
    shortLabel: "التحفيز",
    href: "/admin/points",
    iconKey: "points",
    module: MODULES.POINTS,
    matchPrefixes: ["/admin/points", "/admin/badges"],
  },
  {
    key: "analytics",
    label: "التحليلات",
    shortLabel: "التحليلات",
    href: "/admin/analytics",
    iconKey: "analytics",
    module: MODULES.DASHBOARD,
    matchPrefixes: ["/admin/analytics"],
  },
  {
    key: "settings",
    label: "الإعدادات والأمان",
    shortLabel: "الإعدادات",
    href: "/admin/settings",
    iconKey: "settings",
    module: MODULES.SETTINGS,
    matchPrefixes: ["/admin/settings", "/admin/admins", "/admin/audit"],
  },
];

export function isAdminNavItemActive(item: AdminNavItem, pathname: string): boolean {
  if (item.href === "/admin") {
    return pathname === "/admin";
  }
  if (item.matchPrefixes && item.matchPrefixes.length > 0) {
    return item.matchPrefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
  }
  return pathname === item.href || pathname.startsWith(item.href + "/");
}
