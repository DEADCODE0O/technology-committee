"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { canUser, MODULES } from "@/lib/permissions";
import { logAudit } from "@/lib/platform";
import {
  generateAutomationApiKey,
  revokeAutomationApiKey,
  type AutomationKeyMeta,
} from "@/lib/automation/api-auth";

export async function rotateAutomationApiKeyAction(): Promise<
  | { ok: true; apiKey: string; meta: AutomationKeyMeta }
  | { ok: false; error: string }
> {
  try {
    const admin = await requireAdmin(MODULES.SETTINGS);
    if (!canUser(admin, MODULES.SETTINGS, "manage")) {
      return { ok: false, error: "صلاحية تعديل الإعدادات مطلوبة" };
    }

    const { apiKey, meta } = await generateAutomationApiKey(admin.email);
    await logAudit({
      actor: admin,
      action: "AUTOMATION_KEY_ROTATE",
      entity: "Setting",
      entityId: "automation_api_key_hash",
      summary: `توليد/تدوير مفتاح ربط API و MCP (${meta.prefix})`,
    });

    revalidatePath("/admin/settings");
    return { ok: true, apiKey, meta };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "تعذّر توليد المفتاح",
    };
  }
}

export async function revokeAutomationApiKeyAction(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  try {
    const admin = await requireAdmin(MODULES.SETTINGS);
    if (!canUser(admin, MODULES.SETTINGS, "manage")) {
      return { ok: false, error: "صلاحية تعديل الإعدادات مطلوبة" };
    }

    await revokeAutomationApiKey();
    await logAudit({
      actor: admin,
      action: "AUTOMATION_KEY_REVOKE",
      entity: "Setting",
      entityId: "automation_api_key_hash",
      summary: "إلغاء مفتاح ربط API و MCP",
    });

    revalidatePath("/admin/settings");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "تعذّر إلغاء المفتاح",
    };
  }
}
