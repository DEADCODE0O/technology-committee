import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { jsonErr, jsonOk, requireMobileAdmin } from "@/lib/mobile-auth";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireMobileAdmin(req);
  if (auth.error) return auth.error;
  const { id } = await context.params;

  try {
    await db.registrationBlock.update({
      where: { id },
      data: { active: false },
    });
    return jsonOk({ message: "تم فك الحظر بنجاح" });
  } catch {
    return jsonErr("سجل الحظر غير موجود", 404);
  }
}
