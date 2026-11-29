import "server-only";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/validation";

export interface ActiveRegistrationBlock {
  id: string;
  mode: "BLOCK" | "WAITLIST";
  reason: string | null;
  expiresAt: Date | null;
}

/**
 * فحص وجود حظر أو تقييد نشط بالحساب أو برقم الهاتف (يشمل التسجيل العادي والرابط المستقل).
 */
export async function findActiveRegistrationBlock(input: {
  userId?: string | null;
  phone?: string | null;
}): Promise<ActiveRegistrationBlock | null> {
  const normalizedPhone = input.phone ? normalizePhone(input.phone) : "";
  const conditions: Array<Record<string, unknown>> = [];
  if (input.userId) conditions.push({ userId: input.userId });
  if (normalizedPhone) conditions.push({ phone: normalizedPhone });
  if (conditions.length === 0) return null;

  const now = new Date();
  const block = await db.registrationBlock.findFirst({
    where: {
      active: true,
      OR: conditions,
      AND: [{ OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }],
    },
    orderBy: [{ mode: "asc" }, { createdAt: "desc" }], // BLOCK comes before WAITLIST alphabetically
  });

  if (!block) return null;
  return {
    id: block.id,
    mode: block.mode === "WAITLIST" ? "WAITLIST" : "BLOCK",
    reason: block.reason,
    expiresAt: block.expiresAt,
  };
}
