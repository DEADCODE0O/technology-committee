"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AdminSectionTab {
  label: string;
  href: string;
  exact?: boolean;
}

/** شريط تبويبات فرعي خفيف ومخصص للموبايل يربط الأدوات المتقاربة داخل نفس القسم */
export function AdminSectionTabs({ tabs }: { tabs: AdminSectionTab[] }) {
  const pathname = usePathname();

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
      {tabs.map((tab) => {
        const active = tab.exact
          ? pathname === tab.href
          : pathname === tab.href || pathname.startsWith(tab.href + "/");
        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex h-9 shrink-0 items-center rounded-xl px-4 text-xs font-extrabold transition ${
              active
                ? "border border-gold/40 bg-gold/15 text-gold-deep dark:text-gold-light shadow-2xs"
                : "border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
