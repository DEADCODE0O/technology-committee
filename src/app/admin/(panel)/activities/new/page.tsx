import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { ActivityForm } from "@/components/admin/activity-form";

export const dynamic = "force-dynamic";

export default async function NewActivityPage() {
  const user = await requireAdmin();
  if (!canUser(user, MODULES.WORKSHOPS, "manage")) redirect("/admin/activities");

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-foreground">نشاط جديد</h1>
        <p className="mt-1 text-sm leading-6 text-muted-foreground">
          أنشئ الورشة أو الكورس أو الفعالية ثم أضف المحاضرات والمواعيد التابعة لها بسهولة.
        </p>
      </div>
      <ActivityForm />
      <p className="text-center text-xs text-muted-foreground">بعد الإنشاء ستُوجَّه لصفحة النشاط لإضافة المحاضرات أو المواعيد</p>
    </div>
  );
}
