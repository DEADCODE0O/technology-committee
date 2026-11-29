import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { canUser } from "@/lib/permissions";
import { MODULES } from "@/lib/permissions";
import { ProgramManager } from "@/components/admin/program-manager";
import { AdminSectionTabs } from "@/components/admin/admin-section-tabs";

export const dynamic = "force-dynamic";

export default async function AdminProgramsPage() {
  const user = await requireAdmin();
  const canManage = canUser(user, MODULES.PROGRAMS, "manage");

  const programs = await db.program.findMany({
    orderBy: { order: "asc" },
    include: { _count: { select: { activities: true } } },
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <AdminSectionTabs
        tabs={[
          { label: "الأنشطة والورش", href: "/admin/activities", exact: true },
          { label: "البرامج التعليمية", href: "/admin/programs" },
          { label: "المهام والتكليفات", href: "/admin/tasks" },
        ]}
      />
      <div>
        <h1 className="text-2xl font-extrabold text-foreground">البرامج التعليمية</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          المستوى الأعلى للتنظيم — كل برنامج يضم أنشطة (كورسات وورش وفعاليات).
        </p>
      </div>
      <ProgramManager
        canManage={canManage}
        programs={programs.map((p) => ({
          id: p.id, name: p.name, description: p.description, icon: p.icon,
          status: p.status, order: p.order, activitiesCount: p._count.activities,
        }))}
      />
    </div>
  );
}
